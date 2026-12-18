"use client";

import { FloorText, IsoBox, iso, WallText } from "./iso";
import { StepControls, useStepper } from "./Stepper";

type Id = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I" | "J" | "K" | "L";
type Color = "white" | "grey" | "black";

interface Obj { id: Id; label: string; x: number; y: number; size: number }

// Where each object sits in the graph view, and how many cells it takes in memory.
const OBJS: Obj[] = [
  { id: "A", label: "Order", x: 1.2, y: 1.0, size: 2 },
  { id: "B", label: "Customer", x: 3.6, y: 0.4, size: 2 },
  { id: "C", label: "Address", x: 6.0, y: 0.4, size: 1 },
  { id: "D", label: "List", x: 3.6, y: 2.6, size: 1 },
  { id: "E", label: "Item", x: 6.0, y: 2.2, size: 1 },
  { id: "F", label: "Item", x: 6.0, y: 3.6, size: 1 },
  { id: "G", label: "Map", x: 1.2, y: 5.0, size: 2 },
  { id: "H", label: "Entry", x: 3.6, y: 5.0, size: 1 },
  { id: "I", label: "Node", x: 6.0, y: 5.6, size: 1 },
  { id: "J", label: "Node", x: 8.2, y: 5.6, size: 1 },
  { id: "K", label: "byte[]", x: 8.2, y: 3.6, size: 2 },
  { id: "L", label: "Temp", x: 8.2, y: 0.4, size: 1 },
];
const EDGES: [Id, Id][] = [["A", "B"], ["B", "C"], ["A", "D"], ["D", "E"], ["D", "F"], ["G", "H"], ["I", "J"], ["J", "I"], ["L", "C"]];
const ROOTS: { name: string; to: Id; y: number }[] = [
  { name: "local: order", to: "A", y: 1.0 },
  { name: "static: CACHE", to: "G", y: 5.0 },
];
/** Memory order (allocation order), used by sweep and compact. */
const MEMORY: Id[] = ["A", "I", "B", "K", "D", "J", "E", "L", "F", "C", "G", "H"];
const LIVE = new Set<Id>(["A", "B", "C", "D", "E", "F", "G", "H"]);

interface Step {
  title: string;
  text: string;
  colors: Partial<Record<Id, Color>>;
  roots?: boolean;
  memory: "before" | "swept" | "compacted";
}

const ALL_WHITE: Partial<Record<Id, Color>> = {};
const mark = (grey: Id[], black: Id[]) => {
  const c: Partial<Record<Id, Color>> = {};
  grey.forEach((g) => (c[g] = "grey"));
  black.forEach((b) => (c[b] = "black"));
  return c;
};

const STEPS: Step[] = [
  { title: "The heap fills up", text: "A program has been running for a while. Some objects are still in use, some were abandoned long ago. The heap doesn't know which is which: nothing is ever freed explicitly in Java.", colors: ALL_WHITE, memory: "before" },
  { title: "Start from the roots", text: "The collector starts from the GC roots: references it knows are in use right now. Local variables in every thread's stack frames, static fields of loaded classes, and a few JVM-internal handles.", colors: ALL_WHITE, roots: true, memory: "before" },
  { title: "Mark: what the roots point to", text: "Objects directly referenced by a root are marked grey: reachable, but their own fields haven't been scanned yet. Everything starts white, meaning not yet known to be reachable.", colors: mark(["A", "G"], []), roots: true, memory: "before" },
  { title: "Mark: follow the references", text: "The collector takes a grey object, scans its fields, greys everything it points to, and turns it black: reachable and fully scanned.", colors: mark(["B", "D", "H"], ["A", "G"]), roots: true, memory: "before" },
  { title: "Mark: keep going", text: "Breadth by breadth, the grey wavefront moves outward through the object graph.", colors: mark(["C", "E", "F"], ["A", "G", "B", "D", "H"]), roots: true, memory: "before" },
  { title: "Marking done", text: "No grey objects remain. Black means live. Every white object is garbage, including the two Nodes pointing at each other and Temp, which points at a live Address. What matters is whether a root can reach you, not whether something points at you.", colors: mark([], ["A", "G", "B", "D", "H", "C", "E", "F"]), roots: true, memory: "before" },
  { title: "Sweep: free the white objects", text: "A sweep walks the heap and turns every white object into free space. It's fast, but look at the memory strip: 6 cells are free, but in five separate holes, the biggest just 2 cells long. An object needing 3 cells fits in none of them. That is fragmentation.", colors: mark([], ["A", "G", "B", "D", "H", "C", "E", "F"]), memory: "swept" },
  { title: "Compact: slide everything together", text: "Compaction moves the live objects to one end and updates every reference to them. Now the free space is one block and allocation can go back to a simple pointer bump (chapter 7). The price: moving objects means pausing the application, or very clever tricks (chapter 10).", colors: mark([], ["A", "G", "B", "D", "H", "C", "E", "F"]), memory: "compacted" },
];

const FILL: Record<Color, string> = { white: "#fbf6ef", grey: "#e3b04b", black: "#4f8a83" };
const U = 30;

function Scene({ s }: { s: Step }) {
  const colorOf = (id: Id): Color => s.colors[id] ?? "white";
  const gone = (id: Id) => s.memory !== "before" && !LIVE.has(id);
  const top = (o: Obj) => iso(o.x + 0.45, o.y + 0.45, 0.75, U);
  const byId = Object.fromEntries(OBJS.map((o) => [o.id, o])) as Record<Id, Obj>;

  // The memory strip: one cell per unit, in allocation order.
  const cells: { id: Id | null }[] = [];
  const order = s.memory === "compacted" ? MEMORY.filter((m) => LIVE.has(m)) : MEMORY;
  for (const id of order) for (let i = 0; i < byId[id].size; i++) cells.push({ id: s.memory === "swept" && !LIVE.has(id) ? null : id });
  while (cells.length < 18) cells.push({ id: null });

  return (
    <svg viewBox="-315 -75 595 370" role="img" aria-label={`Mark, sweep and compact. ${s.title}`}>
      <IsoBox x={-2.6} y={-0.6} z={-0.25} w={12.4} d={7.4} h={0.25} unit={U} color="#efe3d3" />
      {/* roots: a stack frame and a class's statics */}
      <IsoBox x={-2.3} y={0.3} w={1.6} d={1.5} h={0.5} unit={U} color={s.roots ? "#c4ddd7" : "#e4d6c4"} />
      <IsoBox x={-2.3} y={4.3} w={1.6} d={1.5} h={0.5} unit={U} color={s.roots ? "#e3b04b" : "#e4d6c4"} />
      <WallText x={-2.2} y={1.8} z={0.25} unit={U} size={9} anchor="start" weight={700}>stack frame</WallText>
      <WallText x={-2.2} y={5.8} z={0.25} unit={U} size={9} anchor="start" weight={700}>statics</WallText>
      {ROOTS.map((r) => {
        const [x1, y1] = iso(-0.7, r.y + 0.3, 0.5, U);
        const [x2, y2] = top(byId[r.to]);
        return (
          <g key={r.name}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={s.roots ? "#2b2420" : "#c9b9a6"} strokeWidth={s.roots ? 2 : 1.2} markerEnd="url(#gcarrow)" />
            <FloorText x={-2.3} y={r.y + 1.95} unit={U} size={9} anchor="start" color="#4a3f37">{r.name}</FloorText>
          </g>
        );
      })}
      {EDGES.map(([a, b]) => {
        if (gone(a) || gone(b)) return null;
        const [x1, y1] = top(byId[a]);
        const [x2, y2] = top(byId[b]);
        const bend = a === "J" ? 14 : a === "I" ? -14 : 0;
        return <path key={a + b} d={`M${x1},${y1} Q${(x1 + x2) / 2},${(y1 + y2) / 2 + bend} ${x2},${y2}`} fill="none" stroke="#8d7e70" strokeWidth={1.4} markerEnd="url(#gcarrow)" />;
      })}
      {OBJS.map((o) => {
        if (gone(o.id)) return null;
        const c = colorOf(o.id);
        return (
          <g key={o.id}>
            <IsoBox x={o.x} y={o.y} w={0.9} d={0.9} h={0.75} unit={U} color={FILL[c]} labelColor={c === "black" ? "#fff" : "#2b2420"} label={o.label} labelSize={8.5} />
          </g>
        );
      })}
      {/* memory strip along the front */}
      <FloorText x={-2.4} y={7.7} unit={U} size={9.5} anchor="start" color="#7a6a5d" weight={700}>
        MEMORY, IN ADDRESS ORDER {s.memory === "swept" ? "· after sweep" : s.memory === "compacted" ? "· after compaction" : ""}
      </FloorText>
      {cells.map((c, i) => {
        const col = c.id ? FILL[colorOf(c.id)] : "#f6efe6";
        return (
          <IsoBox key={i} x={-2.4 + i * 0.66} y={8.1} w={0.6} d={0.9} h={c.id ? 0.35 : 0.03} unit={U}
            color={col} stroke={c.id ? "#2b2420" : "#c9b9a6"} strokeWidth={c.id ? 1 : 0.7} />
        );
      })}
      <defs>
        <marker id="gcarrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#4a3f37" />
        </marker>
      </defs>
    </svg>
  );
}

export default function GcBasics() {
  const st = useStepper(STEPS.length, undefined, 2800);
  const s = STEPS[st.step];
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="diagram-grid">
        <div className="diagram-scene"><Scene s={s} /></div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>{st.step < 2 ? "Setup" : st.step < 6 ? "Mark" : st.step === 6 ? "Sweep" : "Compact"}</span><span>{st.step + 1} / {STEPS.length}</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
          </div>
          <div className="panel">
            <div className="panel-title"><span>Tri-colour marking</span></div>
            <div className="legend" style={{ flexDirection: "column", gap: 6 }}>
              <span><i style={{ background: FILL.white, border: "1px solid #2b2420" }} />white: not reached (yet)</span>
              <span><i style={{ background: FILL.grey, border: "1px solid #2b2420" }} />grey: reached, fields not scanned</span>
              <span><i style={{ background: FILL.black, border: "1px solid #2b2420" }} />black: reached and scanned</span>
            </div>
          </div>
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}
