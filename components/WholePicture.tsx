"use client";

import Link from "next/link";
import { IsoBox, iso } from "./iso";
import { StepControls, useStepper } from "./Stepper";

type Part = "launcher" | "loaders" | "meta" | "threads" | "interp" | "jit" | "stack" | "heap";

const PARTS: { id: Part; label: string; sub: string; x: number; y: number; w: number; color: string }[] = [
  { id: "launcher", label: "launcher", sub: "java, libjli", x: 0, y: 0, w: 3, color: "#d9c7b0" },
  { id: "loaders", label: "class loaders", sub: "boot · platform · app", x: 4, y: 0, w: 3, color: "#f7d3b3" },
  { id: "meta", label: "metaspace", sub: "classes + CDS archive", x: 8, y: 0, w: 3, color: "#e9b8a8" },
  { id: "threads", label: "VM threads", sub: "GC · VM · compiler", x: 0, y: 3.4, w: 3, color: "#c9d6b0" },
  { id: "interp", label: "interpreter", sub: "template interpreter", x: 4, y: 3.4, w: 3, color: "#e3b04b" },
  { id: "jit", label: "JIT", sub: "C1 · C2 · code cache", x: 8, y: 3.4, w: 3, color: "#4f8a83" },
  { id: "stack", label: "main stack", sub: "frames", x: 0, y: 6.8, w: 3, color: "#c4ddd7" },
  { id: "heap", label: "heap (G1)", sub: "regions, TLABs", x: 4, y: 6.8, w: 7, color: "#efc68a" },
];

interface WStep {
  t: string;
  title: string;
  text: string;
  on: Part[];
  log: string[];
  ch: number[];
}

const CH: Record<number, { slug: string; title: string }> = {
  1: { slug: "class-files", title: "Class files" },
  2: { slug: "class-loading", title: "Class loading" },
  3: { slug: "runtime-data-areas", title: "Runtime areas" },
  4: { slug: "stack-machine", title: "Stack machine" },
  5: { slug: "method-calls", title: "Method calls" },
  6: { slug: "objects", title: "Objects" },
  7: { slug: "allocation", title: "Allocation" },
  8: { slug: "gc-basics", title: "GC basics" },
  9: { slug: "generational-gc", title: "Generational GC" },
  10: { slug: "modern-collectors", title: "G1 & ZGC" },
  11: { slug: "jit", title: "The JIT" },
  12: { slug: "threads", title: "Threads" },
};

/** Timestamps and log lines are from one run of `java Hello` on JDK 21 with -Xlog:startuptime, gc+init, os+thread and class+load. */
const STEPS: WStep[] = [
  {
    t: "0 ms", title: "$ java Hello",
    text: "The shell starts the java launcher, a small native program. It parses the options, finds the JVM library (libjvm.so), and starts a fresh native thread that will become main. On it, it calls JNI_CreateJavaVM. Everything after this is inside the JVM.",
    on: ["launcher"], log: [], ch: [],
  },
  {
    t: "3–5 ms", title: "Reserve the heap",
    text: "The JVM picks a collector (G1, since this machine counts as a server), sizes the heap from the machine's memory, and reserves it as one block of address space. Physical memory is only committed as it is used.",
    on: ["heap"],
    log: ["[0.005s][info][gc,init] CPUs: 4 total, 4 available", "[0.005s][info][gc,init] Compressed Oops: Enabled (Zero based)", "[0.005s][info][gc,init] Heap Region Size: 2M", "[0.005s][info][gc,init] Heap Initial Capacity: 214M"],
    ch: [3, 6, 10],
  },
  {
    t: "4 ms", title: "Start the GC threads",
    text: "G1's worker threads start before a single Java class is loaded: the parallel GC worker, the concurrent marker, the refinement thread that processes remembered sets, and a service thread.",
    on: ["threads"],
    log: ['[0.003s][info][os,thread] Thread "GC Thread#0" started (…)', '[0.004s][info][os,thread] Thread "G1 Main Marker" started (…)', '[0.004s][info][os,thread] Thread "G1 Conc#0" started (…)', '[0.004s][info][os,thread] Thread "G1 Refine#0" started (…)', '[0.005s][info][os,thread] Thread "G1 Service" started (…)'],
    ch: [10],
  },
  {
    t: "13 ms", title: "Genesis, and the CDS archive",
    text: "Genesis builds the VM's core structures: the symbol table, metaspace, the basic types. Then, instead of parsing java.lang.Object and friends from scratch, the JVM maps the class data sharing (CDS) archive: classes parsed and laid out ahead of time. Of the 455 classes this run loads, 452 come from it.",
    on: ["meta"],
    log: ["[0.013s][info][startuptime] Genesis, 0.0096134 secs", "[0.012s][info][class,load] java.lang.Object source: shared objects file", "[0.012s][info][class,load] java.io.Serializable source: shared objects file"],
    ch: [2, 3],
  },
  {
    t: "15 ms", title: "Generate the interpreter",
    text: "The interpreter from chapter 4 isn't a C loop over bytecodes. At every startup, HotSpot assembles a machine-code template for each bytecode, plus the stubs that connect them. It takes about a millisecond.",
    on: ["interp"],
    log: ["[0.015s][info][startuptime] Interpreter generation, 0.0009881 secs", "[0.016s][info][startuptime] StubRoutines generation final stubs, 0.0006753 secs"],
    ch: [4],
  },
  {
    t: "17 ms", title: "Start the VM thread",
    text: "The VM thread runs operations that need every Java thread stopped at a safepoint: GC pauses, deoptimisation, thread dumps. The compiler threads, the Reference Handler, Finalizer and Signal Dispatcher start around now too.",
    on: ["threads", "jit"],
    log: ["[0.017s][info][startuptime] Start VMThread, 0.0001661 secs", '[0.015s][info][os,thread] Thread "VM Thread" started (…)'],
    ch: [11, 12],
  },
  {
    t: "20 ms", title: "Initialise java.lang",
    text: "Now Java code runs for the first time: static initialisers of String, System, Thread and the rest. System.initPhase1 creates System.out, the PrintStream that Hello is about to use. All of this is interpreted.",
    on: ["loaders", "interp"],
    log: ["[0.020s][info][startuptime] Initialize java.lang classes, 0.0038791 secs", "[0.021s][info][startuptime] Initialize java.lang.invoke classes, 0.0003621 secs"],
    ch: [2],
  },
  {
    t: "23 ms", title: "Boot the module system",
    text: "The module graph is resolved (also mostly from the CDS archive), the platform and application class loaders are created, and the JVM is ready: JNI_CreateJavaVM returns after 22.8 ms.",
    on: ["loaders"],
    log: ["[0.023s][info][startuptime] Initialize module system, 0.0018171 secs", "[0.024s][info][startuptime] Create VM, 0.0227955 secs"],
    ch: [2],
  },
  {
    t: "23 ms", title: "Load Hello",
    text: "The launcher asks the application class loader for Hello. It delegates to its parents first, which don't have it, then reads the 401-byte Hello.class from disk. The class is parsed into metaspace, verified, linked and initialised. Hello is one of only 3 classes that weren't in the CDS archive.",
    on: ["loaders", "meta"],
    log: ["[0.022s][info][class,load] jdk.internal.loader.URLClassPath$FileLoader source: jrt:/java.base", "[0.023s][info][class,load] Hello source: file:/tmp/m4ev/"],
    ch: [1, 2],
  },
  {
    t: "24 ms", title: "Run main, in the interpreter",
    text: "The launcher calls Hello.main on the main thread. A frame is pushed and the interpreter runs four bytecodes. invokevirtual dispatches through PrintStream's vtable, and println eventually writes the bytes with a native call.",
    on: ["stack", "interp"],
    log: ["0: getstatic     #7   // Field java/lang/System.out", "3: ldc           #13  // String Hello", "5: invokevirtual #15  // Method java/io/PrintStream.println", "8: return"],
    ch: [4, 5],
  },
  {
    t: "23–26 ms", title: "The JIT is already working",
    text: "Even a program this short has hot methods. Startup code calls String.hashCode and Object.<init> thousands of times, so C1 compiles them at tier 3 on its background thread. main itself runs once and is never compiled.",
    on: ["jit"],
    log: ["23    1       3       java.lang.Object::<init> (1 bytes)", "25    5       3       java.lang.String::hashCode (60 bytes)", "26    6       3       java.lang.String::length (11 bytes)"],
    ch: [11],
  },
  {
    t: "—", title: "Allocation, and no GC at all",
    text: "Strings, byte arrays and buffers are bump-allocated in the main thread's TLAB inside an eden region. Everything this run allocated fits in a single 2 MB eden region, and the heap reports 2.3 MB used at exit out of 216 MB committed. The collector never runs: -Xlog:gc prints only \"Using G1\".",
    on: ["heap", "stack"],
    log: ["[0.003s][info][gc] Using G1", "[0.056s][info][gc,heap,exit]  garbage-first heap   total 221184K, used 2303K", "[0.056s][info][gc,heap,exit]   region size 2048K, 1 young (2048K), 0 survivors (0K)"],
    ch: [6, 7, 8, 9],
  },
  {
    t: "24 ms → exit", title: "Shut down",
    text: "main returns. The launcher calls DestroyJavaVM, which waits until every non-daemon thread has finished, runs shutdown hooks (that's why java.lang.Shutdown is the last class loaded), and exits. Total wall time: about 34 ms, or about 49 ms with the CDS archive turned off.",
    on: ["launcher", "threads"],
    log: ["[0.024s][info][class,load] java.lang.Shutdown source: shared objects file", "[0.024s][info][class,load] java.lang.Shutdown$Lock source: shared objects file"],
    ch: [12],
  },
];

const U = 24;

function Scene({ i }: { i: number }) {
  const s = STEPS[i];
  const seen = new Set<Part>(STEPS.slice(0, i).flatMap((x) => x.on));
  return (
    <svg viewBox="-215 -50 480 320" role="img" aria-label={`java Hello, ${s.t}: ${s.title}`}>
      <IsoBox x={-0.5} y={-0.5} z={-0.3} w={12} d={10.2} h={0.3} unit={U} color="#efe3d3" stroke="#c9b9a6" strokeWidth={0.8} />
      {PARTS.map((p) => {
        const on = s.on.includes(p.id);
        const was = seen.has(p.id);
        const h = on ? 1.3 : was ? 0.75 : 0.25;
        const color = on ? p.color : was ? "#f3e8da" : "#f8f2ea";
        const [cx, cy] = iso(p.x + p.w / 2, p.y + 1.2, h, U);
        const ink = on && p.id === "jit" ? "#fff" : on || was ? "#2b2420" : "#b9ab9b";
        return (
          <g key={p.id}>
            <IsoBox x={p.x} y={p.y} w={p.w} d={2.4} h={h} unit={U} color={color}
              stroke={on || was ? "#2b2420" : "#c9b9a6"} strokeWidth={on ? 2 : 1} />
            <text x={cx} y={cy - 5} textAnchor="middle" fontFamily="var(--mono)" fontWeight={700} fontSize={9.5} fill={ink}>{p.label}</text>
            <text x={cx} y={cy + 8} textAnchor="middle" fontFamily="var(--sans)" fontSize={7.5} fill={ink} opacity={0.8}>{p.sub}</text>
          </g>
        );
      })}
    </svg>
  );
}

export default function WholePicture() {
  const st = useStepper(STEPS.length, undefined, 3600);
  const s = STEPS[st.step];
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="diagram-grid">
        <div className="diagram-scene">
          <Scene i={st.step} />
        </div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>t = {s.t}</span><span>{st.step + 1} / {STEPS.length}</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
            {s.ch.length > 0 && (
              <div className="chip-row">
                {s.ch.map((n) => (
                  <Link key={n} className="tag teal" href={`/learn/${CH[n].slug}/`} style={{ textDecoration: "none" }}>Ch {n} · {CH[n].title}</Link>
                ))}
              </div>
            )}
            <div className="timeline" role="group" aria-label="Jump to a moment">
              {STEPS.map((x, k) => (
                <button key={k} className={k === st.step ? "on" : k < st.step ? "done" : ""} onClick={() => st.setStep(k)} aria-label={`${x.t}: ${x.title}`} title={x.title} />
              ))}
            </div>
          </div>
          {s.log.length > 0 && (
            <div className="panel">
              <div className="panel-title"><span>Evidence</span><span className="muted">real JDK 21 output</span></div>
              <div className="log">{s.log.map((l, k) => <span key={k} className="ln on">{l}</span>)}</div>
            </div>
          )}
        </div>
      </div>
      <StepControls s={st} label="moment" />
    </div>
  );
}
