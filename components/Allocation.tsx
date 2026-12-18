"use client";

import { useEffect, useRef, useState } from "react";
import Bytecode from "./Bytecode";
import { FloorText, IsoBox, iso } from "./iso";
import { StepControls, useStepper } from "./Stepper";

// ------------------------------------------------------------------
// Part 1: new Point(3, 4), one instruction at a time
// ------------------------------------------------------------------

interface BStep { pcs: number[]; title: string; text: string; top: number; obj: "none" | "zero" | "header" | "x" | "xy"; stack: string[]; p?: boolean }

const BSTEPS: BStep[] = [
  { pcs: [], title: "A TLAB with room to spare", text: "The main thread owns a thread-local allocation buffer: a chunk of eden only it may allocate into. The top pointer marks where free space starts. Two older objects sit below it.", top: 40, obj: "none", stack: [] },
  { pcs: [0], title: "new: bump the pointer", text: "Point needs 24 bytes (chapter 6). The fast path is just: object = top; top = top + 24; check top hasn't passed the end. No lock and no search for a free block.", top: 64, obj: "zero", stack: ["ref"] },
  { pcs: [0], title: "Zero it and write the header", text: "The JVM writes the mark word and class pointer, and makes sure the fields read as zero. That is why Java fields have default values: memory is zeroed before you can see it.", top: 64, obj: "header", stack: ["ref"] },
  { pcs: [3, 4, 5], title: "dup, then the arguments", text: "dup copies the reference so one copy survives the constructor call. iconst_3 and iconst_4 push the arguments.", top: 64, obj: "header", stack: ["ref", "ref", "3", "4"] },
  { pcs: [6], title: "invokespecial <init>", text: "The constructor runs on the object that already exists, filling in x and y. Allocation and construction are separate steps in bytecode.", top: 64, obj: "xy", stack: ["ref"] },
  { pcs: [9], title: "astore_1", text: "The reference is stored in p. In all, new cost a pointer bump, a bounds check and a few stores, which is a handful of machine instructions once the JIT compiles it. That is cheaper than malloc in C.", top: 64, obj: "xy", stack: [], p: true },
];

export function BumpPointer() {
  const st = useStepper(BSTEPS.length, undefined, 2400);
  const s = BSTEPS[st.step];
  const U = 22;
  const CELL = 8; // bytes per cell
  const cells = 12; // 96-byte TLAB slice
  const topCell = s.top / CELL;
  const [tx, ty] = iso(topCell, -0.4, 1.4, U);
  return (
    <div className="card diagram" onKeyDown={st.onKeyDown}>
      <div className="diagram-grid">
        <div className="diagram-scene" style={{ minHeight: 280 }}>
          <svg viewBox="-110 -60 420 240" role="img" aria-label={`Bump pointer allocation. ${s.title}`}>
            <IsoBox x={-0.4} y={-0.4} z={-0.25} w={cells + 0.8} d={2.8} h={0.25} unit={U} color="#efe3d3" />
            {Array.from({ length: cells }, (_, i) => (
              <IsoBox key={i} x={i + 0.05} y={0} w={0.9} d={2} h={0.05} unit={U} color={i < topCell ? "#e4d6c4" : "#fbf6ef"} strokeWidth={0.7} />
            ))}
            <IsoBox x={0.05} y={0} z={0.05} w={1.9} d={2} h={0.7} unit={U} color="#d8cdbf" />
            <IsoBox x={2.05} y={0} z={0.05} w={2.9} d={2} h={0.7} unit={U} color="#d8cdbf" />
            {s.obj !== "none" && (
              <g className={s.obj === "zero" ? "anim-drop" : undefined}>
                <IsoBox x={5.05} y={0} z={0.05} w={2.9} d={2} h={0.8} unit={U}
                  color={s.obj === "zero" ? "#fbf6ef" : s.obj === "header" ? "#f7d3b3" : "#e07a3f"}
                  label={s.obj === "zero" ? "0 0 0" : s.obj === "header" ? "hdr 0 0" : "hdr 3 4"} labelSize={10} labelColor={s.obj === "xy" ? "#fff" : "#2b2420"} />
              </g>
            )}
            <FloorText x={6} y={2.5} unit={U} size={9} color="#7a6a5d">{s.obj === "none" ? "" : "Point, 24 bytes"}</FloorText>
            <g style={{ transition: "transform 0.4s ease" }} transform={`translate(${tx} ${ty})`}>
              <line x1={0} y1={0} x2={0} y2={30} stroke="#c8473a" strokeWidth={2.4} />
              <rect x={-20} y={-18} width={40} height={18} rx={9} fill="#c8473a" />
              <text y={-9} textAnchor="middle" dominantBaseline="central" fill="#fff" fontSize={10} fontWeight={700}>top</text>
            </g>
            <FloorText x={cells - 0.1} y={2.7} unit={U} size={9.5} anchor="end" color="#7a6a5d">end of TLAB →|</FloorText>
          </svg>
        </div>
        <div className="side">
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>new Point(3, 4)</span><span>stack: [{s.stack.join(", ")}]</span></div>
            <p className="step-title">{s.title}</p>
            <p style={{ margin: 0 }}>{s.text}</p>
          </div>
          <Bytecode cls="Point" method="main" title="Point.main" highlight={s.pcs} />
        </div>
      </div>
      <StepControls s={st} />
    </div>
  );
}

// ------------------------------------------------------------------
// Part 2: many threads, one eden
// ------------------------------------------------------------------

const EDEN = 120; // cells
const COLS = 20;
const THREAD_COLORS = ["#e07a3f", "#4f8a83", "#e3b04b", "#9b6bb5", "#c8473a", "#5b7fb5"];

interface Tlab { start: number; top: number; end: number }
interface SimState {
  owner: Int8Array; // -1 free, -2 waste, else thread index
  reserved: Int8Array; // thread whose TLAB covers the cell, -1 if none
  top: number;
  tlabs: (Tlab | null)[];
  allocs: number;
  fast: number;
  cas: number;
  casFail: number;
  waste: number;
  gcs: number;
  seed: number;
  flash: string;
}

function fresh(): SimState {
  return {
    owner: new Int8Array(EDEN).fill(-1), reserved: new Int8Array(EDEN).fill(-1), top: 0, tlabs: [],
    allocs: 0, fast: 0, cas: 0, casFail: 0, waste: 0, gcs: 0, seed: 7, flash: "",
  };
}

function tick(prev: SimState, threads: number, useTlab: boolean, tlabSize: number): SimState {
  const s: SimState = { ...prev, owner: prev.owner.slice(), reserved: prev.reserved.slice(), tlabs: prev.tlabs.slice(), flash: "" };
  const rnd = () => ((s.seed = (s.seed * 1103515245 + 12345) % 2 ** 31), s.seed / 2 ** 31);
  // Which threads allocate this tick, and how big.
  const wants: { t: number; size: number }[] = [];
  for (let t = 0; t < threads; t++) if (rnd() < 0.8) wants.push({ t, size: 1 + Math.floor(rnd() * 3) });
  // Threads that must touch the shared top pointer this tick race for it.
  const racers: { t: number; size: number; tlab: boolean }[] = [];
  for (const w of wants) {
    const tl = s.tlabs[w.t];
    if (useTlab && tl && tl.top + w.size <= tl.end) {
      for (let i = tl.top; i < tl.top + w.size; i++) s.owner[i] = w.t;
      s.tlabs[w.t] = { ...tl, top: tl.top + w.size };
      s.allocs++;
      s.fast++;
    } else racers.push({ ...w, tlab: useTlab });
  }
  // Every racer reads top, then tries a compare-and-swap. Only one CAS per round can win;
  // the losers re-read top and try again.
  let round = 0;
  while (racers.length) {
    const r = racers.shift()!;
    s.cas++;
    const need = r.tlab ? Math.max(tlabSize, r.size) : r.size;
    if (s.top + need > EDEN) {
      // Eden is full: a minor GC empties it (see the heap sandbox for what really survives).
      s.gcs++;
      s.flash = "Eden full: minor GC";
      s.owner.fill(-1);
      s.reserved.fill(-1);
      s.top = 0;
      s.tlabs = [];
      racers.length = 0;
      break;
    }
    if (r.tlab) {
      const old = s.tlabs[r.t];
      if (old) for (let i = old.top; i < old.end; i++) { s.owner[i] = -2; s.reserved[i] = -1; s.waste++; }
      const tl = { start: s.top, top: s.top + r.size, end: s.top + need };
      for (let i = tl.start; i < tl.end; i++) s.reserved[i] = r.t;
      for (let i = tl.start; i < tl.top; i++) s.owner[i] = r.t;
      s.tlabs[r.t] = tl;
    } else {
      for (let i = s.top; i < s.top + r.size; i++) s.owner[i] = r.t;
    }
    s.top += need;
    s.allocs++;
    // Everyone still waiting read the old top value, so their CAS fails once.
    s.casFail += racers.length;
    s.cas += racers.length;
    round++;
  }
  return s;
}

export function TlabSim() {
  const [threads, setThreads] = useState(4);
  const [useTlab, setUseTlab] = useState(true);
  const [tlabSize, setTlabSize] = useState(10);
  const [running, setRunning] = useState(true);
  const [sim, setSim] = useState<SimState>(fresh);
  const cfg = useRef({ threads, useTlab, tlabSize });
  cfg.current = { threads, useTlab, tlabSize };

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setSim((s) => tick(s, cfg.current.threads, cfg.current.useTlab, cfg.current.tlabSize)), 380);
    return () => clearInterval(id);
  }, [running]);

  const reset = () => setSim(fresh());
  const U = 17;
  const rows = EDEN / COLS;
  const [px, py] = iso(sim.top % COLS, Math.floor(sim.top / COLS), 0.9, U);
  const fastPct = sim.allocs ? Math.round((sim.fast / sim.allocs) * 100) : 0;
  const casPerAlloc = sim.allocs ? (sim.cas / sim.allocs).toFixed(2) : "0";

  return (
    <div className="card diagram">
      <div className="machine-top">
        <div className="seg" role="group" aria-label="Allocation mode">
          <button aria-pressed={useTlab} onClick={() => { setUseTlab(true); reset(); }}>TLABs on</button>
          <button aria-pressed={!useTlab} onClick={() => { setUseTlab(false); reset(); }}>-XX:-UseTLAB</button>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn small secondary" onClick={() => setRunning((r) => !r)}>{running ? "Pause" : "Run"}</button>
          <button className="btn small secondary" onClick={reset}>Reset</button>
        </div>
      </div>
      <div className="diagram-grid">
        <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <div className="diagram-scene" style={{ minHeight: 320 }}>
            {sim.flash && <div className="banner full">{sim.flash}</div>}
            <svg viewBox="-150 -40 520 300" role="img" aria-label="Eden, with each thread's allocations coloured">
              <IsoBox x={-0.4} y={-0.4} z={-0.25} w={COLS + 0.8} d={rows + 0.8} h={0.25} unit={U} color="#efe3d3" />
              {Array.from(sim.owner, (o, i) => {
                const x = i % COLS;
                const y = Math.floor(i / COLS);
                const res = sim.reserved[i];
                if (o === -1) {
                  return <IsoBox key={i} x={x + 0.06} y={y + 0.06} w={0.88} d={0.88} h={0.04} unit={U}
                    color={res >= 0 ? "#fbf6ef" : "#f4ebe0"} stroke={res >= 0 ? THREAD_COLORS[res] : "#d5c6b4"} strokeWidth={res >= 0 ? 1.6 : 0.6} />;
                }
                if (o === -2) return <IsoBox key={i} x={x + 0.06} y={y + 0.06} w={0.88} d={0.88} h={0.12} unit={U} color="#d8cdbf" stroke="#9d8f82" strokeWidth={0.6} />;
                return <IsoBox key={i} x={x + 0.06} y={y + 0.06} w={0.88} d={0.88} h={0.5} unit={U} color={THREAD_COLORS[o]} strokeWidth={0.8} />;
              })}
              <g transform={`translate(${px} ${py})`} style={{ transition: "transform 0.3s ease" }}>
                <line x1={0} y1={0} x2={0} y2={22} stroke="#2b2420" strokeWidth={2} />
                <rect x={-34} y={-16} width={68} height={16} rx={8} fill="#2b2420" />
                <text y={-8} textAnchor="middle" dominantBaseline="central" fill="#fbf6ef" fontSize={9} fontWeight={700}>eden top</text>
              </g>
            </svg>
          </div>
          <div className="metrics four">
            <div className="metric"><div className="label">Allocations</div><div className="value">{sim.allocs}</div></div>
            <div className="metric"><div className="label">No shared write</div><div className="value">{fastPct}<small>%</small></div></div>
            <div className={`metric${sim.casFail > sim.allocs / 2 ? " bad" : ""}`}><div className="label">Failed CAS</div><div className="value">{sim.casFail}<small>{casPerAlloc} CAS/alloc</small></div></div>
            <div className="metric"><div className="label">TLAB waste</div><div className="value">{sim.waste}<small>cells</small></div></div>
          </div>
        </div>
        <div className="side">
          <div className="panel">
            <div className="panel-title"><span>Knobs</span></div>
            <div className="knob">
              <label htmlFor="thr">Threads allocating</label>
              <output>{threads}</output>
              <input id="thr" type="range" min={1} max={6} value={threads} onChange={(e) => setThreads(+e.target.value)} />
            </div>
            <div className="knob" style={{ opacity: useTlab ? 1 : 0.4 }}>
              <label htmlFor="tls">TLAB size</label>
              <output>{tlabSize} cells</output>
              <input id="tls" type="range" min={4} max={24} value={tlabSize} disabled={!useTlab} onChange={(e) => setTlabSize(+e.target.value)} />
              <span className="hint">HotSpot sizes TLABs on its own, per thread, from how fast each one allocates.</span>
            </div>
            <div className="legend">
              {Array.from({ length: threads }, (_, t) => <span key={t}><i style={{ background: THREAD_COLORS[t] }} />T{t + 1}</span>)}
              <span><i style={{ background: "#fbf6ef", border: "1.5px solid #9d8f82" }} />reserved</span>
              <span><i style={{ background: "#d8cdbf" }} />wasted</span>
            </div>
          </div>
          <div className="panel">
            <div className="panel-title"><span>What you are seeing</span></div>
            <p style={{ margin: 0, fontSize: "0.92rem" }}>
              {useTlab
                ? "Each thread grabs a chunk of eden (outlined) and fills it with no coordination at all. Only fetching a new chunk touches the shared top pointer, so failed compare-and-swaps are rare. The price is a little waste when a chunk is retired with a gap at the end."
                : "Every single allocation now bumps the one shared top pointer with a compare-and-swap. When two threads try in the same instant, one wins and the others must retry. Add threads and watch the failed CAS count climb."}
            </p>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }}>
            A model, not HotSpot: one cell stands in for a few dozen bytes, and every thread allocates at the same steady rate.
          </p>
        </div>
      </div>
    </div>
  );
}
