"use client";

import { useState } from "react";
import Bytecode from "./Bytecode";
import { FloorText, IsoBox, iso, WallText } from "./iso";
import { StepControls, useStepper } from "./Stepper";

// ------------------------------------------------------------------
// Part 1: parent delegation
// ------------------------------------------------------------------

type LoaderId = "boot" | "platform" | "app" | "a" | "b";
type Move = "ask" | "up" | "search" | "miss" | "found" | "cached" | "fail" | "define";

interface DStep {
  at: LoaderId;
  move: Move;
  title: string;
  text: string;
  /** Classes each loader has defined after this step. */
  loaded?: Partial<Record<LoaderId, string[]>>;
}

interface Scenario {
  id: string;
  label: string;
  cls: string;
  custom?: boolean;
  steps: DStep[];
}

const LOADERS: Record<LoaderId, { name: string; source: string; x: number; y: number; h: number; color: string }> = {
  boot: { name: "Bootstrap", source: "java.base …", x: 0, y: 0, h: 2.6, color: "#e3b04b" },
  platform: { name: "Platform", source: "java.sql …", x: 0, y: 3.2, h: 1.9, color: "#8fc1b8" },
  app: { name: "Application", source: "./Point.class", x: 0, y: 6.4, h: 1.2, color: "#f2b47e" },
  a: { name: "Loader A", source: "plugin.jar", x: 4.4, y: 3.2, h: 0.9, color: "#c9a0dc" },
  b: { name: "Loader B", source: "plugin.jar", x: 4.4, y: 6.4, h: 0.9, color: "#9cb6d9" },
};

const BASE_LOADED: Partial<Record<LoaderId, string[]>> = { boot: ["Object", "String", "System"], platform: [], app: [] };

const SCENARIOS: Scenario[] = [
  {
    id: "point", label: "Your class", cls: "Point",
    steps: [
      { at: "app", move: "ask", title: "Someone needs Point", text: "main() refers to Point for the first time. The JVM asks the class loader that loaded the calling code, which is the application loader." },
      { at: "app", move: "up", title: "Ask the parent first", text: "Before looking itself, a loader asks its parent. This is parent delegation: the most trusted loader always gets the first chance." },
      { at: "platform", move: "up", title: "Platform asks up again", text: "The platform loader also defers to its parent, the bootstrap loader built into the JVM itself." },
      { at: "boot", move: "miss", title: "Bootstrap: not mine", text: "The bootstrap loader only knows the core modules such as java.base. There is no Point there, so it hands the request back down." },
      { at: "platform", move: "miss", title: "Platform: not mine either", text: "None of the platform modules contain Point. Back down to the application loader." },
      { at: "app", move: "search", title: "Application loader searches", text: "Now the application loader looks for Point.class on the class path and finds it in the current directory." },
      { at: "app", move: "define", title: "Defined", text: "It reads the bytes and calls defineClass. Point now exists in the JVM, and the application loader is recorded as its defining loader.", loaded: { app: ["Point"] } },
    ],
  },
  {
    id: "string", label: "A core class", cls: "String",
    steps: [
      { at: "app", move: "ask", title: "Someone needs String", text: "Your code asks for java.lang.String. The request starts at the application loader, as always." },
      { at: "app", move: "up", title: "Delegate up", text: "The application loader asks its parent first." },
      { at: "platform", move: "up", title: "Delegate up again", text: "The platform loader asks the bootstrap loader." },
      { at: "boot", move: "cached", title: "Already loaded", text: "The bootstrap loader loaded String while the JVM was starting up, long before main ran. It returns the same Class object everybody else uses." },
      { at: "app", move: "found", title: "Everyone shares one String", text: "This is why you cannot replace java.lang.String by putting your own String.class on the class path: the bootstrap loader always answers first." },
    ],
  },
  {
    id: "sql", label: "A platform class", cls: "Connection",
    steps: [
      { at: "app", move: "ask", title: "Someone needs java.sql.Connection", text: "JDBC code refers to Connection. The application loader gets the request." },
      { at: "app", move: "up", title: "Delegate up", text: "Ask the parent first." },
      { at: "platform", move: "up", title: "Delegate up again", text: "The platform loader asks the bootstrap loader." },
      { at: "boot", move: "miss", title: "Not in the core modules", text: "java.sql is not one of the bootstrap modules, so the bootstrap loader declines." },
      { at: "platform", move: "search", title: "Platform finds it", text: "The java.sql module belongs to the platform loader. It finds Connection there and defines it.", loaded: { platform: ["Connection"] } },
      { at: "app", move: "found", title: "Returned to the caller", text: "Since Java 9 the loaders also know which module owns each package, so they can skip straight to the right loader. The rule stays the same: parents win." },
    ],
  },
  {
    id: "missing", label: "A missing class", cls: "Missing",
    steps: [
      { at: "app", move: "ask", title: "Someone needs com.example.Missing", text: "The code was compiled against a library that is not on the class path at runtime." },
      { at: "app", move: "up", title: "Delegate up", text: "Ask the parent first." },
      { at: "platform", move: "up", title: "Delegate up again", text: "Ask the bootstrap loader." },
      { at: "boot", move: "miss", title: "Bootstrap: no", text: "Not in the core modules." },
      { at: "platform", move: "miss", title: "Platform: no", text: "Not in the platform modules." },
      { at: "app", move: "fail", title: "Nobody has it", text: "The class path has no such file. Class.forName throws ClassNotFoundException. If the reference came from compiled code, the JVM reports NoClassDefFoundError instead: it existed at compile time and is missing now." },
    ],
  },
  {
    id: "twins", label: "Two loaders, one name", cls: "Plugin", custom: true,
    steps: [
      { at: "a", move: "ask", title: "Two plugin loaders", text: "Servers and IDEs create their own loaders so plugins can be loaded and unloaded separately. Loader A is asked for Plugin." },
      { at: "a", move: "define", title: "Loader A defines Plugin", text: "Its parents do not have Plugin, so A reads it from plugin.jar and defines it.", loaded: { a: ["Plugin"] } },
      { at: "b", move: "ask", title: "Loader B is asked too", text: "A second plugin loader, pointed at the same plugin.jar, is asked for Plugin.", loaded: { a: ["Plugin"] } },
      { at: "b", move: "define", title: "Loader B defines its own", text: "B does not ask A, because A is not its parent. It reads the very same bytes and defines a second Plugin class.", loaded: { a: ["Plugin"], b: ["Plugin"] } },
      { at: "b", move: "fail", title: "Plugin cannot be cast to Plugin", text: "A class is identified by its name and its defining loader. An object made by A's Plugin cast to B's Plugin throws ClassCastException, even though the names and bytes are identical.", loaded: { a: ["Plugin"], b: ["Plugin"] } },
    ],
  },
];

const PARENT: Record<LoaderId, LoaderId | null> = { boot: null, platform: "boot", app: "platform", a: "app", b: "app" };

function DelegationScene({ scenario, step }: { scenario: Scenario; step: number }) {
  const U = 30;
  const s = scenario.steps[step];
  const ids: LoaderId[] = scenario.custom ? ["boot", "platform", "app", "a", "b"] : ["boot", "platform", "app"];
  const loaded: Partial<Record<LoaderId, string[]>> = { ...BASE_LOADED };
  for (const [k, v] of Object.entries(s.loaded ?? {})) loaded[k as LoaderId] = [...(BASE_LOADED[k as LoaderId] ?? []), ...v];
  const tokenColor = s.move === "fail" ? "#c8473a" : s.move === "define" || s.move === "found" || s.move === "cached" ? "#4f8a83" : "#fbf6ef";
  const L = LOADERS[s.at];

  return (
    <svg viewBox={scenario.custom ? "-275 -150 545 420" : "-275 -150 480 345"} role="img" aria-label={`Class loader hierarchy. ${s.title}`}>
      <IsoBox x={-1} y={-1} z={-0.25} w={scenario.custom ? 8.2 : 5} d={10} h={0.25} unit={U} color="#efe3d3" />
      {/* parent links */}
      {ids.map((id) => {
        const p = PARENT[id];
        if (!p) return null;
        const a = LOADERS[id];
        const b = LOADERS[p];
        const [x1, y1] = iso(a.x + 1, a.y + 0.5, 0.05, U);
        const [x2, y2] = iso(b.x + 1, b.y + 1.5, 0.05, U);
        return <line key={id} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#b9ab9b" strokeWidth={2} strokeDasharray="5 4" />;
      })}
      {ids.map((id) => {
        const l = LOADERS[id];
        const on = id === s.at;
        const shelf = loaded[id] ?? [];
        return (
          <g key={id}>
            <IsoBox x={l.x} y={l.y} w={2} d={2} h={l.h} unit={U} color={on ? l.color : "#e4d6c4"} stroke={on ? "#2b2420" : "#8d7e70"} strokeWidth={on ? 1.8 : 1.1} />
            {shelf.map((c, i) => (
              <IsoBox key={c + i} x={l.x + 0.15 + (i % 3) * 0.6} y={l.y + 0.2 + Math.floor(i / 3) * 0.7} z={l.h} w={0.5} d={0.5} h={0.4} unit={U}
                color={c === scenario.cls ? "#4f8a83" : "#fbf6ef"} />
            ))}
            <WallText x={l.x + 0.1} y={l.y + 2} z={l.h * 0.55} unit={U} size={12} anchor="start" weight={700} color={on ? "#2b2420" : "#6d5e52"}>{l.name}</WallText>
            <FloorText x={l.x + 2.25} y={l.y + 1} unit={U} size={9.5} anchor="start" color="#7a6a5d">{l.source}</FloorText>
          </g>
        );
      })}
      {/* the request token: a labelled cube hovering over the active loader */}
      <g key={`${scenario.id}-${step}`} className="anim-token">
        {(() => {
          const z = L.h + 1.1;
          const [tx, ty] = iso(L.x + 1, L.y + 1, z + 0.9, U);
          const arrow = s.move === "up" ? "↑ asks parent" : s.move === "miss" ? "↓ not here" : s.move === "search" ? "searching…" : s.move === "cached" ? "✓ cached" : s.move === "define" ? "✓ defineClass" : s.move === "found" ? "✓ returned" : s.move === "fail" ? "✗ error" : "requested";
          return (
            <>
              <IsoBox x={L.x + 0.6} y={L.y + 0.6} z={z} w={0.8} d={0.8} h={0.8} unit={U} color={tokenColor} />
              <g transform={`translate(${tx} ${ty - 16})`}>
                <rect x={-78} y={-11} width={156} height={22} rx={11} fill="#2b2420" />
                <text textAnchor="middle" dominantBaseline="central" fill="#fbf6ef" fontSize={11} fontWeight={600} fontFamily="var(--sans)">{scenario.cls}: {arrow}</text>
              </g>
            </>
          );
        })()}
      </g>
    </svg>
  );
}

export function Delegation() {
  const [sid, setSid] = useState(SCENARIOS[0].id);
  const scenario = SCENARIOS.find((x) => x.id === sid)!;
  const st = useStepper(scenario.steps.length, sid, 2200);
  const s = scenario.steps[st.step];
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="machine-top">
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {SCENARIOS.map((x) => (
            <button key={x.id} className="chip" aria-pressed={x.id === sid} onClick={() => setSid(x.id)}>{x.label}</button>
          ))}
        </div>
        <span className="muted" style={{ fontSize: "0.85rem" }}>Loading <code>{scenario.cls}</code></span>
      </div>
      <div className="diagram-grid">
        <div className="diagram-scene"><DelegationScene scenario={scenario} step={st.step} /></div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>Step {st.step + 1}</span><span>{LOADERS[s.at].name}</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
          </div>
          <div className="panel">
            <div className="panel-title"><span>The rule</span></div>
            <pre className="code" style={{ fontSize: "0.76rem", whiteSpace: "pre-wrap" }}>{`Class loadClass(name) {
  c = findLoadedClass(name)  // cached?
  if (c == null)
    c = parent.loadClass(name)
  if (c == null)
    c = findClass(name)      // my turn
  return c
}`}</pre>
          </div>
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}

// ------------------------------------------------------------------
// Part 2: load → link → initialise, with Config's static fields
// ------------------------------------------------------------------

interface LStep {
  phase: "Loading" | "Verification" | "Preparation" | "Resolution" | "Initialisation";
  title: string;
  text: string;
  fields: { LIMIT: string; max: string; name: string };
  pcs?: number[];
  console?: string[];
}

const LSTEPS: LStep[] = [
  { phase: "Loading", title: "Read the bytes", text: "The loader finds Config.class and turns its bytes into an internal class structure in metaspace. No fields exist yet.", fields: { LIMIT: "—", max: "—", name: "—" } },
  { phase: "Verification", title: "Check it is safe", text: "The verifier proves the bytecode can't break the JVM: no stack overflows inside a method, no int used as a reference, no jumps into the middle of an instruction. A failure here is a VerifyError.", fields: { LIMIT: "—", max: "—", name: "—" } },
  { phase: "Preparation", title: "Make room, fill with zeros", text: "Static fields get memory and their default values: 0 for numbers, null for references. LIMIT is special. It is a compile-time constant with a ConstantValue attribute, so it gets 5 right away.", fields: { LIMIT: "5", max: "0", name: "null" } },
  { phase: "Resolution", title: "Symbols become pointers", text: "Symbolic references from the constant pool, like Field max:I or String \"jvm\", are swapped for direct pointers. HotSpot does this lazily, the first time each instruction runs.", fields: { LIMIT: "5", max: "0", name: "null" } },
  { phase: "Initialisation", title: "<clinit>: max = 10", text: "Now the JVM runs the class initialiser, a method javac assembled from every static field initialiser and static block, in source order.", fields: { LIMIT: "5", max: "10", name: "null" }, pcs: [0, 2] },
  { phase: "Initialisation", title: "<clinit>: name = \"jvm\"", text: "ldc pushes a reference to the interned string \"jvm\", and putstatic stores it.", fields: { LIMIT: "5", max: "10", name: "\"jvm\"" }, pcs: [5, 7] },
  { phase: "Initialisation", title: "<clinit>: the static block", text: "The static block runs last because it comes last in the source. Initialisation happens once, on first active use, and the JVM holds a lock so two threads can't run it at the same time.", fields: { LIMIT: "5", max: "10", name: "\"jvm\"" }, pcs: [10, 13, 15, 18], console: ["Config initialised"] },
];

const PHASES: LStep["phase"][] = ["Loading", "Verification", "Preparation", "Resolution", "Initialisation"];

export function Lifecycle() {
  const st = useStepper(LSTEPS.length, undefined, 2400);
  const s = LSTEPS[st.step];
  const phaseIdx = PHASES.indexOf(s.phase);
  const U = 34;
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="lifecycle-phases">
        {PHASES.map((p, i) => (
          <div key={p} className={`phase${i === phaseIdx ? " on" : i < phaseIdx ? " done" : ""}`}>
            <span className="muted mono">{i === 0 ? "load" : i < 4 ? "link" : "init"}</span>
            {p}
          </div>
        ))}
      </div>
      <div className="diagram-grid">
        <div className="diagram-scene" style={{ flexDirection: "column", padding: 12 }}>
          <svg viewBox="-115 -50 330 230" role="img" aria-label="The static fields of Config and their values">
            <IsoBox x={0} y={0} z={-0.3} w={6.4} d={3} h={0.3} unit={U} color="#efe3d3" />
            {(["LIMIT", "max", "name"] as const).map((f, i) => {
              const v = s.fields[f];
              const exists = v !== "—";
              const set = exists && v !== "0" && v !== "null";
              return (
                <g key={f}>
                  <IsoBox x={0.4 + i * 2} y={0.6} w={1.6} d={1.6} h={exists ? 0.9 : 0.05} unit={U}
                    color={!exists ? "#e4d6c4" : set ? "#f2b47e" : "#fbf6ef"} label={exists ? v : ""} labelSize={v.length > 5 ? 12 : 16} />
                  <FloorText x={1.2 + i * 2} y={2.65} unit={U} size={12} weight={700}>{f}</FloorText>
                </g>
              );
            })}
          </svg>
          <div className="console" style={{ width: "100%", minHeight: 44 }}>
            <span className="prompt">$ java Config</span>
            {(s.console ?? []).map((l) => <div key={l}>{l}</div>)}
          </div>
        </div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>{s.phase}</span><span>{st.step + 1} / {LSTEPS.length}</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
          </div>
          <Bytecode cls="Config" method="<clinit>" title="static {} — <clinit>" highlight={s.pcs ?? []} />
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}
