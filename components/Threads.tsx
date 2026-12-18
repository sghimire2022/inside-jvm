"use client";

import { useState } from "react";
import { FloorText, IsoBox, iso } from "./iso";
import LogPanel from "./LogPanel";
import { StepControls, useStepper } from "./Stepper";

const U = 28;

// ------------------------------------------------------------------
// A data race: count++ is three steps, not one
// ------------------------------------------------------------------

const INC = ["getstatic count", "iconst_1", "iadd", "putstatic count"];

interface RaceStep {
  title: string;
  text: string;
  mem: number;
  a: { pc: number; stack: number[] };
  b: { pc: number; stack: number[] };
  /** Which thread just acted. */
  who: "a" | "b" | "none" | "both";
  flash?: "lost" | "cas";
}

const RACE_STEPS: RaceStep[] = [
  { title: "Two threads, one counter", text: "count is a static int on the heap, currently 5. Threads A and B both run count++. In bytecode that is four instructions: load the field, push 1, add, store the field back.", mem: 5, a: { pc: -1, stack: [] }, b: { pc: -1, stack: [] }, who: "none" },
  { title: "A reads 5", text: "Thread A runs getstatic: it copies the current value, 5, onto its own operand stack. Each thread has its own stack (chapter 3), so this copy is private.", mem: 5, a: { pc: 0, stack: [5] }, b: { pc: -1, stack: [] }, who: "a" },
  { title: "B reads 5 too", text: "On another core, or after the OS switches threads, B runs getstatic as well. It also sees 5, because A hasn't written anything yet.", mem: 5, a: { pc: 0, stack: [5] }, b: { pc: 0, stack: [5] }, who: "b" },
  { title: "A adds 1", text: "A pushes 1 and adds. Its stack holds 6. Memory still says 5.", mem: 5, a: { pc: 2, stack: [6] }, b: { pc: 0, stack: [5] }, who: "a" },
  { title: "A writes 6", text: "A stores 6 into count. So far, so good.", mem: 6, a: { pc: 3, stack: [] }, b: { pc: 0, stack: [5] }, who: "a" },
  { title: "B adds 1 to its stale 5", text: "B carries on with the value it read earlier. 5 + 1 = 6.", mem: 6, a: { pc: 3, stack: [] }, b: { pc: 2, stack: [6] }, who: "b" },
  { title: "B writes 6: an update is lost", text: "B stores 6. Two increments ran, but count went from 5 to 6. Nothing crashed and no exception was thrown: one increment silently vanished. Run 4 threads doing a million increments each and you get numbers like 2,932,971.", mem: 6, a: { pc: 3, stack: [] }, b: { pc: 3, stack: [] }, who: "b", flash: "lost" },
  { title: "The fix: compare-and-swap", text: "AtomicInteger.incrementAndGet uses one CPU instruction (lock cmpxchg on x86): \"set it to 6, but only if it is still 5\". B's swap fails because count is already 6, so B retries with 6 and writes 7. synchronized fixes it differently: only one thread at a time may run the four instructions.", mem: 7, a: { pc: 3, stack: [] }, b: { pc: 3, stack: [] }, who: "both", flash: "cas" },
];

function ThreadCol({ x, y, name, t, active, color }: { x: number; y: number; name: string; t: RaceStep["a"]; active: boolean; color: string }) {
  const [lx, ly] = iso(x + 3, y + 3, 0, U);
  return (
    <g>
      <IsoBox x={x} y={y} z={-0.2} w={3} d={3} h={0.2} unit={U} color={active ? "#f3e2c8" : "#efe3d3"} strokeWidth={active ? 1.8 : 1} />
      {t.stack.map((v, i) => (
        <IsoBox key={i} x={x + 0.7} y={y + 0.7} z={i * 0.6} w={1.6} d={1.6} h={0.6} unit={U} color={color === "#4f8a83" ? "#c4ddd7" : "#f7d3b3"} label={String(v)} labelSize={12} />
      ))}
      {t.stack.length === 0 && <IsoBox x={x + 0.7} y={y + 0.7} w={1.6} d={1.6} h={0.02} unit={U} color="#f6efe6" stroke="#c9b9a6" strokeWidth={0.7} label="empty" labelSize={8} labelColor="#b9ab9b" />}
      <text x={lx} y={ly + 12} textAnchor="middle" fontFamily="var(--sans)" fontWeight={700} fontSize={12} fill={color}>{name}</text>
      <text x={lx} y={ly + 26} textAnchor="middle" fontFamily="var(--sans)" fontSize={9.5} fill="#7a6a5d">operand stack</text>
    </g>
  );
}

function RaceScene({ s }: { s: RaceStep }) {
  const [mx, my] = iso(4.5, 4.5, 1.0, U);
  const [hx, hy] = iso(5.8, 5.8, 0, U);
  return (
    <svg viewBox="-260 -20 520 250" role="img" aria-label={`Data race. ${s.title}`}>
      <ThreadCol x={0} y={6} name="Thread A" t={s.a} active={s.who === "a" || s.who === "both"} color="#b95a26" />
      <IsoBox x={3.2} y={3.2} z={-0.2} w={2.6} d={2.6} h={0.2} unit={U} color="#efe3d3" />
      <IsoBox x={3.7} y={3.7} w={1.6} d={1.6} h={1.0} unit={U} color={s.flash === "lost" ? "#f3c9c3" : s.flash === "cas" ? "#c4ddd7" : "#e3b04b"} strokeWidth={2} label={String(s.mem)} labelSize={15} />
      <text x={hx} y={hy + 14} textAnchor="middle" fontFamily="var(--sans)" fontWeight={700} fontSize={12} fill="#2b2420">heap: count</text>
      {s.flash === "lost" && <text x={mx} y={my - 30} textAnchor="middle" fontFamily="var(--mono)" fontWeight={700} fontSize={11} fill="#c0473a">expected 7</text>}
      <ThreadCol x={6} y={0} name="Thread B" t={s.b} active={s.who === "b" || s.who === "both"} color="#4f8a83" />
    </svg>
  );
}

function PcList({ name, pc }: { name: string; pc: number }) {
  return (
    <div className="snippet" style={{ flex: 1, minWidth: 0 }}>
      <div className="muted" style={{ fontSize: "0.7rem", fontWeight: 700, marginBottom: 2 }}>{name}</div>
      {INC.map((op, i) => (
        <div key={op} className={`row${i === pc ? " hl" : ""}`} style={{ gridTemplateColumns: "1.4em 1fr" }}>
          <span className="pc">{i <= pc ? "✓" : ""}</span><span>{op}</span>
        </div>
      ))}
    </div>
  );
}

const RACE_OUT = [
  "4 threads x 1,000,000 increments, expected 4,000,000",
  "plain int      2,932,971",
  "volatile int   1,794,699",
  "AtomicInteger  4,000,000",
  "synchronized   4,000,000",
];

export function DataRace() {
  const st = useStepper(RACE_STEPS.length, undefined, 2600);
  const s = RACE_STEPS[st.step];
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="diagram-grid">
        <div className="diagram-scene"><RaceScene s={s} /></div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>count++</span><span>{st.step + 1} / {RACE_STEPS.length}</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
            <div style={{ display: "flex", gap: 12, marginTop: 10 }}>
              <PcList name="THREAD A" pc={s.a.pc} />
              <PcList name="THREAD B" pc={s.b.pc} />
            </div>
          </div>
          <LogPanel title="Race.java" command="java Race" lines={RACE_OUT} upto={st.step >= 6 ? 4 : -1} on={st.step === 6 ? [1, 2] : st.step === 7 ? [3, 4] : []} />
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}

// ------------------------------------------------------------------
// Visibility: the loop that never stops
// ------------------------------------------------------------------

interface VisStep { title: string; plain: string; vol: string; mem: boolean; reg: boolean | null; compiled: boolean; mainWrote: boolean; done: "none" | "spin" | "stop" }

const VIS_STEPS: VisStep[] = [
  { title: "Two threads share a flag", plain: "main starts a worker that spins while running is true. running is a plain static boolean.", vol: "main starts a worker that spins while running is true. running is declared volatile.", mem: true, reg: null, compiled: false, mainWrote: false, done: "none" },
  { title: "The interpreter reads the field every time", plain: "At first the loop runs in the interpreter, which executes getstatic running on every iteration and reads the heap each time.", vol: "At first the loop runs in the interpreter, which executes getstatic running on every iteration and reads the heap each time.", mem: true, reg: true, compiled: false, mainWrote: false, done: "none" },
  { title: "The loop gets hot and C2 compiles it", plain: "Nothing in the loop writes running, and there is no synchronisation in it. The memory model lets C2 assume no other thread's write needs to be seen, so it reads the field once and hoists the check out of the loop: if (running) while (true) n++;", vol: "volatile forbids that shortcut. C2 must emit a real load of running on every iteration of the compiled loop. It is still fast: on x86 a volatile read is an ordinary load that the compiler may not move or remove.", mem: true, reg: true, compiled: true, mainWrote: false, done: "none" },
  { title: "main sets running = false", plain: "After 500 ms, main writes false. The write reaches memory, and the CPU caches are coherent, so any core that loads the field would see it. But the compiled loop never loads it again.", vol: "After 500 ms, main writes false. A volatile write also stops earlier writes from being reordered after it.", mem: false, reg: true, compiled: true, mainWrote: true, done: "none" },
  { title: "Does the worker notice?", plain: "No. The worker is still spinning 3 seconds later, and would spin forever. The bug is not a stale CPU cache: it is a load the compiler was allowed to remove. That is why you can't reason about threads from the hardware alone.", vol: "Yes. On its next iteration the worker loads false and exits, after about 1.5 billion spins. volatile guarantees that a write by one thread is seen by later reads in every other thread.", mem: false, reg: null, compiled: true, mainWrote: true, done: "spin" },
];

const STOP_OUT = {
  plain: ["main set running=false", "worker is STILL spinning after 3 s"],
  vol: ["main set running=false", "worker saw running=false after 1536470050 spins", "worker stopped"],
};

export function Visibility() {
  const [vol, setVol] = useState(false);
  const st = useStepper(VIS_STEPS.length, vol, 3000);
  const s = VIS_STEPS[st.step];
  const out = vol ? STOP_OUT.vol : STOP_OUT.plain;
  const stopped = vol && s.done === "spin";
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="diagram-grid">
        <div className="diagram-scene">
          <svg viewBox="-260 -40 520 270" role="img" aria-label={`Visibility, ${vol ? "volatile" : "plain"} field. ${s.title}`}>
            {(() => {
              const lab = (x: number, y: number, t: string, sub?: string) => {
                const [lx, ly] = iso(x, y, 0, U);
                return (
                  <g>
                    <text x={lx} y={ly + 14} textAnchor="middle" fontFamily="var(--sans)" fontWeight={700} fontSize={12} fill="#2b2420">{t}</text>
                    {sub && <text x={lx} y={ly + 28} textAnchor="middle" fontFamily="var(--sans)" fontSize={9.5} fill="#7a6a5d">{sub}</text>}
                  </g>
                );
              };
              const [wx, wy] = iso(1.6, 7.6, 0.9, U);
              const [mx, my] = iso(4.7, 4.7, 1.0, U);
              const [nx, ny] = iso(7.8, 1.6, 0.9, U);
              const reads = !s.compiled || vol;
              const top = Math.min(wy, my) - 46;
              return (
                <g>
                  {/* worker */}
                  <IsoBox x={0} y={6} z={-0.2} w={3.2} d={3.2} h={0.2} unit={U} color={stopped ? "#e5efe9" : "#efe3d3"} />
                  <IsoBox x={0.4} y={6.7} w={2.4} d={1.8} h={stopped ? 0.3 : 0.9} unit={U}
                    color={stopped ? "#c4ddd7" : s.done === "spin" ? "#f3c9c3" : s.compiled ? "#4f8a83" : "#e3b04b"}
                    label={stopped ? "stopped" : s.done === "spin" ? "n++ forever" : "while (running)"} labelSize={9}
                    labelColor={s.compiled && !stopped && s.done !== "spin" ? "#fff" : "#2b2420"} />
                  {lab(3.2, 9.2, "worker thread", s.compiled ? "C2-compiled loop" : "interpreted loop")}
                  {/* memory */}
                  <IsoBox x={3.4} y={3.4} z={-0.2} w={2.6} d={2.6} h={0.2} unit={U} color="#efe3d3" />
                  <IsoBox x={3.8} y={3.8} w={1.8} d={1.8} h={1.0} unit={U} color={s.mem ? "#e3b04b" : "#c4ddd7"} strokeWidth={2} label={String(s.mem)} labelSize={12} />
                  {lab(6.0, 6.0, "heap: running")}
                  {/* main */}
                  <IsoBox x={6.2} y={0} z={-0.2} w={3.2} d={3.2} h={0.2} unit={U} color="#efe3d3" />
                  <IsoBox x={6.6} y={0.7} w={2.4} d={1.8} h={s.mainWrote ? 0.9 : 0.5} unit={U} color={s.mainWrote ? "#f7d3b3" : "#f6efe6"} label={s.mainWrote ? "running = false" : "sleep(500)"} labelSize={9} />
                  {lab(9.4, 3.2, "main thread")}
                  {st.step > 0 && (reads ? (
                    <path d={`M${mx - 10},${my - 6} Q${(wx + mx) / 2},${top} ${wx + 8},${wy - 8}`} fill="none" stroke="#4f8a83" strokeWidth={2} markerEnd="url(#visarrow)" />
                  ) : (
                    <g>
                      <path d={`M${mx - 10},${my - 6} Q${(wx + mx) / 2},${top} ${wx + 8},${wy - 8}`} fill="none" stroke="#c9b9a6" strokeWidth={1.4} strokeDasharray="4 4" />
                      <text x={(wx + mx) / 2} y={top - 2} textAnchor="middle" fontFamily="var(--mono)" fontSize={9.5} fontWeight={700} fill="#c0473a">read hoisted: never again</text>
                    </g>
                  ))}
                  {st.step > 0 && <text x={(wx + mx) / 2} y={top + (reads ? -2 : 12)} textAnchor="middle" fontFamily="var(--mono)" fontSize={9} fill="#4f8a83">{reads ? "reads every iteration" : ""}</text>}
                  {s.mainWrote && <path d={`M${nx - 8},${ny - 8} Q${(nx + mx) / 2},${Math.min(ny, my) - 46} ${mx + 10},${my - 6}`} fill="none" stroke="#b95a26" strokeWidth={2} markerEnd="url(#visarrow2)" />}
                </g>
              );
            })()}
            <defs>
              <marker id="visarrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#4f8a83" /></marker>
              <marker id="visarrow2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#b95a26" /></marker>
            </defs>
          </svg>
        </div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>Visibility</span><span>{st.step + 1} / {VIS_STEPS.length}</span></div>
            <div className="seg" role="group" aria-label="Field declaration">
              <button aria-pressed={!vol} onClick={() => setVol(false)}><code>static boolean</code></button>
              <button aria-pressed={vol} onClick={() => setVol(true)}><code>static volatile boolean</code></button>
            </div>
            <p className="step-title" style={{ marginTop: 10 }}>{s.title}</p>
            <p style={{ margin: 0 }}>{vol ? s.vol : s.plain}</p>
          </div>
          <LogPanel title={vol ? "StopV.java" : "Stop.java"} command={vol ? "java StopV" : "java Stop"} lines={out} upto={s.done === "spin" ? out.length - 1 : s.mainWrote ? 0 : -1} on={s.done === "spin" ? [out.length - 1] : s.mainWrote ? [0] : []} />
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}

// ------------------------------------------------------------------
// Virtual threads: mount, unmount, pin
// ------------------------------------------------------------------

type V = "V1" | "V2" | "V3" | "V4" | "V5" | "V6";
interface VtStep {
  title: string;
  text: string;
  carriers: [V | null, V | null];
  queue: V[];
  parked: V[];
  pinned?: boolean;
  log?: boolean;
}

const VT_STEPS: VtStep[] = [
  { title: "Virtual threads wait for a carrier", text: "Six virtual threads have been started. They are ordinary Java objects on the heap. To run, each needs a carrier: a platform thread from a small ForkJoinPool, one per CPU core by default. This machine is drawn with two.", carriers: [null, null], queue: ["V1", "V2", "V3", "V4", "V5", "V6"], parked: [] },
  { title: "Mount: frames go onto the carrier's stack", text: "The scheduler mounts V1 and V2. While mounted, a virtual thread's frames live on its carrier's native stack, and it runs exactly like a platform thread: same bytecode, same JIT, same everything.", carriers: ["V1", "V2"], queue: ["V3", "V4", "V5", "V6"], parked: [] },
  { title: "Block: unmount and copy the stack to the heap", text: "V1 calls Thread.sleep. Instead of blocking the OS thread, the JDK unmounts V1: its frames are copied into a stack chunk object on the heap (about a kilobyte for a shallow stack) and the carrier is free.", carriers: [null, "V2"], queue: ["V3", "V4", "V5", "V6"], parked: ["V1"] },
  { title: "The carrier picks up the next one", text: "Carrier 1 mounts V3 immediately. V2 blocks on a socket read and unmounts too, so carrier 2 takes V4. Two OS threads, and no core sits idle while threads wait.", carriers: ["V3", "V4"], queue: ["V5", "V6"], parked: ["V1", "V2"] },
  { title: "Wake up anywhere", text: "V1's sleep ends, so it goes back to the queue. When a carrier frees up, V1 is mounted again, maybe on a different carrier than before. Frames are copied back lazily, only as the methods return.", carriers: ["V1", "V4"], queue: ["V5", "V6"], parked: ["V2"] },
  { title: "Pinned: when unmounting can't happen", text: "V5 calls sleep inside a synchronized block. On JDK 21, a virtual thread holding a monitor can't unmount, so it pins its carrier, and that OS thread is blocked for the whole sleep. -Djdk.tracePinnedThreads shows it. JDK 24 removed this limit for synchronized (JEP 491).", carriers: ["V1", "V5"], queue: ["V6"], parked: ["V2"], pinned: true, log: true },
];

const VCOL: Record<V, string> = { V1: "#e3b04b", V2: "#c4ddd7", V3: "#f7d3b3", V4: "#d9c7b0", V5: "#e9b8a8", V6: "#c9d6b0" };

function VtScene({ s }: { s: VtStep }) {
  return (
    <svg viewBox="-230 -60 520 330" role="img" aria-label={`Virtual threads. ${s.title}`}>
      {/* scheduler queue along the back */}
      <IsoBox x={-0.4} y={-0.4} z={-0.2} w={8.6} d={1.8} h={0.2} unit={U} color="#efe3d3" />
      <FloorText x={-0.3} y={-0.95} unit={U} size={9.5} anchor="start" color="#7a6a5d" weight={700}>SCHEDULER QUEUE</FloorText>
      {s.queue.map((v, i) => (
        <IsoBox key={v} x={0 + i * 1.35} y={0} w={1.0} d={1.0} h={0.7} unit={U} color={VCOL[v]} label={v} labelSize={9} />
      ))}
      {/* two carriers */}
      {[0, 1].map((c) => {
        const v = s.carriers[c];
        const pinned = s.pinned && v === "V5";
        return (
          <g key={c}>
            <IsoBox x={c * 4.4} y={2.6} z={-0.2} w={3.6} d={2.8} h={0.2} unit={U} color={pinned ? "#f3c9c3" : "#efe3d3"} strokeWidth={pinned ? 1.8 : 1} />
            <IsoBox x={c * 4.4 + 0.3} y={3.0} w={3.0} d={2.0} h={0.35} unit={U} color="#8d7e70" label={`carrier ${c + 1}`} labelSize={9} labelColor="#fff" />
            {v && <IsoBox x={c * 4.4 + 1.0} y={3.4} z={0.35} w={1.6} d={1.2} h={0.9} unit={U} color={VCOL[v]} strokeWidth={2} label={v} labelSize={10} />}
            <FloorText x={c * 4.4 + 1.8} y={5.95} unit={U} size={9} color="#7a6a5d">{pinned ? "pinned: OS thread blocked" : "platform thread"}</FloorText>
          </g>
        );
      })}
      {/* heap with stack chunks */}
      <IsoBox x={9.2} y={0.6} z={-0.2} w={3.0} d={4.8} h={0.2} unit={U} color="#efe3d3" />
      <FloorText x={10.7} y={5.95} unit={U} size={9.5} weight={700} color="#4a3f37">heap: stack chunks</FloorText>
      {s.parked.map((v, i) => (
        <g key={v}>
          <IsoBox x={9.6} y={1.0 + i * 1.5} w={2.2} d={1.1} h={0.5} unit={U} color={VCOL[v]} label={`${v} frames`} labelSize={8} />
        </g>
      ))}
      {s.parked.length === 0 && <FloorText x={10.7} y={3} unit={U} size={9} color="#b9ab9b">no parked threads</FloorText>}
    </svg>
  );
}

const PIN_LOG = [
  "VirtualThread[#19]/runnable@ForkJoinPool-1-worker-1 reason:MONITOR",
  "    Pin.lambda$main$0(Pin.java:6) <== monitors:1",
];

export function VirtualThreads() {
  const st = useStepper(VT_STEPS.length, undefined, 3000);
  const s = VT_STEPS[st.step];
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="diagram-grid">
        <div className="diagram-scene"><VtScene s={s} /></div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>Virtual threads</span><span>{st.step + 1} / {VT_STEPS.length}</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
          </div>
          <LogPanel title="Pin.java" command="java -Djdk.tracePinnedThreads=short Pin" lines={PIN_LOG} upto={s.log ? 1 : -1} on={s.log ? [0, 1] : []} />
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}
