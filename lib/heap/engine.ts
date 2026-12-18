// A small, deterministic model of a generational heap (HotSpot-style:
// Eden + two survivor spaces + old generation). It is a teaching model,
// not a reproduction of HotSpot: see the "Model limits" note in the UI.

export type Collector = "serial" | "parallel";

export interface HeapConfig {
  /** Total heap, MB. Young gen is 1/3, old gen 2/3 (like -XX:NewRatio=2). */
  heapMB: number;
  /** Allocation rate while the app runs, MB per simulated second. */
  allocRate: number;
  /** % of allocated bytes that live a few seconds (sessions, buffers). */
  mediumPct: number;
  /** % of allocated bytes that never die (a leak, or an unbounded cache). */
  leakPct: number;
  collector: Collector;
  /** Minor GCs an object must survive before promotion (MaxTenuringThreshold). */
  tenuring: number;
}

export const DEFAULT_CONFIG: HeapConfig = {
  heapMB: 256,
  allocRate: 50,
  mediumPct: 3,
  leakPct: 0,
  collector: "serial",
  tenuring: 6,
};

interface Cohort {
  size: number; // MB
  born: number; // sim seconds
  dies: number; // sim seconds, Infinity for never
  age: number; // minor GCs survived
}

export type GcKind = "minor" | "full";

export interface GcEvent {
  t: number;
  kind: GcKind;
  pauseMs: number;
  freedMB: number;
  promotedMB: number;
  /** Survivors that didn't fit in the survivor space and were promoted early. */
  overflowMB: number;
}

export interface RegionStats {
  capacity: number;
  used: number; // live + garbage
  live: number;
  /** Average age of live data (minor GCs survived), for colouring. */
  avgAge: number;
}

export interface CellState {
  kind: "empty" | "live" | "dead";
  age: number;
}

export interface Sample {
  t: number;
  eden: number;
  survivor: number;
  old: number;
  oldLive: number;
}

export interface HeapView {
  t: number;
  eden: RegionStats;
  from: RegionStats;
  to: RegionStats;
  /** Which survivor space currently holds objects (0 or 1). */
  fromIndex: 0 | 1;
  old: RegionStats;
  pausedUntil: number;
  pauseKind: GcKind | null;
  oom: boolean;
  events: GcEvent[];
  samples: Sample[];
  metrics: Metrics;
}

export interface Metrics {
  minorCount: number;
  fullCount: number;
  p99PauseMs: number;
  maxPauseMs: number;
  /** % of wall time the application ran (not paused), over the last 10 s. */
  throughputPct: number;
  promotedMB: number;
  allocatedMB: number;
}

// Rough collector speeds (MB of live data processed per second of pause).
const SPEED: Record<Collector, { copy: number; full: number; minorBase: number; fullBase: number }> = {
  serial: { copy: 600, full: 300, minorBase: 1.5, fullBase: 8 },
  parallel: { copy: 2000, full: 1000, minorBase: 2.5, fullBase: 12 },
};

const BATCH = 0.05; // seconds of allocation grouped into one cohort per class
const SAMPLE_EVERY = 0.1;
const MAX_SAMPLES = 600;
const MAX_EVENTS = 400;

/** Mulberry32: tiny seeded RNG so every run of a scenario is identical. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sum = (cs: Cohort[]) => cs.reduce((s, c) => s + c.size, 0);

export class HeapSim {
  cfg: HeapConfig;
  t = 0;
  private eden: Cohort[] = [];
  private from: Cohort[] = [];
  private old: Cohort[] = [];
  private oldLeak = 0; // never-dying bytes in old, merged for speed
  fromIndex: 0 | 1 = 0;
  pausedUntil = 0;
  pauseKind: GcKind | null = null;
  oom = false;
  events: GcEvent[] = [];
  samples: Sample[] = [];
  private batchLeft = 0;
  private pending = { short: 0, medium: 0, leak: 0 };
  private nextSample = 0;
  private random: () => number;
  private pauses: { t: number; ms: number }[] = [];
  minorCount = 0;
  fullCount = 0;
  promotedMB = 0;
  allocatedMB = 0;

  readonly edenCap: number;
  readonly survivorCap: number;
  readonly oldCap: number;

  constructor(cfg: HeapConfig, seed = 42) {
    this.cfg = { ...cfg };
    const young = cfg.heapMB / 3;
    this.edenCap = young * 0.8;
    this.survivorCap = young * 0.1;
    this.oldCap = cfg.heapMB - young;
    this.random = rng(seed);
  }

  /** Live knobs can change mid-run; heap size and collector need a restart. */
  setLive(patch: Partial<Pick<HeapConfig, "allocRate" | "mediumPct" | "leakPct" | "tenuring">>) {
    Object.assign(this.cfg, patch);
  }

  /** Advance the simulation by dt simulated seconds. */
  step(dt: number) {
    if (this.oom) return;
    const end = this.t + dt;
    const tick = 0.005;
    while (this.t < end && !this.oom) {
      const h = Math.min(tick, end - this.t);
      if (this.t < this.pausedUntil) {
        // Stop-the-world: application threads are frozen, nothing allocates.
        this.t = Math.min(end, this.pausedUntil, this.t + h);
      } else {
        this.pauseKind = null;
        this.allocate(this.cfg.allocRate * h);
        this.t += h;
      }
      if (this.t >= this.nextSample) {
        this.sample();
        this.nextSample = this.t + SAMPLE_EVERY;
      }
    }
  }

  private allocate(mb: number) {
    const { mediumPct, leakPct } = this.cfg;
    const leak = (mb * leakPct) / 100;
    const medium = (mb * mediumPct) / 100;
    this.pending.leak += leak;
    this.pending.medium += medium;
    this.pending.short += mb - leak - medium;
    this.allocatedMB += mb;
    this.batchLeft -= mb / Math.max(this.cfg.allocRate, 1e-6);
    const pendingTotal = this.pending.short + this.pending.medium + this.pending.leak;
    if (this.batchLeft <= 0 || sum(this.eden) + pendingTotal >= this.edenCap) this.flushBatch();
  }

  private flushBatch() {
    this.batchLeft = BATCH;
    const now = this.t;
    const batch: Cohort[] = [];
    // Most objects die young: exponential lifetime with a ~30 ms mean.
    if (this.pending.short > 0) batch.push({ size: this.pending.short, born: now, dies: now - 0.03 * Math.log(1 - this.random()), age: 0 });
    if (this.pending.medium > 0) batch.push({ size: this.pending.medium, born: now, dies: now + 2 + this.random() * 6, age: 0 });
    if (this.pending.leak > 0) batch.push({ size: this.pending.leak, born: now, dies: Infinity, age: 0 });
    this.pending = { short: 0, medium: 0, leak: 0 };
    for (const c of batch) {
      if (sum(this.eden) + c.size > this.edenCap) {
        this.minorGc();
        if (this.oom) return;
      }
      // An allocation bigger than Eden would go straight to old gen in HotSpot;
      // the model keeps cohorts small enough that this never matters.
      this.eden.push(c);
    }
  }

  private isLive = (c: Cohort) => c.dies > this.t;

  private pause(kind: GcKind, ms: number, freed: number, promoted: number, overflow: number) {
    // Pauses chain if a full GC follows a minor GC.
    const start = Math.max(this.t, this.pausedUntil);
    this.pausedUntil = start + ms / 1000;
    this.pauseKind = kind;
    this.pauses.push({ t: start, ms });
    if (this.pauses.length > 2000) this.pauses.splice(0, this.pauses.length - 2000);
    this.events.push({ t: start, kind, pauseMs: ms, freedMB: freed, promotedMB: promoted, overflowMB: overflow });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }

  private minorGc() {
    const sp = SPEED[this.cfg.collector];
    const before = sum(this.eden) + sum(this.from);
    const live = [...this.eden, ...this.from].filter(this.isLive);
    const to: Cohort[] = [];
    let promoted = 0;
    let overflow = 0;
    let copied = 0;
    // Oldest first, so if the survivor space overflows the young ones stay.
    live.sort((a, b) => b.age - a.age);
    for (const c of live) {
      const aged = { ...c, age: c.age + 1 };
      copied += c.size;
      if (aged.age >= this.cfg.tenuring) {
        this.promote(aged);
        promoted += c.size;
      } else if (sum(to) + c.size <= this.survivorCap) {
        to.push(aged);
      } else {
        this.promote(aged);
        promoted += c.size;
        overflow += c.size;
      }
    }
    this.eden = [];
    this.from = to;
    this.fromIndex = this.fromIndex === 0 ? 1 : 0;
    this.minorCount++;
    this.promotedMB += promoted;
    const ms = sp.minorBase + (copied / sp.copy) * 1000;
    this.pause("minor", ms, before - copied, promoted, overflow);
    if (this.oldUsed() > this.oldCap * 0.92) this.fullGc();
  }

  private promote(c: Cohort) {
    if (c.dies === Infinity) this.oldLeak += c.size;
    else this.old.push(c);
  }

  oldUsed() {
    return this.oldLeak + sum(this.old);
  }

  private fullGc() {
    const sp = SPEED[this.cfg.collector];
    const before = this.oldUsed() + sum(this.eden) + sum(this.from);
    this.old = this.old.filter(this.isLive);
    this.eden = this.eden.filter(this.isLive);
    this.from = this.from.filter(this.isLive);
    const live = this.oldUsed();
    const after = live + sum(this.eden) + sum(this.from);
    this.fullCount++;
    const ms = sp.fullBase + (after / sp.full) * 1000;
    this.pause("full", ms, before - after, 0, 0);
    if (live > this.oldCap * 0.98) {
      this.oom = true;
      this.sample();
    }
  }

  private sample() {
    this.samples.push({
      t: this.t,
      eden: sum(this.eden),
      survivor: sum(this.from),
      old: this.oldUsed(),
      oldLive: this.oldLeak + sum(this.old.filter(this.isLive)),
    });
    if (this.samples.length > MAX_SAMPLES) this.samples.splice(0, this.samples.length - MAX_SAMPLES);
  }

  private stats(cs: Cohort[], capacity: number, extraLive = 0, extraAge = 0): RegionStats {
    let used = extraLive;
    let live = extraLive;
    let ageW = extraLive * extraAge;
    for (const c of cs) {
      used += c.size;
      if (this.isLive(c)) {
        live += c.size;
        ageW += c.size * c.age;
      }
    }
    return { capacity, used, live, avgAge: live > 0 ? ageW / live : 0 };
  }

  /**
   * Split a region into n equal cells, in allocation order, and say what each
   * holds: nothing, live data (with its age) or garbage not yet collected.
   */
  cells(region: "eden" | "survivor" | "old", n: number): CellState[] {
    const cap = region === "eden" ? this.edenCap : region === "survivor" ? this.survivorCap : this.oldCap;
    const list: { size: number; live: boolean; age: number }[] = [];
    if (region === "old" && this.oldLeak > 0) list.push({ size: this.oldLeak, live: true, age: this.cfg.tenuring + 2 });
    const src = region === "eden" ? this.eden : region === "survivor" ? this.from : this.old;
    for (const c of src) list.push({ size: c.size, live: this.isLive(c), age: c.age });
    const out: CellState[] = [];
    let idx = 0;
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const mid = ((i + 0.5) / n) * cap;
      while (idx < list.length && acc + list[idx].size < mid) acc += list[idx++].size;
      if (idx >= list.length) out.push({ kind: "empty", age: 0 });
      else out.push({ kind: list[idx].live ? "live" : "dead", age: list[idx].age });
    }
    return out;
  }

  metrics(): Metrics {
    const ms = this.pauses.map((p) => p.ms).sort((a, b) => a - b);
    const p99 = ms.length ? ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.99))] : 0;
    const window = 10;
    const from = Math.max(0, this.t - window);
    let paused = 0;
    for (const p of this.pauses) {
      const s = Math.max(p.t, from);
      const e = Math.min(p.t + p.ms / 1000, this.t);
      if (e > s) paused += e - s;
    }
    const span = this.t - from;
    return {
      minorCount: this.minorCount,
      fullCount: this.fullCount,
      p99PauseMs: p99,
      maxPauseMs: ms.length ? ms[ms.length - 1] : 0,
      throughputPct: span > 0 ? Math.max(0, 100 * (1 - paused / span)) : 100,
      promotedMB: this.promotedMB,
      allocatedMB: this.allocatedMB,
    };
  }

  view(): HeapView {
    return {
      t: this.t,
      eden: this.stats(this.eden, this.edenCap),
      from: this.stats(this.from, this.survivorCap),
      to: { capacity: this.survivorCap, used: 0, live: 0, avgAge: 0 },
      fromIndex: this.fromIndex,
      old: this.stats(this.old, this.oldCap, this.oldLeak, this.cfg.tenuring + 2),
      pausedUntil: this.pausedUntil,
      pauseKind: this.t < this.pausedUntil ? this.pauseKind : null,
      oom: this.oom,
      events: this.events,
      samples: this.samples,
      metrics: this.metrics(),
    };
  }
}

export interface Scenario {
  id: string;
  name: string;
  story: string;
  config: HeapConfig;
  /** What to try, shown under the scenario. */
  tryThis: string;
}

export const SCENARIOS: Scenario[] = [
  {
    id: "rest",
    name: "REST API",
    story: "Each request allocates some JSON and buffers, then forgets them. Almost everything dies young.",
    config: { heapMB: 256, allocRate: 50, mediumPct: 2, leakPct: 0, collector: "serial", tenuring: 6 },
    tryThis: "Notice how little survives each minor GC. Then double the allocation rate: GCs come twice as often, but pauses barely change.",
  },
  {
    id: "sessions",
    name: "Session cache",
    story: "User sessions live for several seconds: long enough to survive young GCs, too short to deserve old gen.",
    config: { heapMB: 256, allocRate: 60, mediumPct: 25, leakPct: 0, collector: "serial", tenuring: 6 },
    tryThis: "Watch the survivor spaces overflow and data get promoted early. Try a bigger heap, then the Parallel collector.",
  },
  {
    id: "leak",
    name: "Memory leak",
    story: "A static map that only grows. A small share of every request is kept forever.",
    config: { heapMB: 256, allocRate: 60, mediumPct: 2, leakPct: 5, collector: "serial", tenuring: 6 },
    tryThis: "Old gen climbs after every full GC until there's nothing left to free. A bigger heap only delays the OutOfMemoryError.",
  },
  {
    id: "tiny",
    name: "Tiny heap",
    story: "The same REST API squeezed into 64 MB.",
    config: { heapMB: 64, allocRate: 50, mediumPct: 4, leakPct: 0, collector: "serial", tenuring: 6 },
    tryThis: "Minor GCs fire constantly and throughput drops. How small can the heap get before full GCs take over?",
  },
];
