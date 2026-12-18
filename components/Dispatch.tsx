"use client";

import { useMemo, useState } from "react";
import Bytecode from "./Bytecode";
import { FloorText, IsoBox, iso, WallText } from "./iso";
import { StepControls, useStepper } from "./Stepper";

type Cls = "Animal" | "Dog" | "Cat";
type Focus = "site" | "stack" | "object" | "class" | "table" | "target" | "bsm";
type Op = "invokestatic" | "invokespecial" | "invokevirtual" | "invokeinterface" | "invokedynamic";

const SLOTS = ["equals", "hashCode", "toString", "name", "speak"];
const VTABLE: Record<Cls, string[]> = {
  Animal: ["Object.equals", "Object.hashCode", "Object.toString", "Animal.name", "abstract"],
  Dog: ["Object.equals", "Object.hashCode", "Object.toString", "Animal.name", "Dog.speak"],
  Cat: ["Object.equals", "Object.hashCode", "Object.toString", "Cat.name", "Cat.speak"],
};

interface Step {
  focus: Focus;
  title: string;
  text: string;
  method: "main" | "adopt";
  pcs: number[];
  cell?: { cls: Cls; slot: number };
  target?: string;
}

function stepsFor(op: Op, recv: "Cat" | "Dog"): Step[] {
  switch (op) {
    case "invokestatic":
      return [
        { focus: "site", method: "main", pcs: [0, 1], title: "invokestatic adopt", text: "A static method belongs to the class, not an object. There is no receiver to look at, so the target can only ever be one method." },
        { focus: "class", method: "main", pcs: [1], title: "Resolve once", text: "The first time this instruction runs, the JVM resolves the symbolic reference Method adopt:(Z)LAnimal; to the actual method, initialising the class if needed. Every later run jumps straight there." },
        { focus: "target", method: "main", pcs: [1], target: "Calls.adopt", title: "Push a frame", text: "The argument true is popped from main's operand stack into local slot 0 of a new frame for adopt. No lookup, no table: this is the cheapest kind of call." },
      ];
    case "invokespecial":
      return [
        { focus: "site", method: "adopt", pcs: [4, 7], title: "new, dup", text: "new allocates an uninitialised Cat. dup copies the reference: one copy is consumed by the constructor call, the other is the value returned from adopt." },
        { focus: "target", method: "adopt", pcs: [8], target: "Cat.<init>", title: "invokespecial Cat.<init>", text: "invokespecial is for calls whose target must not be overridden: constructors, private methods and super.method(). The JVM calls exactly the method named, ignoring the object's actual class." },
        { focus: "target", method: "adopt", pcs: [8], target: "Animal.<init>", title: "Constructors chain upward", text: "Cat's constructor starts with its own invokespecial of Animal.<init>, which calls Object.<init>. That is how every object gets constructed from the top of its hierarchy down." },
      ];
    case "invokevirtual":
      return [
        { focus: "site", method: "main", pcs: [5, 6], title: "invokevirtual Animal.speak", text: `The bytecode only says Animal.speak. javac doesn't know which animal adopt returned, so the decision is left until runtime.` },
        { focus: "table", method: "main", pcs: [6], cell: { cls: "Animal", slot: 4 }, title: "Link time: pick a slot", text: "When the call is first resolved, the JVM finds speak in Animal's vtable at slot 4. Every subclass keeps inherited methods at the same slot number, so 4 means speak for any Animal." },
        { focus: "stack", method: "main", pcs: [6], title: "Pop the receiver", text: `At runtime the receiver, a reference to the ${recv}, is popped off the operand stack. It becomes 'this' in the method about to run.` },
        { focus: "object", method: "main", pcs: [6], title: "Read the object's header", text: `Every object's header holds a pointer to its class. The JVM follows it from the object to ${recv}'s class structure in metaspace.` },
        { focus: "table", method: "main", pcs: [6], cell: { cls: recv, slot: 4 }, title: `${recv}.vtable[4]`, text: `Slot 4 of ${recv}'s vtable holds ${recv}.speak, because ${recv} overrides it. One indexed load: no searching, no string comparison.` },
        { focus: "target", method: "main", pcs: [6], target: `${recv}.speak`, title: `Call ${recv}.speak`, text: `A new frame is pushed for ${recv}.speak and it returns "${recv === "Cat" ? "Meow" : "Woof"}". Change the receiver above and run this again: the bytecode is identical, the method is not.` },
      ];
    case "invokeinterface":
      return [
        { focus: "site", method: "main", pcs: [12, 13], title: "invokeinterface Named.name", text: "This time the variable's type is the interface Named. A class can implement any number of interfaces, so Named.name can't have one fixed vtable slot across every class." },
        { focus: "stack", method: "main", pcs: [13], title: "Pop the receiver", text: `The receiver is the same ${recv} object as before.` },
        { focus: "object", method: "main", pcs: [13], title: "Follow the class pointer", text: `From the header to ${recv}'s class.` },
        { focus: "table", method: "main", pcs: [13], cell: { cls: recv, slot: 3 }, title: "Search the itable", text: `${recv} has an interface table: a short list of the interfaces it implements, each with its own method list. The JVM scans it for Named, then takes the entry for name, which is ${recv === "Cat" ? "Cat.name" : "Animal.name, inherited"}.` },
        { focus: "target", method: "main", pcs: [13], target: recv === "Cat" ? "Cat.name" : "Animal.name", title: "Call it", text: "The scan makes interface calls a little slower than virtual ones in the interpreter. In practice the JIT caches the answer per call site (an inline cache), so both end up equally fast." },
      ];
    case "invokedynamic":
      return [
        { focus: "site", method: "main", pcs: [23, 25, 26], title: "invokedynamic for +", text: "who + \" says \" + s compiles to a single invokedynamic. There is no StringBuilder in the bytecode at all, and no method name to call either." },
        { focus: "bsm", method: "main", pcs: [26], target: "StringConcatFactory", title: "First run: ask the bootstrap method", text: "The first time it runs, the JVM calls a bootstrap method named in the class file, StringConcatFactory.makeConcatWithConstants. It returns a CallSite tailored to exactly two String arguments with \" says \" in between." },
        { focus: "target", method: "main", pcs: [26, 31], target: "CallSite", title: "Linked for good", text: "From then on, this instruction calls the CallSite's target directly. invokedynamic lets library code decide how a call works. Lambdas, string concatenation and records' toString all use it." },
      ];
  }
}

const OPS: { op: Op; label: string }[] = [
  { op: "invokestatic", label: "static" },
  { op: "invokespecial", label: "special" },
  { op: "invokevirtual", label: "virtual" },
  { op: "invokeinterface", label: "interface" },
  { op: "invokedynamic", label: "dynamic" },
];

const U = 30;
const CLASS_POS: Record<Cls, { x: number; y: number }> = { Animal: { x: 6.2, y: 0.2 }, Dog: { x: 4.4, y: 4.2 }, Cat: { x: 8.2, y: 4.2 } };

function Scene({ s, recv, op }: { s: Step; recv: "Cat" | "Dog"; op: Op }) {
  const recvClass = CLASS_POS[recv];
  const showObject = op === "invokevirtual" || op === "invokeinterface";
  const lit = (f: Focus) => s.focus === f;
  const [ox, oy] = iso(1.4, 4.6, 1.1, U);
  const [cx, cy] = iso(recvClass.x + 0.9, recvClass.y + 0.9, 1.2, U);
  return (
    <svg viewBox="-235 -75 545 365" role="img" aria-label={`Method dispatch. ${s.title}`}>
      <IsoBox x={-0.6} y={-0.6} z={-0.25} w={11.4} d={8.4} h={0.25} unit={U} color="#efe3d3" />
      <FloorText x={4.4} y={6.7} unit={U} size={10} color="#9d8f82" weight={700} anchor="start">METASPACE</FloorText>
      <FloorText x={0.6} y={6.6} unit={U} size={10} color="#9d8f82" weight={700} anchor="start">HEAP</FloorText>
      {/* inheritance lines */}
      {(["Dog", "Cat"] as Cls[]).map((c) => {
        const [x1, y1] = iso(CLASS_POS[c].x + 0.9, CLASS_POS[c].y + 0.9, 1.0, U);
        const [x2, y2] = iso(CLASS_POS.Animal.x + 0.9, CLASS_POS.Animal.y + 0.9, 0.5, U);
        return <line key={c} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#b9ab9b" strokeWidth={2} strokeDasharray="4 4" />;
      })}
      {(Object.keys(CLASS_POS) as Cls[]).map((c) => {
        const p = CLASS_POS[c];
        const on = (lit("class") || lit("table") || lit("target")) && (s.cell?.cls === c || (lit("target") && s.target?.startsWith(c)) || (lit("class") && c === "Animal" && op !== "invokestatic"));
        return (
          <g key={c}>
            <IsoBox x={p.x} y={p.y} w={1.8} d={1.8} h={c === "Animal" ? 1.4 : 1.0} unit={U} color={on ? "#e3b04b" : "#f1e2c4"} stroke={on ? "#2b2420" : "#8d7e70"} strokeWidth={on ? 1.8 : 1} />
            <WallText x={p.x + 0.1} y={p.y + 1.8} z={(c === "Animal" ? 1.4 : 1.0) / 2} unit={U} size={12} anchor="start" weight={700}>{c}</WallText>
          </g>
        );
      })}
      {op === "invokestatic" && (() => {
        const on = lit("class") || lit("target");
        return (
          <g>
            <IsoBox x={0.2} y={0.2} w={1.6} d={1.6} h={1} unit={U} color={on ? "#e3b04b" : "#f1e2c4"} strokeWidth={on ? 1.8 : 1} />
            <WallText x={0.3} y={1.8} z={0.5} unit={U} size={12} anchor="start" weight={700}>Calls</WallText>
          </g>
        );
      })()}
      {op === "invokedynamic" && (
        <g>
          <IsoBox x={0.2} y={0.2} w={2.2} d={1.6} h={1} unit={U} color={lit("bsm") ? "#c9a0dc" : "#e8dcef"} strokeWidth={lit("bsm") ? 1.8 : 1} />
          <WallText x={0.3} y={1.8} z={0.5} unit={U} size={10} anchor="start" weight={700}>bootstrap</WallText>
          {lit("target") && <g className="anim-drop"><IsoBox x={0.6} y={0.5} z={1} w={1} d={1} h={0.6} unit={U} color="#e07a3f" label="site" labelSize={10} labelColor="#fff" /></g>}
        </g>
      )}
      {/* the receiver object on the heap */}
      {(showObject || op === "invokespecial") && (
        <g>
          <IsoBox x={0.6} y={4.2} w={1.6} d={1.6} h={1.1} unit={U} color={lit("object") || lit("stack") ? "#e07a3f" : "#f2b47e"} strokeWidth={lit("object") ? 1.8 : 1.2} label={op === "invokespecial" ? "Cat" : recv} labelSize={12} />
          <WallText x={0.7} y={5.8} z={0.75} unit={U} size={8.5} anchor="start" color="#4a3f37">mark | klass</WallText>
        </g>
      )}
      {showObject && (lit("object") || lit("table") || lit("target")) && (
        <path className="anim-token" d={`M ${ox + 20} ${oy - 6} Q ${(ox + cx) / 2} ${Math.min(oy, cy) - 70} ${cx - 10} ${cy - 8}`} fill="none" stroke="#b95a26" strokeWidth={2.4} markerEnd="url(#darrow)" />
      )}
      {lit("stack") && (
        <g className="anim-token">
          <rect x={ox - 70} y={oy - 70} width={140} height={24} rx={12} fill="#2b2420" />
          <text x={ox} y={oy - 58} textAnchor="middle" dominantBaseline="central" fontSize={11} fill="#fbf6ef" fontWeight={600}>popped: this = {recv}</text>
        </g>
      )}
      {s.target && lit("target") && (() => {
        const [tx, ty] = iso(9.2, 8, 0, U);
        return (
          <g className="anim-token" transform={`translate(${tx} ${ty})`}>
            <rect x={-74} y={-14} width={148} height={28} rx={14} fill="#4f8a83" />
            <text textAnchor="middle" dominantBaseline="central" fontSize={12} fill="#fff" fontWeight={700} fontFamily="var(--mono)">→ {s.target}()</text>
          </g>
        );
      })()}
      <defs>
        <marker id="darrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#b95a26" />
        </marker>
      </defs>
    </svg>
  );
}

export default function Dispatch() {
  const [op, setOp] = useState<Op>("invokevirtual");
  const [recv, setRecv] = useState<"Cat" | "Dog">("Cat");
  const steps = useMemo(() => stepsFor(op, recv), [op, recv]);
  const st = useStepper(steps.length, `${op}-${recv}`, 2600);
  const s = steps[st.step];
  const showTables = op === "invokevirtual" || op === "invokeinterface";
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="machine-top">
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {OPS.map((o) => (
            <button key={o.op} className="chip" aria-pressed={o.op === op} onClick={() => setOp(o.op)}>
              <code>invoke{o.label}</code>
            </button>
          ))}
        </div>
        {showTables && (
          <div className="seg" role="group" aria-label="Receiver">
            <button aria-pressed={recv === "Cat"} onClick={() => setRecv("Cat")}>adopt(true) → Cat</button>
            <button aria-pressed={recv === "Dog"} onClick={() => setRecv("Dog")}>adopt(false) → Dog</button>
          </div>
        )}
      </div>
      <div className="diagram-grid">
        <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <div className="diagram-scene"><Scene s={s} recv={recv} op={op} /></div>
          {showTables && (
            <div className="panel" style={{ overflowX: "auto" }}>
              <div className="panel-title"><span>vtables (simplified)</span><span>slot → method</span></div>
              <table className="vtable">
                <thead>
                  <tr><th>slot</th>{(["Animal", "Dog", "Cat"] as Cls[]).map((c) => <th key={c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {SLOTS.map((name, i) => (
                    <tr key={name}>
                      <td className="muted">{i} · {name}</td>
                      {(["Animal", "Dog", "Cat"] as Cls[]).map((c) => {
                        const hit = s.cell && s.cell.cls === c && s.cell.slot === i;
                        const own = VTABLE[c][i].startsWith(c);
                        return <td key={c} className={`${hit ? "hit" : ""}${own ? " own" : ""}`}>{VTABLE[c][i]}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span><code>{op}</code></span><span>{st.step + 1} / {steps.length}</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
          </div>
          <Bytecode cls="Calls" method={s.method} title={`Calls.${s.method}`} highlight={s.pcs} />
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}
