"use client";

import { FloorText, IsoBox, iso, WallText } from "./iso";
import { StepControls, useStepper } from "./Stepper";

// ------------------------------------------------------------------
// G1: a heap of equal-sized regions
// ------------------------------------------------------------------

type RType = "free" | "E" | "S" | "O" | "H";
interface R { t: RType; live?: number; cset?: boolean; fresh?: boolean }

const COLS = 8;
const ROWS = 5;
const f = (): R => ({ t: "free" });
const E = (fresh = false): R => ({ t: "E", fresh });
const S = (fresh = false): R => ({ t: "S", fresh });
const O = (live?: number, extra: Partial<R> = {}): R => ({ t: "O", live, ...extra });
const H = (fresh = false): R => ({ t: "H", fresh });

// 40 regions, row by row.
const OLD_LIVE = [92, 15, 80, 35, 98, 8, 64, 22, 88];
const base = (): R[] => [
  E(), E(), f(), O(), O(), O(), f(), E(),
  E(), f(), S(), O(), O(), f(), E(), f(),
  f(), E(), O(), O(), f(), f(), E(), f(),
  O(), f(), f(), E(), f(), E(), f(), f(),
  f(), f(), E(), f(), f(), f(), f(), f(),
];

function withOld(rs: R[], fn: (r: R, i: number) => R): R[] {
  let k = 0;
  return rs.map((r) => (r.t === "O" ? fn(r, k++) : r));
}

interface GStep { title: string; text: string; regions: R[]; phase: "running" | "pause" | "concurrent"; label: string }

function g1Steps(): GStep[] {
  const s0 = base();
  // 1. young GC: eden evacuated into 2 survivor regions
  const s1 = s0.map((r, i) => (r.t === "E" ? f() : i === 9 || i === 13 ? S(true) : r.t === "S" ? O(70, { fresh: true }) : r));
  // 2. app fills eden again, marking computes liveness
  const s2 = withOld(s1.map((r, i) => ([0, 1, 7, 8, 14, 17, 22, 27].includes(i) ? E() : r)), (r, k) => ({ ...r, live: OLD_LIVE[k] ?? r.live }));
  // 3. choose the collection set: old regions with the least live data
  const s3 = withOld(s2, (r) => ({ ...r, cset: (r.live ?? 100) < 40 }));
  // 4. mixed GC: eden + cset evacuated; their live data lands in two fresh regions
  const s4 = s3.map((r, i) => (i === 16 ? O(85, { fresh: true }) : i === 6 || i === 15 ? S(true) : r.t === "E" || r.t === "S" || r.cset ? f() : r));
  // 5. a humongous allocation takes contiguous regions
  const s5 = s4.map((r, i) => (i >= 36 && i <= 38 ? H(true) : r));
  return [
    { phase: "running", label: "Application running", regions: s0, title: "One heap, many regions", text: "G1 cuts the heap into equal regions, 1 to 32 MB each (2 MB on a 256 MB heap). Any region can be eden, survivor or old, and the roles change over time. There is no fixed young area any more, just a set of regions that currently play that part." },
    { phase: "pause", label: "Stop-the-world · young GC", regions: s1, title: "Young GC: evacuate", text: "When the eden regions are full, a short pause copies their live objects into a couple of free regions, now survivors. Old survivors are promoted. The emptied eden regions go back on the free list. G1 picks how many eden regions to use so this pause meets its goal (MaxGCPauseMillis, 200 ms by default)." },
    { phase: "concurrent", label: "Concurrent marking · app still running", regions: s2, title: "Concurrent marking", text: "Once the heap is 45% full (InitiatingHeapOccupancyPercent), G1 starts marking the old regions while the application keeps running, using background threads. When it finishes, it knows how much live data every region holds." },
    { phase: "pause", label: "Remark pause, then pick regions", regions: s3, title: "Garbage first", text: "After a short remark pause, G1 ranks the old regions by how much garbage they hold. The ones with the least live data are the cheapest to clean: little to copy, lots to free. That is the name: collect the garbage-first regions." },
    { phase: "pause", label: "Stop-the-world · mixed GC", regions: s4, title: "Mixed GC", text: "The next few young collections are mixed: as well as eden, they evacuate a slice of the chosen old regions, as many as fit within the pause goal. Old garbage is reclaimed a bit at a time, with no full GC and no long pause." },
    { phase: "running", label: "Application running", regions: s5, title: "Humongous objects", text: "An object of half a region or more is humongous. It gets its own run of contiguous regions, allocated directly in old gen. Many huge short-lived arrays can be a G1 problem, because they skip the cheap young collection." },
  ];
}

const RCOLOR: Record<RType, string> = { free: "#f6efe6", E: "#f7c79c", S: "#e3b04b", O: "#b95a26", H: "#9b6bb5" };

function G1Scene({ s }: { s: GStep }) {
  const U = 26;
  return (
    <svg viewBox="-150 -40 420 300" role="img" aria-label={`G1 heap regions. ${s.title}`}>
      <IsoBox x={-0.3} y={-0.3} z={-0.25} w={COLS * 1.1 + 0.4} d={ROWS * 1.1 + 0.4} h={0.25} unit={U} color={s.phase === "pause" ? "#f3d9cf" : "#efe3d3"} />
      {s.regions.map((r, i) => {
        const x = (i % COLS) * 1.1;
        const y = Math.floor(i / COLS) * 1.1;
        const used = r.t !== "free";
        const h = !used ? 0.04 : r.t === "O" ? 0.2 + ((r.live ?? 60) / 100) * 0.6 : r.t === "H" ? 0.8 : 0.45;
        return (
          <g key={`${i}-${r.t}`} className={r.fresh ? "anim-drop" : undefined}>
            <IsoBox x={x} y={y} w={1} d={1} h={h} unit={U} color={r.cset ? "#c8473a" : RCOLOR[r.t]}
              stroke={used ? "#2b2420" : "#c9b9a6"} strokeWidth={r.cset ? 2 : used ? 1 : 0.6}
              label={r.t === "O" && r.live !== undefined ? `${r.live}%` : used ? r.t : undefined} labelSize={8.5}
              labelColor={r.t === "O" || r.t === "H" || r.cset ? "#fff" : "#2b2420"} />
          </g>
        );
      })}
      <FloorText x={0} y={ROWS * 1.1 + 0.55} unit={U} size={10} anchor="start" weight={700} color={s.phase === "pause" ? "#c8473a" : s.phase === "concurrent" ? "#4f8a83" : "#7a6a5d"}>
        {s.label.toUpperCase()}
      </FloorText>
    </svg>
  );
}

export function G1Regions() {
  const steps = g1Steps();
  const st = useStepper(steps.length, undefined, 3200);
  const s = steps[st.step];
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="diagram-grid">
        <div className="diagram-scene"><G1Scene s={s} /></div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>G1</span><span>{st.step + 1} / {steps.length}</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
          </div>
          <div className="panel">
            <div className="legend" style={{ flexDirection: "column", gap: 6 }}>
              <span><i style={{ background: RCOLOR.E, border: "1px solid #2b2420" }} />E: eden</span>
              <span><i style={{ background: RCOLOR.S, border: "1px solid #2b2420" }} />S: survivor</span>
              <span><i style={{ background: RCOLOR.O, border: "1px solid #2b2420" }} />old (taller means more live data)</span>
              <span><i style={{ background: "#c8473a", border: "1px solid #2b2420" }} />chosen for the next mixed GC</span>
              <span><i style={{ background: RCOLOR.H, border: "1px solid #2b2420" }} />H: humongous</span>
            </div>
          </div>
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}

// ------------------------------------------------------------------
// ZGC: moving objects while the program runs
// ------------------------------------------------------------------

interface ZStep {
  title: string;
  text: string;
  objAt: "A" | "both" | "B";
  fieldPoints: "A" | "B";
  pageA: "live" | "relocating" | "free";
  barrier?: "fast" | "slow";
  forwarding: boolean;
  label: string;
  pause?: boolean;
}

const ZSTEPS: ZStep[] = [
  { label: "Pause Mark Start · ~0.01 ms", pause: true, objAt: "A", fieldPoints: "A", pageA: "live", forwarding: false, title: "A pause for the roots only", text: "ZGC stops the threads just long enough to look at their stacks, which since JDK 16 is itself mostly done concurrently. The pause doesn't depend on how big the heap is or how many objects are live." },
  { label: "Concurrent mark · app running", objAt: "A", fieldPoints: "A", pageA: "live", forwarding: false, barrier: "fast", title: "Marking while the app runs", text: "GC threads trace the object graph while the application keeps running. Every time the application loads a reference from the heap, the JIT has inserted a load barrier: a couple of instructions that check some metadata bits kept in the pointer itself." },
  { label: "Concurrent relocate · app running", objAt: "both", fieldPoints: "A", pageA: "relocating", forwarding: true, title: "Copy the object, keep a forwarding entry", text: "Page A is mostly garbage, so ZGC evacuates it. A GC thread copies the Order object to page B and records old address → new address in a forwarding table. The field in Customer still points at the old copy." },
  { label: "Load barrier · slow path", objAt: "B", fieldPoints: "A", pageA: "free", forwarding: true, barrier: "slow", title: "The barrier catches a stale pointer", text: "The application reads customer.order. The barrier sees from the pointer's bits that it may be stale, looks the address up in the forwarding table and returns the new one. If the object hadn't been copied yet, the application thread would copy it itself." },
  { label: "Healed · app running", objAt: "B", fieldPoints: "B", pageA: "free", forwarding: false, barrier: "fast", title: "Self-healing", text: "The barrier also writes the new address back into the field, so the next load takes the fast path. Page A was freed as soon as its objects were copied, even before every pointer was fixed. That is how ZGC compacts the heap with pauses well under a millisecond." },
];

function ZScene({ s }: { s: ZStep }) {
  const U = 30;
  const [ax, ay] = iso(1.3, 3.9, 1.0, U); // customer object (holds the field)
  const target = s.fieldPoints === "A" ? iso(1.4, 0.9, 0.9, U) : iso(5.9, 0.9, 0.9, U);
  return (
    <svg viewBox="-180 -70 475 305" role="img" aria-label={`ZGC concurrent relocation. ${s.title}`}>
      <IsoBox x={-0.4} y={-0.4} z={-0.25} w={9.2} d={5.6} h={0.25} unit={U} color={s.pause ? "#f3d9cf" : "#efe3d3"} />
      {/* page A, page B */}
      <IsoBox x={0} y={0} w={3.6} d={2.2} h={0.12} unit={U} color={s.pageA === "free" ? "#f6efe6" : s.pageA === "relocating" ? "#f3d9cf" : "#fbe6d3"} stroke={s.pageA === "free" ? "#c9b9a6" : "#2b2420"} />
      <WallText x={0.05} y={2.2} z={-0.3} unit={U} size={10} anchor="start" weight={700}>page A {s.pageA === "free" ? "· freed" : s.pageA === "relocating" ? "· evacuating" : ""}</WallText>
      <IsoBox x={4.6} y={0} w={3.6} d={2.2} h={0.12} unit={U} color="#fbe6d3" />
      <WallText x={4.65} y={2.2} z={-0.3} unit={U} size={10} anchor="start" weight={700}>page B</WallText>
      {s.pageA !== "free" && [[0.2, 0.3], [2.4, 1.2]].map(([x, y], i) => (
        <IsoBox key={i} x={x} y={y} z={0.12} w={0.8} d={0.8} h={0.5} unit={U} color="#d8cdbf" />
      ))}
      {(s.objAt === "A" || s.objAt === "both") && (
        <IsoBox x={1} y={0.5} z={0.12} w={0.9} d={0.9} h={0.7} unit={U} color={s.objAt === "both" ? "#f2b47e" : "#e07a3f"} label="Order" labelSize={9} labelColor="#2b2420" opacity={s.objAt === "both" ? 0.7 : 1} />
      )}
      {(s.objAt === "B" || s.objAt === "both") && (
        <g className={s.objAt === "both" ? "anim-drop" : undefined}>
          <IsoBox x={5.5} y={0.5} z={0.12} w={0.9} d={0.9} h={0.7} unit={U} color="#e07a3f" label="Order" labelSize={9} labelColor="#2b2420" />
        </g>
      )}
      {/* the object holding the reference */}
      <IsoBox x={0.9} y={3.4} w={1} d={1} h={0.8} unit={U} color="#8fc1b8" label="Customer" labelSize={8.5} />
      <path d={`M${ax},${ay} Q${(ax + target[0]) / 2 + 30},${Math.min(ay, target[1]) - 40} ${target[0]},${target[1]}`} fill="none"
        stroke={s.barrier === "slow" ? "#c8473a" : "#2b2420"} strokeWidth={2} strokeDasharray={s.fieldPoints === "A" && s.pageA === "free" ? "5 4" : undefined} markerEnd="url(#zarrow)" />
      {s.forwarding && (
        <g>
          <IsoBox x={4.4} y={3.4} w={4} d={1.4} h={0.3} unit={U} color="#fbf6ef" />
          <FloorText x={4.55} y={4.1} z={0.31} unit={U} size={8.5} anchor="start" color="#2b2420" weight={700}>fwd: A+0x40 → B+0x00</FloorText>
        </g>
      )}
      {s.barrier && (
        <text x={-170} y={-50} fontSize={11} fontWeight={700} fill={s.barrier === "slow" ? "#c8473a" : "#4f8a83"} textAnchor="start">
          load barrier: {s.barrier === "slow" ? "slow path, look up + heal" : "fast path, pointer is good"}
        </text>
      )}
      <FloorText x={-0.3} y={5.6} unit={U} size={10} anchor="start" weight={700} color={s.pause ? "#c8473a" : "#4f8a83"}>{s.label.toUpperCase()}</FloorText>
      <defs>
        <marker id="zarrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#2b2420" />
        </marker>
      </defs>
    </svg>
  );
}

export function ZgcRelocation() {
  const st = useStepper(ZSTEPS.length, undefined, 3200);
  const s = ZSTEPS[st.step];
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="diagram-grid">
        <div className="diagram-scene"><ZScene s={s} /></div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>ZGC</span><span>{st.step + 1} / {ZSTEPS.length}</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
          </div>
          <div className="panel">
            <div className="panel-title"><span>What a load becomes</span></div>
            <pre className="code" style={{ fontSize: "0.74rem", whiteSpace: "pre-wrap" }}>{`Order o = customer.order;

// compiled as, roughly:
ptr = load(customer + 16)
if (ptr & BAD_BITS)    // barrier
  ptr = slow_path(ptr) // fix + heal
o = ptr`}</pre>
          </div>
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}
