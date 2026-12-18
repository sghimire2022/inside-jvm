"use client";

import { FloorText, IsoBox, iso, WallText } from "./iso";
import { StepControls, useStepper } from "./Stepper";

interface O { id: string; age: number; dead?: boolean; root?: boolean; card?: boolean; fresh?: boolean }
interface Space { eden: O[]; s0: O[]; s1: O[]; old: O[] }
interface Step { title: string; text: string; heap: Space; focus: (keyof Space)[]; gc?: boolean; roots?: boolean; dirty?: boolean }

const o = (id: string, age = 0, extra: Partial<O> = {}): O => ({ id, age, ...extra });
const OLD0 = [o("X", 9), o("Y", 9, { card: true })];

const STEPS: Step[] = [
  {
    title: "New objects go to Eden", focus: ["eden"],
    text: "Every new object is allocated in Eden, the nursery, by bumping a pointer (chapter 7). Two objects from long ago already live in the old generation.",
    heap: { eden: ["a", "b", "c", "d", "e", "f", "g", "h", "i"].map((x) => o(x, 0, { fresh: true })), s0: [], s1: [], old: OLD0 },
  },
  {
    title: "Eden is full: minor GC", focus: ["eden", "old"], gc: true, roots: true, dirty: true,
    text: "A minor GC only collects the young generation. Its roots are the usual ones (here, locals pointing at b and g) plus any old object that points into the young generation: Y points at e. To find those without scanning all of old gen, the JVM keeps a card table, marking which parts of old gen were written to since the last GC.",
    heap: { eden: [o("a"), o("b", 0, { root: true }), o("c"), o("d"), o("e", 0, { root: true }), o("f"), o("g", 0, { root: true }), o("h"), o("i")], s0: [], s1: [], old: OLD0 },
  },
  {
    title: "Copy the survivors, wipe Eden", focus: ["eden", "s0"], gc: true,
    text: "b, e and g are live, and c is reachable through b. Those four are copied into survivor space S0 and their age becomes 1. The other five are never touched: Eden is simply declared empty. Work is proportional to what survives, not to what died.",
    heap: { eden: [], s0: [o("b", 1), o("c", 1), o("e", 1), o("g", 1)], s1: [], old: OLD0 },
  },
  {
    title: "Life goes on", focus: ["eden"],
    text: "The application keeps allocating into Eden. Meanwhile g and c, which survived one GC, are no longer used.",
    heap: { eden: ["j", "k", "l", "m", "n", "p", "q", "r", "s"].map((x) => o(x, 0, { fresh: true })), s0: [o("b", 1), o("c", 1, { dead: true }), o("e", 1), o("g", 1, { dead: true })], s1: [], old: OLD0 },
  },
  {
    title: "Second minor GC: S0 → S1", focus: ["eden", "s0", "s1"], gc: true,
    text: "Now live objects from both Eden and S0 are copied into S1. b and e turn 2, the new survivors k and n start at 1. The two survivor spaces swap roles on every collection, so one of them is always empty and ready to copy into.",
    heap: { eden: [], s0: [], s1: [o("b", 2), o("e", 2), o("k", 1), o("n", 1)], old: OLD0 },
  },
  {
    title: "Old enough: promotion", focus: ["s1", "old"], gc: true,
    text: "A few collections later, b and e have survived often enough. Past the tenuring threshold (up to 15, the most a 4-bit age field can hold, chapter 6) they are promoted, or tenured, into the old generation. Objects that live this long tend to live for a long time.",
    heap: { eden: [o("t", 0, { fresh: true }), o("u", 0, { fresh: true })], s0: [o("k", 2), o("n", 2)], s1: [], old: [...OLD0, o("b", 15, { fresh: true }), o("e", 15, { fresh: true })] },
  },
  {
    title: "When survivors overflow", focus: ["s0", "old"], gc: true,
    text: "If more survives a minor GC than fits in a survivor space, the excess goes straight to old gen, however young it is. That premature promotion fills old gen with objects that die soon after, which only a major (or full) collection can clean up. Try the Session cache scenario in the sandbox to watch it happen.",
    heap: { eden: [], s0: [o("v", 1), o("w", 1), o("x", 1), o("y", 1)], s1: [], old: [...OLD0, o("b", 15), o("e", 15), o("k", 3, { fresh: true }), o("n", 3, { fresh: true }), o("z", 1, { fresh: true }), o("q", 1, { fresh: true })] },
  },
];

const U = 28;
const AREAS: { key: keyof Space; name: string; x: number; y: number; w: number; d: number; cols: number }[] = [
  { key: "eden", name: "Eden", x: 0, y: 0, w: 4.6, d: 3.6, cols: 4 },
  { key: "s0", name: "S0", x: 5.0, y: 0, w: 2.2, d: 1.6, cols: 2 },
  { key: "s1", name: "S1", x: 5.0, y: 2.0, w: 2.2, d: 1.6, cols: 2 },
  { key: "old", name: "Old generation", x: 7.8, y: 0, w: 4.6, d: 3.6, cols: 4 },
];

function color(x: O) {
  if (x.dead) return "#d8cdbf";
  if (x.age >= 9) return "#b95a26";
  if (x.age === 0) return "#f7c79c";
  if (x.age === 1) return "#eb9a5c";
  return "#d8733a";
}

function Scene({ s }: { s: Step }) {
  return (
    <svg viewBox="-125 -55 480 300" role="img" aria-label={`Generational heap. ${s.title}`}>
      <IsoBox x={-0.4} y={-0.4} z={-0.25} w={13.2} d={4.6} h={0.25} unit={U} color="#efe3d3" />
      {AREAS.map((a) => {
        const on = s.focus.includes(a.key);
        const objs = s.heap[a.key];
        return (
          <g key={a.key}>
            <IsoBox x={a.x} y={a.y} w={a.w} d={a.d} h={0.12} unit={U} color={on ? "#fbe6d3" : "#f1e8dd"} stroke={on ? "#2b2420" : "#b9ab9b"} strokeWidth={on ? 1.5 : 1} />
            <WallText x={a.x + 0.05} y={a.y + a.d} z={-0.3} unit={U} size={10.5} anchor="start" weight={700} color={on ? "#2b2420" : "#8d7e70"}>{a.name}</WallText>
            {objs.map((x, i) => {
              const cx = a.x + 0.25 + (i % a.cols) * 1.08;
              const cy = a.y + 0.2 + Math.floor(i / a.cols) * (a.key === "eden" || a.key === "old" ? 1.15 : 0.75);
              const h = a.key === "s0" || a.key === "s1" ? 0.5 : 0.65;
              const sz = a.key === "s0" || a.key === "s1" ? 0.6 : 0.8;
              return (
                <g key={`${a.key}-${x.id}`} className={x.fresh ? "anim-drop" : undefined}>
                  <IsoBox x={cx} y={cy} z={0.12} w={sz} d={sz} h={h} unit={U} color={color(x)}
                    stroke={x.root ? "#2b2420" : "#4a3f37"} strokeWidth={x.root ? 2.2 : 1}
                    label={x.age > 0 && x.age < 9 ? `${x.id}${x.age}` : x.id} labelSize={9} labelColor={x.age >= 9 ? "#fff" : "#2b2420"} />
                </g>
              );
            })}
          </g>
        );
      })}
      {s.dirty && (() => {
        // Y (old) → e (eden): the old-to-young reference that the card table remembers.
        const [x1, y1] = iso(7.8 + 0.25 + 1.08 + 0.4, 0.6, 0.8, U);
        const [x2, y2] = iso(0.25 + 0.4, 1.35 + 0.4, 0.8, U);
        return (
          <g className="anim-token">
            <path d={`M${x1},${y1} Q${(x1 + x2) / 2},${Math.min(y1, y2) - 70} ${x2},${y2}`} fill="none" stroke="#c8473a" strokeWidth={2} strokeDasharray="5 3" markerEnd="url(#genarrow)" />
            <text x={(x1 + x2) / 2} y={Math.min(y1, y2) - 42} textAnchor="middle" fontSize={10} fontWeight={700} fill="#c8473a">dirty card: Y → e</text>
          </g>
        );
      })()}
      {s.gc && <FloorText x={6.1} y={4.05} unit={U} size={10} weight={700} color="#c8473a">STOP-THE-WORLD</FloorText>}
      <defs>
        <marker id="genarrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#c8473a" />
        </marker>
      </defs>
    </svg>
  );
}

export default function Generational() {
  const st = useStepper(STEPS.length, undefined, 3000);
  const s = STEPS[st.step];
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="diagram-grid">
        <div className="diagram-scene"><Scene s={s} /></div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>{s.gc ? "Minor GC" : "Running"}</span><span>{st.step + 1} / {STEPS.length}</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
          </div>
          <div className="panel">
            <div className="legend" style={{ flexDirection: "column", gap: 6 }}>
              <span><i style={{ background: "#f7c79c", border: "1px solid #2b2420" }} />new (age 0)</span>
              <span><i style={{ background: "#d8733a", border: "1px solid #2b2420" }} />survived minor GCs (the number is its age)</span>
              <span><i style={{ background: "#b95a26", border: "1px solid #2b2420" }} />tenured, in old gen</span>
              <span><i style={{ background: "#d8cdbf", border: "1px solid #2b2420" }} />garbage, not collected yet</span>
              <span><i style={{ background: "#fbf6ef", border: "2.5px solid #2b2420" }} />referenced from a root</span>
            </div>
          </div>
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}
