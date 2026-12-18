// A small, deterministic model of a generational heap (HotSpot-style:
// Eden + two survivor spaces + old generation). It is a teaching model,
// not a reproduction of HotSpot: see the "Model limits" note in the UI.

export type Collector = "serial" | "parallel" | "g1" | "zgc";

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
  /** G1 only: the pause time goal, ms (-XX:MaxGCPauseMillis, default 200). */
  pauseGoal?: number;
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

/**
 * minor: young collection (stop-the-world, except ZGC's which is concurrent with tiny pauses)
 * mixed: G1 young collection that also evacuates some old regions
 * full: whole-heap stop-the-world compaction
 * remark: G1's short pause at the end of concurrent marking
 * major: ZGC old-generation cycle (concurrent, tiny pauses)
 * stall: the application had to wait because a concurrent collector fell behind
 * mark: a concurrent marking cycle started (no pause)
 */
export type GcKind = "minor" | "mixed" | "full" | "remark" | "major" | "stall" | "mark";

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
  /** % of CPU taken by concurrent GC threads over the last 10 s (G1 marking, ZGC). */
  concurrentPct: number;
  /** Current Eden size, MB (G1 resizes it to meet its pause goal). */
  edenMB: number;
}

// Rough collector speeds (MB of live data processed per second of GC work).
const SPEED: Record<Collector, { copy: number; full: number; minorBase: number; fullBase: number }> = {
  serial: { copy: 600, full: 300, minorBase: 1.5, fullBase: 8 },
  parallel: { copy: 2000, full: 1000, minorBase: 2.5, fullBase: 12 },
  g1: { copy: 1800, full: 1000, minorBase: 3, fullBase: 15 },
  zgc: { copy: 1500, full: 1000, minorBase: 0.15, fullBase: 0.3 },
};
/** Concurrent marking speed, MB of old gen per second of wall time (using a quarter of the cores). */
const MARK_SPEED = 400;
/**
 * Fraction of application speed lost to GC barriers: extra code the JIT inserts around
 * reference writes (G1) or reference loads (ZGC) so the collector can run alongside.
 */
const BARRIER_COST: Record<Collector, number> = { serial: 0, parallel: 0, g1: 0.02, zgc: 0.04 };
/** Share of the machine that concurrent GC threads take while they run. */
const CONCURRENT_SHARE = 0.25;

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
  /** Increases with every event, including ones dropped from the capped log. */
  eventSeq = 0;
  stallCount = 0;
  promotedMB = 0;
  allocatedMB = 0;

  edenCap: number;
  readonly edenMax: number;
  /** G1: concurrent marking in progress until this time. ZGC: old cycle in progress. */
  private markUntil = -1;
  /** G1: old garbage found by the last marking, still to be reclaimed by mixed GCs. */
  private mixedLeft = 0;
  private mixedPer = 0;
  private concurrent: { t: number; dur: number }[] = [];
  readonly survivorCap: number;
  readonly oldCap: number;

  constructor(cfg: HeapConfig, seed = 42) {
    this.cfg = { ...cfg };
    const young = cfg.heapMB / 3;
    this.edenCap = young * 0.8;
    this.edenMax = this.edenCap;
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
      if (this.markUntil >= 0 && this.t >= this.markUntil) this.finishMarking();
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
    this.eventSeq++;
    if (kind === "stall") this.stallCount++;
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
    const collector = this.cfg.collector;
    let ms = sp.minorBase + (copied / sp.copy) * 1000;
    let kind: GcKind = "minor";
    let freed = before - copied;

    if (collector === "zgc") {
      // Generational ZGC: the copying happens concurrently. Only a few sub-millisecond
      // pauses remain; the work shows up as CPU taken from the application instead.
      this.runConcurrently((copied / sp.copy) / CONCURRENT_SHARE);
      ms = sp.minorBase + this.random() * 0.15;
      if (this.heapUsed() > this.cfg.heapMB * 0.97) {
        // The collector fell behind: allocating threads must wait for it.
        this.pause("stall", (copied / sp.copy) * 1000 + 5, 0, 0, 0);
      }
    } else if (collector === "g1" && this.mixedLeft > 0) {
      // Mixed collection: also evacuate the old regions with the most garbage,
      // as many as fit in the pause goal.
      const goal = this.cfg.pauseGoal ?? 200;
      const budgetMs = Math.max(0, goal - ms);
      const dead = this.old.filter((c) => !this.isLive(c));
      const deadMB = sum(dead);
      // Old regions are never pure garbage: assume one live MB copied per 3 MB reclaimed.
      // G1 spreads the work over up to 8 mixed GCs (G1MixedGCCountTarget), within the pause goal.
      const byBudget = (budgetMs / 1000) * sp.copy * 3;
      const reclaim = Math.min(deadMB, byBudget, Math.max(this.mixedPer, deadMB / 4, 1));
      let got = 0;
      this.old = this.old.filter((c) => {
        if (got < reclaim && !this.isLive(c)) {
          got += c.size;
          return false;
        }
        return true;
      });
      this.mixedLeft = Math.max(0, this.mixedLeft - got);
      if (got < 0.01) this.mixedLeft = 0;
      ms += ((got / 3) / sp.copy) * 1000;
      freed += got;
      kind = "mixed";
    }
    this.pause(kind, ms, freed, promoted, overflow);

    if (collector === "g1") {
      // G1 resizes the young generation to meet its pause goal.
      const goal = this.cfg.pauseGoal ?? 200;
      if (ms > goal * 0.9) this.edenCap = Math.max(this.cfg.heapMB * 0.05, this.edenCap * 0.75);
      else if (ms < goal * 0.4) this.edenCap = Math.min(this.edenMax, this.edenCap * 1.1);
      // Start concurrent marking once the heap passes the occupancy threshold (IHOP, 45%).
      if (this.markUntil < 0 && this.mixedLeft === 0 && this.oldUsed() > this.cfg.heapMB * 0.45) this.startMarking();
      if (this.oldUsed() > this.oldCap * 0.97) this.fullGc();
    } else if (collector === "zgc") {
      if (this.markUntil < 0 && this.oldUsed() > this.oldCap * 0.6) this.startMarking();
      if (this.oldUsed() > this.oldCap * 0.99) this.fullGc();
    } else if (this.oldUsed() > this.oldCap * 0.92) this.fullGc();
  }

  private heapUsed() {
    return sum(this.eden) + sum(this.from) + this.oldUsed();
  }

  private runConcurrently(dur: number) {
    const start = Math.max(this.t, this.concurrent.length ? this.concurrent[this.concurrent.length - 1].t : 0);
    this.concurrent.push({ t: start, dur });
    if (this.concurrent.length > 2000) this.concurrent.splice(0, this.concurrent.length - 2000);
  }

  private note(kind: GcKind) {
    this.events.push({ t: this.t, kind, pauseMs: 0, freedMB: 0, promotedMB: 0, overflowMB: 0 });
    this.eventSeq++;
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }

  /** Concurrent marking of the old generation, while the application keeps running. */
  private startMarking() {
    const dur = this.oldUsed() / MARK_SPEED;
    this.markUntil = this.t + dur;
    this.runConcurrently(dur);
    this.note("mark");
  }

  private finishMarking() {
    this.markUntil = -1;
    const dead = sum(this.old.filter((c) => !this.isLive(c)));
    if (this.cfg.collector === "g1") {
      // Remark: a short pause to finish marking. Then mixed GCs reclaim the garbage it found.
      this.pause("remark", 2 + (this.oldUsed() / 1000) * 4, 0, 0, 0);
      this.mixedLeft = dead;
      this.mixedPer = dead / 8;
    } else {
      // ZGC relocates the old garbage away concurrently too.
      const before = this.oldUsed();
      this.old = this.old.filter(this.isLive);
      this.runConcurrently((this.oldUsed() / SPEED.zgc.copy) / CONCURRENT_SHARE);
      this.pause("major", SPEED.zgc.fullBase + this.random() * 0.2, before - this.oldUsed(), 0, 0);
      if (this.oldUsed() > this.oldCap * 0.98) {
        this.oom = true;
        this.sample();
      }
    }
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
    this.mixedLeft = 0;
    const ms = sp.fullBase + (after / sp.full) * 1000;
    if (this.cfg.collector === "zgc") {
      // ZGC has no stop-the-world full GC: when it can't keep up, threads stall instead.
      this.fullCount--;
      this.pause("stall", (after / SPEED.zgc.copy) * 1000, before - after, 0, 0);
    } else this.pause("full", ms, before - after, 0, 0);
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
    let conc = 0;
    for (const c of this.concurrent) {
      const s = Math.max(c.t, from);
      const e = Math.min(c.t + c.dur, this.t);
      if (e > s) conc += (e - s) * CONCURRENT_SHARE;
    }
    const span = this.t - from;
    return {
      minorCount: this.minorCount,
      fullCount: this.fullCount,
      p99PauseMs: p99,
      maxPauseMs: ms.length ? ms[ms.length - 1] : 0,
      throughputPct: span > 0 ? Math.max(0, 100 * (1 - (paused + conc) / span) * (1 - BARRIER_COST[this.cfg.collector])) : 100,
      promotedMB: this.promotedMB,
      allocatedMB: this.allocatedMB,
      concurrentPct: span > 0 ? (100 * conc) / span : 0,
      edenMB: this.edenCap,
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
    id: "batch",
    name: "Batch job",
    story: "A nightly job crunching a big working set. Nobody is waiting on a single request, so only total throughput matters.",
    config: { heapMB: 768, allocRate: 150, mediumPct: 12, leakPct: 0, collector: "parallel", tenuring: 6 },
    tryThis: "Parallel spends the least CPU on GC. Switch to ZGC: pauses vanish, but watch throughput and the concurrent CPU it takes.",
  },
  {
    id: "latency",
    name: "Low-latency service",
    story: "A trading or ad-bidding service with a big heap, where every millisecond of pause is a lost request.",
    config: { heapMB: 1024, allocRate: 250, mediumPct: 12, leakPct: 0, collector: "g1", tenuring: 6, pauseGoal: 200 },
    tryThis: "Lower G1's pause goal and watch it shrink Eden to keep up. Then try ZGC and set the pause check to 1 ms.",
  },
  {
    id: "tiny",
    name: "Tiny heap",
    story: "The same REST API squeezed into 64 MB.",
    config: { heapMB: 64, allocRate: 50, mediumPct: 4, leakPct: 0, collector: "serial", tenuring: 6 },
    tryThis: "Minor GCs fire constantly and throughput drops. How small can the heap get before full GCs take over?",
  },
];
