"use client";

import { useState } from "react";
import Bytecode from "./Bytecode";
import { FloorText, IsoBox, iso, WallText } from "./iso";
import { StepControls, useStepper } from "./Stepper";

type AreaId = "heap" | "metaspace" | "codecache" | "stack" | "pc" | "native";

const AREAS: Record<AreaId, { name: string; scope: "shared" | "per thread"; holds: string; flag: string; error: string; extra: string }> = {
  heap: {
    name: "Heap", scope: "shared", holds: "Every object and array. Also each class's java.lang.Class object, which is where static fields live.",
    flag: "-Xms / -Xmx", error: "OutOfMemoryError: Java heap space",
    extra: "The garbage collector owns it. It is split into a young generation (eden and two survivor spaces) and an old generation, which is the subject of chapters 8 and 9.",
  },
  metaspace: {
    name: "Metaspace", scope: "shared", holds: "Class metadata: method bytecode, the runtime constant pool, field layouts, vtables.",
    flag: "-XX:MaxMetaspaceSize (unlimited by default)", error: "OutOfMemoryError: Metaspace",
    extra: "It lives in native memory, outside the Java heap. It replaced PermGen in Java 8. Metadata is freed when its class loader becomes unreachable.",
  },
  codecache: {
    name: "Code cache", scope: "shared", holds: "Machine code produced by the JIT compilers, plus small stubs and adapters.",
    flag: "-XX:ReservedCodeCacheSize (240 MB with tiered compilation)", error: "Warning: CodeCache is full. Compiler has been disabled.",
    extra: "When it fills up, the JVM keeps running but stops compiling, so hot code stays in the slow interpreter. Chapter 11 covers the JIT.",
  },
  stack: {
    name: "JVM stack", scope: "per thread", holds: "One frame per method call in progress. Each frame has local variable slots and an operand stack.",
    flag: "-Xss (1 MB by default on 64-bit Linux)", error: "StackOverflowError",
    extra: "Frames are pushed on a call and popped on return. Nothing here needs garbage collection, which is why stack data is so cheap.",
  },
  pc: {
    name: "PC register", scope: "per thread", holds: "The offset of the bytecode instruction the thread is executing now.",
    flag: "none", error: "none",
    extra: "Every thread needs its own, because each one is somewhere different in the code. It is undefined while the thread runs a native method.",
  },
  native: {
    name: "Native stack", scope: "per thread", holds: "Frames for native methods written in C or C++, called through JNI.",
    flag: "shares -Xss in HotSpot", error: "StackOverflowError",
    extra: "The spec allows a separate native stack. HotSpot uses one stack per thread for both Java and native frames, so we draw them side by side.",
  },
};

interface Step {
  focus: AreaId[];
  title: string;
  text: string;
  frames: { name: string; detail?: string }[];
  pc: string;
  pointClass: boolean;
  point?: "new" | "init" | "ready" | "garbage";
  pRef?: boolean;
  method?: { name: "main" | "<init>" | "distanceSquared"; pcs: number[] };
  native?: string;
  console?: string;
}

const STEPS: Step[] = [
  { focus: ["heap", "metaspace", "codecache", "stack"], title: "The JVM starts", text: "Before main runs, the JVM reserves the heap, loads the core classes into metaspace, creates the main thread with its own stack and PC register, and allocates objects such as System.out.", frames: [], pc: "—", pointClass: false },
  { focus: ["metaspace"], title: "Point is loaded", text: "The class loader reads Point.class. Its methods, bytecode and runtime constant pool go into metaspace, shared by every thread.", frames: [], pc: "—", pointClass: true },
  { focus: ["stack", "pc"], title: "main gets a frame", text: "Calling main pushes the first frame onto the main thread's stack: slots for args and p, and an empty operand stack. The PC points at instruction 0.", frames: [{ name: "main", detail: "args · p=?" }], pc: "0", pointClass: true, method: { name: "main", pcs: [0] } },
  { focus: ["heap"], title: "new Point: memory on the heap", text: "new reserves 24 bytes in eden: a 12-byte header and two 4-byte ints, rounded up to 8. The fields start at zero. A reference to the object lands on main's operand stack.", frames: [{ name: "main", detail: "stack: ref" }], pc: "0", pointClass: true, point: "new", method: { name: "main", pcs: [0, 3, 4, 5] } },
  { focus: ["stack", "heap"], title: "The constructor runs", text: "invokespecial calls <init> in a new frame on top of main's. It writes x = 3 and y = 4 into the object on the heap.", frames: [{ name: "main" }, { name: "<init>", detail: "this · x=3 · y=4" }], pc: "6", pointClass: true, point: "init", method: { name: "main", pcs: [6] } },
  { focus: ["stack", "heap"], title: "p points into the heap", text: "<init> returns and its frame is gone. astore_1 saves the reference in local slot 1. The variable p lives on the stack, and the object it refers to lives on the heap.", frames: [{ name: "main", detail: "args · p=→Point" }], pc: "9", pointClass: true, point: "ready", pRef: true, method: { name: "main", pcs: [9] } },
  { focus: ["stack", "pc", "heap"], title: "distanceSquared", text: "invokevirtual pushes another frame. Its getfield instructions follow the reference and read x and y straight from the heap object. The PC now counts through distanceSquared's code.", frames: [{ name: "main" }, { name: "distanceSquared", detail: "this · stack: 9, 16" }], pc: "18", pointClass: true, point: "ready", pRef: true, method: { name: "main", pcs: [10, 13, 14] } },
  { focus: ["native", "pc"], title: "println goes native", text: "println eventually calls a native method that asks the operating system to write bytes. That frame is C code, and the thread's PC register is undefined until it returns.", frames: [{ name: "main" }, { name: "println", detail: "PrintStream" }], pc: "undefined", pointClass: true, point: "ready", pRef: true, native: "writeBytes (C)", method: { name: "main", pcs: [17] }, console: "25" },
  { focus: ["codecache"], title: "If it were hot…", text: "This program is too short for the JIT to care. If distanceSquared ran ten thousand times, its machine code would be compiled and stored in the code cache.", frames: [{ name: "main" }], pc: "20", pointClass: true, point: "ready", pRef: true, method: { name: "main", pcs: [20] }, console: "25" },
  { focus: ["stack", "heap"], title: "main returns", text: "The last frame pops and the stack is empty. Nothing refers to the Point object any more, so it is garbage. Nobody frees it explicitly: the garbage collector will reclaim it (chapter 8).", frames: [], pc: "—", pointClass: true, point: "garbage", console: "25" },
];

const U = 24;
const POS: Record<AreaId, { x: number; y: number; w: number; d: number; h: number; color: string }> = {
  heap: { x: 0, y: 0, w: 8.4, d: 4.2, h: 0.35, color: "#f7d3b3" },
  metaspace: { x: 9, y: 0, w: 3.6, d: 4.2, h: 0.35, color: "#e3b04b" },
  codecache: { x: 13.2, y: 0, w: 2.8, d: 4.2, h: 0.35, color: "#c9a0dc" },
  stack: { x: 0.4, y: 6.4, w: 2.8, d: 2.8, h: 0.3, color: "#c4ddd7" },
  pc: { x: 3.8, y: 7.2, w: 1.2, d: 1.2, h: 0.5, color: "#8fc1b8" },
  native: { x: 5.6, y: 6.4, w: 2.4, d: 2.8, h: 0.3, color: "#d8cdbf" },
};

function Scene({ s, picked, onPick, threads }: { s: Step; picked: AreaId | null; onPick: (a: AreaId) => void; threads: number }) {
  const lit = (a: AreaId) => s.focus.includes(a) || picked === a;
  const area = (id: AreaId, label: string) => {
    const p = POS[id];
    const on = lit(id);
    return (
      <g key={id} onClick={() => onPick(id)} style={{ cursor: "pointer" }}>
        <IsoBox x={p.x} y={p.y} w={p.w} d={p.d} h={p.h} unit={U} color={on ? p.color : "#ece2d5"} stroke={on ? "#2b2420" : "#9d8f82"} strokeWidth={on ? 1.6 : 1} />
        <WallText x={p.x + 0.15} y={p.y + p.d} z={-0.45} unit={U} size={11} anchor="start" weight={700} color={on ? "#2b2420" : "#8d7e70"}>{label}</WallText>
      </g>
    );
  };
  const pointObj = s.point;
  const objColor = pointObj === "garbage" ? "#d8cdbf" : pointObj === "new" ? "#fbf6ef" : "#e07a3f";
  const objLabel = pointObj === "new" ? "0,0" : "3,4";
  // anchor points for the p → object arrow
  const frameTopZ = 0.3 + s.frames.length * 0.55;
  const [ax, ay] = iso(1.8, 7.8, Math.max(0.6, frameTopZ - 0.25), U);
  const [bx, by] = iso(1.9, 2.4, 1.0, U);

  return (
    <svg viewBox="-250 -70 640 430" role="img" aria-label={`Runtime data areas of the JVM. ${s.title}`}>
      <IsoBox x={-0.8} y={-0.8} z={-0.3} w={17.6} d={threads > 1 ? 11.2 : 11.2} h={0.3} unit={U} color="#efe3d3" />
      <FloorText x={8} y={5.3} unit={U} size={10} color="#9d8f82" weight={700}>SHARED BY ALL THREADS ↑ · ↓ ONE PER THREAD</FloorText>
      {area("heap", "Heap")}
      {area("metaspace", "Metaspace")}
      {area("codecache", "Code cache")}
      {/* heap generations painted on the floor */}
      <IsoBox x={0.2} y={0.2} z={0.35} w={4.4} d={3.8} h={0.02} unit={U} color={lit("heap") ? "#fbe6d3" : "#f1e8dd"} strokeWidth={0.6} />
      <IsoBox x={4.8} y={0.2} z={0.35} w={0.8} d={3.8} h={0.02} unit={U} color={lit("heap") ? "#fbe6d3" : "#f1e8dd"} strokeWidth={0.6} />
      <IsoBox x={5.8} y={0.2} z={0.35} w={2.4} d={3.8} h={0.02} unit={U} color={lit("heap") ? "#fbe6d3" : "#f1e8dd"} strokeWidth={0.6} />
      <FloorText x={0.4} y={0.55} z={0.37} unit={U} size={9} anchor="start" color="#9d8f82">eden</FloorText>
      <FloorText x={4.85} y={0.55} z={0.37} unit={U} size={8} anchor="start" color="#9d8f82">S0/S1</FloorText>
      <FloorText x={6} y={0.55} z={0.37} unit={U} size={9} anchor="start" color="#9d8f82">old</FloorText>
      {/* pre-existing objects: System.out and friends */}
      <IsoBox x={6.2} y={1.2} z={0.37} w={0.8} d={0.8} h={0.7} unit={U} color="#fbf6ef" label="out" labelSize={9} />
      <IsoBox x={7.2} y={2.4} z={0.37} w={0.7} d={0.7} h={0.6} unit={U} color="#fbf6ef" />
      <IsoBox x={6.3} y={2.8} z={0.37} w={0.6} d={0.6} h={0.5} unit={U} color="#fbf6ef" />
      {pointObj && (
        <g key={pointObj === "new" ? "new" : "obj"} className={pointObj === "new" ? "anim-drop" : undefined}>
          <IsoBox x={1.5} y={2} z={0.37} w={1} d={1} h={0.8} unit={U} color={objColor} label={objLabel} labelSize={10} labelColor={pointObj === "garbage" ? "#8d7e70" : "#2b2420"} opacity={pointObj === "garbage" ? 0.7 : 1} />
        </g>
      )}
      {/* metaspace classes */}
      {["Object", "String", "System"].map((c, i) => (
        <IsoBox key={c} x={9.3 + (i % 3) * 1.1} y={0.4} z={0.35} w={0.8} d={0.8} h={0.5} unit={U} color="#fbf6ef" label={c.slice(0, 3)} labelSize={8} />
      ))}
      {s.pointClass && (
        <g className={s.title === "Point is loaded" ? "anim-drop" : undefined}>
          <IsoBox x={10.2} y={2} z={0.35} w={1.4} d={1.4} h={0.8} unit={U} color="#e07a3f" label="Point" labelSize={10} labelColor="#fff" />
        </g>
      )}
      {/* code cache: interpreter stubs, plus a compiled method on the "hot" step */}
      <IsoBox x={13.6} y={0.5} z={0.35} w={0.7} d={0.7} h={0.3} unit={U} color="#fbf6ef" />
      <IsoBox x={14.6} y={0.5} z={0.35} w={0.7} d={0.7} h={0.3} unit={U} color="#fbf6ef" />
      {s.title === "If it were hot…" && (
        <g className="anim-drop"><IsoBox x={13.8} y={2} z={0.35} w={1.6} d={1.2} h={0.5} unit={U} color="#c9a0dc" label="dist²" labelSize={9} /></g>
      )}

      {/* main thread */}
      {area("stack", "main · stack")}
      {area("pc", "PC")}
      {area("native", "native stack")}
      {s.frames.map((f, i) => (
        <g key={f.name + i} className={i === s.frames.length - 1 ? "anim-slab" : undefined}>
          <IsoBox x={0.6} y={6.6} z={0.3 + i * 0.55} w={2.4} d={2.4} h={0.45} unit={U}
            color={i === s.frames.length - 1 ? "#fbf6ef" : "#e4d6c4"} stroke={i === s.frames.length - 1 ? "#2b2420" : "#8d7e70"} />
          <WallText x={0.7} y={9} z={0.52 + i * 0.55} unit={U} size={9.5} anchor="start" weight={700}>{f.name}</WallText>
        </g>
      ))}
      {(() => {
        const [tx, ty] = iso(4.4, 7.8, 0.5, U);
        return <text x={tx} y={ty} textAnchor="middle" dominantBaseline="central" fontSize={s.pc.length > 3 ? 8 : 12} fontWeight={700} fontFamily="var(--mono)" fill="#2b2420">{s.pc}</text>;
      })()}
      {s.native && (
        <g className="anim-slab">
          <IsoBox x={5.8} y={6.6} z={0.3} w={2} d={2.4} h={0.45} unit={U} color="#fbf6ef" />
          <WallText x={5.9} y={9} z={0.52} unit={U} size={9} anchor="start" weight={700}>{s.native}</WallText>
        </g>
      )}
      {s.pRef && (
        <path d={`M ${ax} ${ay} C ${ax - 90} ${ay - 120}, ${bx - 60} ${by + 40}, ${bx} ${by}`} fill="none" stroke="#b95a26" strokeWidth={2.2} markerEnd="url(#arrow)" strokeDasharray="6 4" />
      )}
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#b95a26" />
        </marker>
      </defs>

      {/* optional second thread */}
      {threads > 1 && (
        <g className="anim-drop">
          <IsoBox x={9.2} y={6.4} w={2.8} d={2.8} h={0.3} unit={U} color="#c4ddd7" />
          <IsoBox x={12.6} y={7.2} w={1.2} d={1.2} h={0.5} unit={U} color="#8fc1b8" />
          <IsoBox x={14.2} y={6.4} w={2} d={2.8} h={0.3} unit={U} color="#d8cdbf" />
          <IsoBox x={9.4} y={6.6} z={0.3} w={2.4} d={2.4} h={0.45} unit={U} color="#e4d6c4" />
          <IsoBox x={9.4} y={6.6} z={0.85} w={2.4} d={2.4} h={0.45} unit={U} color="#fbf6ef" />
          <WallText x={9.3} y={9.2} z={-0.45} unit={U} size={11} anchor="start" weight={700}>worker · stack</WallText>
          <WallText x={9.5} y={9} z={1.07} unit={U} size={9.5} anchor="start" weight={700}>run</WallText>
        </g>
      )}
    </svg>
  );
}

export default function RuntimeAreas() {
  const st = useStepper(STEPS.length, undefined, 2800);
  const s = STEPS[st.step];
  const [picked, setPicked] = useState<AreaId | null>(null);
  const [threads, setThreads] = useState(1);
  const info = AREAS[picked ?? s.focus[0]];
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="machine-top">
        <span className="muted" style={{ fontSize: "0.9rem" }}>Running <code>java Point</code>. Click any area to read about it.</span>
        <div className="seg" role="group" aria-label="Threads">
          <button aria-pressed={threads === 1} onClick={() => setThreads(1)}>1 thread</button>
          <button aria-pressed={threads === 2} onClick={() => setThreads(2)}>2 threads</button>
        </div>
      </div>
      <div className="diagram-grid">
        <div className="diagram-scene"><Scene s={s} picked={picked} onPick={(a) => setPicked(a === picked ? null : a)} threads={threads} /></div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>Step {st.step + 1}</span>{s.console && <span>console: {s.console}</span>}</div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
            {s.frames.length > 0 && s.frames[s.frames.length - 1].detail && (
              <p className="mono" style={{ margin: "8px 0 0", fontSize: "0.8rem", color: "var(--teal)" }}>
                top frame {s.frames[s.frames.length - 1].name}: {s.frames[s.frames.length - 1].detail}
              </p>
            )}
          </div>
          {s.method && <Bytecode cls="Point" method={s.method.name} title={`Point.${s.method.name}`} highlight={s.method.pcs} />}
          <div className="panel">
            <div className="panel-title"><span>{info.name}</span><span className={`tag${info.scope === "shared" ? "" : " teal"}`}>{info.scope}</span></div>
            <p style={{ margin: "0 0 6px", fontSize: "0.92rem" }}>{info.holds}</p>
            <p className="muted" style={{ margin: "0 0 6px", fontSize: "0.85rem" }}>{info.extra}</p>
            <p style={{ margin: 0, fontSize: "0.82rem" }}><strong>Size:</strong> <code>{info.flag}</code><br /><strong>When full:</strong> <code>{info.error}</code></p>
          </div>
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}
