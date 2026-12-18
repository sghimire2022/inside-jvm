"use client";

import { useState } from "react";
import { FloorText, IsoBox, iso } from "./iso";
import LogPanel from "./LogPanel";
import { StepControls, useStepper } from "./Stepper";

const U = 28;

// ------------------------------------------------------------------
// Tiered compilation: one method's versions, tier by tier
// ------------------------------------------------------------------

type St = "active" | "idle" | "retired";
type Row = "square" | "sum" | "osr";
interface Cell { st: St; tier?: number }
interface TierStep {
  title: string;
  text: string;
  upto: number;
  on: number[];
  cells: Record<Row, { t0?: Cell; c1?: Cell; c2?: Cell }>;
}

/** Real output of `java -XX:+PrintCompilation Hot` on JDK 21 (the Hot:: lines only). */
const HOT_LOG_RAW = [
  "26    7 %     3       Hot::sum @ 4 (25 bytes)",
  "26    6       2       Hot::square (4 bytes)",
  "26    8       3       Hot::sum (25 bytes)",
  "26   10 %     4       Hot::sum @ 4 (25 bytes)",
  "28    7 %     3       Hot::sum @ 4 (25 bytes)   made not entrant",
  "28    9       4       Hot::square (4 bytes)",
  "29    6       2       Hot::square (4 bytes)   made not entrant",
  "29   11       4       Hot::sum (25 bytes)",
  "30    8       3       Hot::sum (25 bytes)   made not entrant",
];
/** Same lines, with the widest runs of spaces narrowed so they fit the side panel. */
const narrow = (l: string) => l.replace(/^(\d+) +(\d+) (.) +(\d) +/, (_, t, id, f, tier) => `${t} ${id.padStart(2)} ${f} ${tier}  `);
const HOT_LOG = HOT_LOG_RAW.map(narrow);

const A = (tier?: number): Cell => ({ st: "active", tier });
const I = (tier?: number): Cell => ({ st: "idle", tier });
const R = (tier?: number): Cell => ({ st: "retired", tier });

const TIER_STEPS: TierStep[] = [
  {
    title: "Everything starts in the interpreter",
    text: "main calls sum 20,000 times, and sum calls square 1,000 times per call. At first every bytecode is run by the interpreter, which also counts how often each method is called and how often each loop jumps back to its start.",
    upto: -1, on: [],
    cells: { square: { t0: A() }, sum: { t0: A() }, osr: {} },
  },
  {
    title: "A hot loop gets compiled mid-flight",
    text: "The very first call to sum loops 1,000 times, and its back-edge counter crosses the threshold before the call returns. C1 compiles the loop, and the running frame jumps into compiled code at bytecode 4, the loop's head. That is on-stack replacement (OSR), shown as % in the log.",
    upto: 0, on: [0],
    cells: { square: { t0: A() }, sum: { t0: A() }, osr: { c1: A(3) } },
  },
  {
    title: "C1 compiles both methods",
    text: "After a few hundred calls, C1 compiles square and sum. Tier 3 code is fast but also records a profile: which branches are taken, which types appear. square got tier 2, a lighter profile, because C2's queue was busy. From now on, calls go to the compiled versions.",
    upto: 2, on: [1, 2],
    cells: { square: { t0: I(), c1: A(2) }, sum: { t0: I(), c1: A(3) }, osr: { c1: A(3) } },
  },
  {
    title: "C2 takes the profile and goes further",
    text: "Once the counters pass the tier 4 thresholds, the method goes to C2, the optimising compiler. It uses the profile C1 gathered to make bets: inline this, unroll that, skip the branch that never runs. The OSR loop is first.",
    upto: 3, on: [3],
    cells: { square: { t0: I(), c1: A(2) }, sum: { t0: I(), c1: A(3) }, osr: { c1: I(3), c2: A(4) } },
  },
  {
    title: "Old versions are made not entrant",
    text: "When the better version is ready, the old one is marked not entrant: no new call can enter it. Threads already inside finish normally, and the code cache space is reclaimed later. square now has its C2 version too.",
    upto: 5, on: [4, 5],
    cells: { square: { t0: I(), c1: I(2), c2: A(4) }, sum: { t0: I(), c1: A(3) }, osr: { c1: R(3), c2: A(4) } },
  },
  {
    title: "Steady state: all C2, all inside 30 ms",
    text: "By 30 ms both methods run C2 code, and the C1 versions are retired. C2 also inlined square into sum (next diagram), so the call disappears completely. The interpreter versions never go away: they are the fallback if a bet turns out wrong.",
    upto: 8, on: [6, 7, 8],
    cells: { square: { t0: I(), c1: R(2), c2: A(4) }, sum: { t0: I(), c1: R(3), c2: A(4) }, osr: { c1: R(3), c2: A(4) } },
  },
];

const ROWS: { id: Row; label: string; y: number }[] = [
  { id: "square", label: "square()", y: 0 },
  { id: "sum", label: "sum()", y: 2.2 },
  { id: "osr", label: "sum loop (OSR)", y: 4.4 },
];
const COLS: { id: "t0" | "c1" | "c2"; label: string; sub: string; x: number; color: string }[] = [
  { id: "t0", label: "Interpreter", sub: "tier 0", x: 0, color: "#d9c7b0" },
  { id: "c1", label: "C1", sub: "tiers 1–3", x: 4, color: "#e3b04b" },
  { id: "c2", label: "C2", sub: "tier 4", x: 8, color: "#4f8a83" },
];

function TierScene({ s }: { s: TierStep }) {
  return (
    <svg viewBox="-250 -50 560 330" role="img" aria-label={`Tiered compilation. ${s.title}`}>
      {COLS.map((c) => (
        <g key={c.id}>
          <IsoBox x={c.x - 0.3} y={-0.4} z={-0.2} w={3.4} d={6.6} h={0.2} unit={U} color="#efe3d3" stroke="#c9b9a6" strokeWidth={0.8} />
          <FloorText x={c.x + 1.4} y={6.7} unit={U} size={11} weight={700} color="#2b2420">{c.label}</FloorText>
          <FloorText x={c.x + 1.4} y={7.35} unit={U} size={9} color="#7a6a5d">{c.sub}</FloorText>
        </g>
      ))}
      {ROWS.map((r) => (
        <FloorText key={r.id} x={-0.6} y={r.y + 0.8} unit={U} size={10} anchor="end" weight={700} color="#4a3f37">{r.label}</FloorText>
      ))}
      {ROWS.map((r) =>
        COLS.map((c) => {
          const cell = s.cells[r.id][c.id];
          if (!cell) return null;
          const retired = cell.st === "retired";
          const active = cell.st === "active";
          const color = retired ? "#ddd3c7" : active ? c.color : "#f6efe6";
          const label = retired ? "retired" : c.id === "t0" ? "bytecode" : `tier ${cell.tier}`;
          return (
            <IsoBox key={r.id + c.id} x={c.x} y={r.y} w={2.8} d={1.6} h={retired ? 0.12 : active ? 0.8 : 0.4} unit={U}
              color={color} strokeWidth={active ? 2 : 1} stroke={retired ? "#b9ab9b" : "#2b2420"}
              label={label} labelSize={9} labelColor={active && c.id === "c2" ? "#fff" : retired ? "#8d7e70" : "#2b2420"} />
          );
        }),
      )}
      {ROWS.map((r) => {
        // An arrow from the row label to whichever version calls go to now.
        const act = COLS.find((c) => s.cells[r.id][c.id]?.st === "active");
        if (!act) return null;
        const [x, y] = iso(act.x + 1.4, r.y + 0.8, 1.05, U);
        return <circle key={r.id} cx={x} cy={y - 6} r={4} fill="#c4552d" />;
      })}
    </svg>
  );
}

export function TieredPipeline() {
  const st = useStepper(TIER_STEPS.length, undefined, 3200);
  const s = TIER_STEPS[st.step];
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="diagram-grid">
        <div className="diagram-scene stack">
          <TierScene s={s} />
          <div className="legend" style={{ justifyContent: "center" }}>
            <span><i style={{ background: "#c4552d", borderRadius: 99 }} />where calls go now</span>
            <span><i style={{ background: "#f6efe6", border: "1px solid #2b2420" }} />still there, unused</span>
            <span><i style={{ background: "#ddd3c7" }} />made not entrant</span>
          </div>
        </div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>Tiered compilation</span><span>{st.step + 1} / {TIER_STEPS.length}</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
          </div>
          <LogPanel title="PrintCompilation" command="java -XX:+PrintCompilation Hot" lines={HOT_LOG} upto={s.upto} on={s.on} />
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}

// ------------------------------------------------------------------
// Inlining: what C2 does to sum()
// ------------------------------------------------------------------

interface CodeStep { title: string; text: string; label: string; code: string; hl: number[] }

const CODE_STEPS: CodeStep[] = [
  {
    title: "The source",
    label: "Hot.java",
    text: "Two tiny methods. In the interpreter, every call to square costs a new frame, argument passing and a return: far more work than the multiplication itself.",
    code: `static int square(int x) { return x * x; }

static long sum(int n) {
    long s = 0;
    for (int i = 0; i < n; i++)
        s += square(i);
    return s;
}`,
    hl: [5],
  },
  {
    title: "The bytecode C2 starts from",
    label: "javap -c Hot (sum)",
    text: "This is the real bytecode of sum. The call is the invokestatic at index 11. The log line \"@ 11 Hot::square (4 bytes) inline (hot)\" means C2 replaced exactly that instruction with the body of square.",
    code: ` 4: iload_3
 5: iload_0
 6: if_icmpge     23
 9: lload_1
10: iload_3
11: invokestatic  #7   // Method square:(I)I
14: i2l
15: ladd
16: lstore_1
17: iinc          3, 1
20: goto          4`,
    hl: [5],
  },
  {
    title: "After inlining",
    label: "what C2 effectively compiles",
    text: "The call is gone: no frame, no jump, no return. square is only 4 bytes of bytecode, well under the 35-byte MaxInlineSize, so it is always worth copying in. Bigger methods are inlined only when the profile says they are hot (up to 325 bytes, FreqInlineSize).",
    code: `static long sum(int n) {
    long s = 0;
    for (int i = 0; i < n; i++)
        s += (long) (i * i);   // square's body, copied in
    return s;
}`,
    hl: [3],
  },
  {
    title: "What inlining unlocks",
    label: "the shape of the optimised loop",
    text: "Inlining matters less for the call it removes than for what it lets C2 see. With the whole loop body in one place, C2 can unroll it, keep s and i in registers, and drop checks it can prove are unnecessary. This is a sketch: C2 works on a graph of nodes, not on Java.",
    code: `long s = 0; int i = 0;
for (; i + 3 < n; i += 4) {      // unrolled 4x
    s += (long)(i*i) + (long)((i+1)*(i+1))
       + (long)((i+2)*(i+2)) + (long)((i+3)*(i+3));
}
for (; i < n; i++) s += (long)(i*i);  // leftovers
return s;                          // s, i live in registers`,
    hl: [1, 2, 3],
  },
];

export function InliningView() {
  const st = useStepper(CODE_STEPS.length, undefined, 3600);
  const s = CODE_STEPS[st.step];
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="diagram-grid">
        <div className="diagram-scene" style={{ minHeight: 0, alignItems: "stretch" }}>
          <div className="codepane">
            <div className="codepane-label">{s.label}</div>
            {s.code.split("\n").map((l, i) => (
              <div key={i} className={`cl${s.hl.includes(i) ? " hl" : ""}`}>{l || " "}</div>
            ))}
          </div>
        </div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>Inlining</span><span>{st.step + 1} / {CODE_STEPS.length}</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
          </div>
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}

// ------------------------------------------------------------------
// Escape analysis: the Point that never reaches the heap
// ------------------------------------------------------------------

const EA_ITER = 7;

export function EscapeAnalysis() {
  const [ea, setEa] = useState(true);
  const st = useStepper(EA_ITER, ea, 900);
  const i = st.step;
  const cells = 9;
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="diagram-grid">
        <div className="diagram-scene">
          <svg viewBox="-200 -70 470 300" role="img" aria-label={`Escape analysis ${ea ? "on" : "off"}, iteration ${i + 1}`}>
            {/* CPU with two registers */}
            <IsoBox x={-0.4} y={-0.4} z={-0.25} w={3.6} d={3.4} h={0.25} unit={U} color="#efe3d3" />
            <FloorText x={1.4} y={3.4} unit={U} size={10} weight={700}>CPU registers</FloorText>
            <IsoBox x={0} y={0} w={1.4} d={1.2} h={ea ? 0.9 : 0.5} unit={U} color={ea ? "#4f8a83" : "#f6efe6"} label={ea ? `x=${i}` : "ref"} labelSize={9} labelColor={ea ? "#fff" : "#2b2420"} />
            <IsoBox x={1.8} y={0} w={1.4} d={1.2} h={ea ? 0.9 : 0.5} unit={U} color={ea ? "#4f8a83" : "#f6efe6"} label={ea ? `y=${i + 1}` : "…"} labelSize={9} labelColor={ea ? "#fff" : "#2b2420"} />
            <IsoBox x={0.9} y={1.6} w={1.4} d={1.0} h={0.5} unit={U} color="#e3b04b" label={`i=${i}`} labelSize={9} />
            {/* eden, as in chapter 7 */}
            <IsoBox x={4.4} y={-0.4} z={-0.25} w={6.2} d={3.4} h={0.25} unit={U} color="#efe3d3" />
            <FloorText x={7.5} y={3.4} unit={U} size={10} weight={700}>eden (heap)</FloorText>
            {Array.from({ length: cells }, (_, k) => {
              const used = !ea && k <= i;
              const col = k % 3, row = Math.floor(k / 3);
              return (
                <IsoBox key={`${k}-${ea}`} x={4.7 + col * 1.95} y={row * 0.95} w={1.75} d={0.8} h={used ? 0.55 : 0.03} unit={U}
                  color={used ? (k === i ? "#e3b04b" : "#e9d9c3") : "#f6efe6"} stroke={used ? "#2b2420" : "#c9b9a6"} strokeWidth={used ? 1 : 0.7}
                  label={used ? "Point" : undefined} labelSize={8} />
              );
            })}
            {!ea && (() => {
              const [x1, y1] = iso(0.7, 0.6, 0.5, U);
              const k = Math.min(i, cells - 1);
              const [x2, y2] = iso(4.7 + (k % 3) * 1.95 + 0.9, Math.floor(k / 3) * 0.95 + 0.4, 0.55, U);
              return <path d={`M${x1},${y1} Q${(x1 + x2) / 2},${Math.min(y1, y2) - 40} ${x2},${y2}`} fill="none" stroke="#c4552d" strokeWidth={1.6} strokeDasharray="4 3" />;
            })()}
          </svg>
        </div>
        <div className="side">
          <div className="panel">
            <div className="panel-title"><span>Escape analysis</span><span>call {i + 1}</span></div>
            <div className="seg" role="group" aria-label="Escape analysis">
              <button aria-pressed={ea} onClick={() => setEa(true)}>On (default)</button>
              <button aria-pressed={!ea} onClick={() => setEa(false)}><code>-XX:-DoEscapeAnalysis</code></button>
            </div>
            <pre className="snippet" style={{ margin: "10px 0 0", whiteSpace: "pre-wrap" }}>{`static int distSq(int i) {
    Point p = new Point(i, i + 1);
    return p.x()*p.x() + p.y()*p.y();
}`}</pre>
            <p style={{ margin: "10px 0 0" }} aria-live="polite">
              {ea
                ? "C2 sees that p never leaves distSq: it isn't returned, stored in a field or passed anywhere. So it never creates the object. The two fields become two values in registers (scalar replacement). No allocation, no header, nothing for the GC."
                : "With escape analysis off, every call really allocates a 24-byte Point in eden (12-byte header, two 4-byte ints, padded to 8, as in chapter 6). Each one is garbage a moment later, so eden fills and young GCs follow."}
            </p>
          </div>
          <div className="panel">
            <div className="panel-title"><span>100 million calls, measured</span></div>
            <div className="metrics">
              <div className={`metric${ea ? "" : " bad"}`}><div className="label">Allocated</div><div className="value">{ea ? "160" : "2.4"}<small>{ea ? "bytes" : "GB"}</small></div></div>
              <div className={`metric${ea ? "" : " bad"}`}><div className="label">Time</div><div className="value">{ea ? "52" : "495"}<small>ms</small></div></div>
            </div>
            <p className="muted" style={{ margin: "8px 0 0", fontSize: "0.8rem" }}>From <code>Escape.java</code> on JDK 21, measured with ThreadMXBean.getCurrentThreadAllocatedBytes after a warm-up.</p>
          </div>
        </div>
      </div>
      <StepControls s={st} label="call" />
    </div>
  );
}

// ------------------------------------------------------------------
// Deoptimisation: a bet that goes wrong
// ------------------------------------------------------------------

interface DeoptStep {
  title: string;
  text: string;
  upto: number;
  on: number[];
  /** Where execution is happening. */
  where: "interp" | "c2" | "trap";
  shapes: ("c" | "s")[];
  c2: "none" | "circle" | "retired" | "both";
  profile: string;
}

const DEOPT_LOG = [
  "   @ 27   Shapes$Circle::area (14 bytes)   inline (hot)",
  "    \\-> TypeProfile (1523902/1523902 counts) = Shapes$Circle",
  "--- now a Square appears ---",
  "cid=17 level=4 Shapes.total([LShapes$Shape;)D trap_bci=27 class_check",
  narrow("47   17       4       Shapes::total (42 bytes)   made not entrant"),
  narrow("48   19       4       Shapes::total (42 bytes)"),
  "   @ 27   Shapes$Circle::area (14 bytes)   inline (hot)",
  "   @ 27   Shapes$Square::area (10 bytes)   inline (hot)",
  "    \\-> TypeProfile (9/2045615 counts) = Shapes$Square",
];

const DEOPT_STEPS: DeoptStep[] = [
  {
    title: "The profile: only circles",
    text: "total() loops over an array of Shape and calls s.area(), an interface call at bytecode 27. While C1 code runs, the profile records which classes actually show up there. For 20,000 rounds, every single one is a Circle.",
    upto: -1, on: [], where: "interp", shapes: ["c", "c", "c", "c", "c"], c2: "none", profile: "Circle 100%",
  },
  {
    title: "C2 bets on it",
    text: "C2 compiles total() with Circle.area inlined directly, no virtual dispatch at all. It can't prove that only circles will ever come, so it adds a guard: one cheap compare of the object's class pointer. If it fails, an uncommon trap fires.",
    upto: 1, on: [0, 1], where: "c2", shapes: ["c", "c", "c", "c", "c"], c2: "circle", profile: "Circle 100%",
  },
  {
    title: "The fast path",
    text: "Each circle passes the guard and runs the inlined multiplication. This is the code that runs for the next millions of iterations: as fast as if area() had been written in the loop by hand.",
    upto: 1, on: [], where: "c2", shapes: ["c", "c", "c", "c", "c"], c2: "circle", profile: "Circle 100%",
  },
  {
    title: "A Square arrives",
    text: "The program puts one Square into the array. The guard sees an unexpected class and takes the uncommon trap: a call out of compiled code back into the JVM. The log names the method, the bytecode (27) and the reason: class_check.",
    upto: 3, on: [2, 3], where: "trap", shapes: ["c", "c", "s", "c", "c"], c2: "circle", profile: "Circle 100%",
  },
  {
    title: "Deoptimise: back to the interpreter",
    text: "The JVM rebuilds the compiled frame as an interpreter frame: it works out the value of every local variable and stack slot at bytecode 27, and the interpreter carries on from exactly there. Nothing is lost. The compiled code is made not entrant.",
    upto: 4, on: [4], where: "interp", shapes: ["c", "c", "s", "c", "c"], c2: "retired", profile: "Circle 99.9% · Square",
  },
  {
    title: "Re-profile and recompile",
    text: "The profile now contains both classes, so the next C2 version inlines both area() methods behind a class check: a bimorphic call site. Squares are only 9 calls in 2 million, but they still get a fast path. If a third class showed up, C2 would fall back to a real virtual call.",
    upto: 8, on: [5, 6, 7, 8], where: "c2", shapes: ["c", "c", "s", "c", "c"], c2: "both", profile: "Circle 99.9996% · Square",
  },
];

function DeoptScene({ s }: { s: DeoptStep }) {
  const c2Color = s.c2 === "retired" ? "#ddd3c7" : s.c2 === "none" ? "#f6efe6" : "#4f8a83";
  const interpOn = s.where === "interp";
  const guardUp = s.c2 === "circle" || s.c2 === "both";
  const c2Label = s.c2 === "none" ? "not compiled yet" : s.c2 === "retired" ? "not entrant" : s.c2 === "both" ? "C2: both inlined" : "C2: Circle inlined";
  return (
    <svg viewBox="-215 -75 500 300" role="img" aria-label={`Deoptimisation. ${s.title}`}>
      {/* conveyor of shapes, flowing towards the compiled code */}
      <IsoBox x={-0.4} y={1.3} z={-0.2} w={5.4} d={1.4} h={0.2} unit={U} color="#efe3d3" />
      <FloorText x={-0.3} y={3.2} unit={U} size={9} anchor="start" color="#7a6a5d" weight={700}>shapes[i].area()</FloorText>
      {s.shapes.map((k, j) => (
        <IsoBox key={j} x={0 + j * 0.95} y={1.6} w={0.75} d={0.8} h={0.55} unit={U}
          color={k === "c" ? "#c4ddd7" : "#e3b04b"} label={k === "c" ? "●" : "■"} labelSize={9} strokeWidth={k === "s" && s.where === "trap" ? 2.2 : 1} />
      ))}
      {/* the guard */}
      <IsoBox x={5.2} y={0.9} w={0.4} d={2.2} h={guardUp ? 1.4 : 0.1} unit={U} color={s.where === "trap" ? "#c0473a" : "#8d7e70"} />
      {/* C2 code */}
      <IsoBox x={6.0} y={0} z={-0.2} w={5} d={4} h={0.2} unit={U} color="#efe3d3" />
      <IsoBox x={6.4} y={0.4} w={4.2} d={3.2} h={s.c2 === "retired" ? 0.15 : s.c2 === "none" ? 0.05 : s.where === "c2" ? 1.0 : 0.7} unit={U}
        color={c2Color} strokeWidth={s.where === "c2" ? 2 : 1} stroke={s.c2 === "retired" ? "#b9ab9b" : "#2b2420"}
        label={c2Label} labelSize={9} labelColor={guardUp ? "#fff" : "#8d7e70"} />
      {/* the interpreter, in front */}
      <IsoBox x={0} y={4.4} z={-0.2} w={4.6} d={3.4} h={0.2} unit={U} color="#efe3d3" />
      <IsoBox x={0.4} y={4.8} w={3.8} d={2.6} h={interpOn ? 1.0 : 0.45} unit={U} color={interpOn ? "#e3b04b" : "#f6efe6"} strokeWidth={interpOn ? 2 : 1} label="interpreter" labelSize={9} />
      {s.where === "trap" && (() => {
        const [x1, y1] = iso(5.4, 2.4, 1.4, U);
        const [x2, y2] = iso(2.6, 5.8, 0.6, U);
        return (
          <g>
            <path d={`M${x1},${y1} Q${x1 + 30},${(y1 + y2) / 2 + 20} ${x2 + 10},${y2}`} fill="none" stroke="#c0473a" strokeWidth={2.2} strokeDasharray="5 4" markerEnd="url(#deoptarrow)" />
            <text x={(x1 + x2) / 2} y={y2 - 16} textAnchor="middle" fontFamily="var(--mono)" fontSize={10} fontWeight={700} fill="#c0473a">uncommon trap</text>
          </g>
        );
      })()}
      <defs>
        <marker id="deoptarrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#c0473a" />
        </marker>
      </defs>
    </svg>
  );
}

export function Deoptimization() {
  const st = useStepper(DEOPT_STEPS.length, undefined, 3400);
  const s = DEOPT_STEPS[st.step];
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="diagram-grid">
        <div className="diagram-scene stack">
          <DeoptScene s={s} />
          <p className="muted mono" style={{ textAlign: "center", margin: 0, fontSize: "0.8rem" }}>profile at bytecode 27: {s.profile}{s.c2 === "circle" ? " · guard: is it a Circle?" : s.c2 === "both" ? " · guard: Circle or Square?" : ""}</p>
        </div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>Speculate, then deoptimise</span><span>{st.step + 1} / {DEOPT_STEPS.length}</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
          </div>
          <LogPanel title="PrintInlining + deoptimization log" lines={DEOPT_LOG} upto={s.upto} on={s.on} />
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}
