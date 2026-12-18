"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_CONFIG, HeapSim, SCENARIOS, type CellState, type Collector, type GcEvent, type GcKind, type HeapConfig, type HeapView } from "../lib/heap/engine";
import { IsoBox, iso, FloorText, WallText } from "./iso";

const U = 25;

const COLLECTOR_NAME: Record<Collector, string> = { serial: "Serial", parallel: "Parallel", g1: "G1", zgc: "ZGC" };
/** Events that mean the collector lost: a full stop-the-world collection or an allocation stall. */
const BAD = new Set<GcKind>(["full", "stall"]);

function bannerText(ev: GcEvent, collector: Collector): string {
  const ms = `${ev.pauseMs.toFixed(ev.pauseMs < 1 ? 2 : 1)} ms`;
  switch (ev.kind) {
    case "mark": return collector === "zgc" ? "ZGC old cycle started · running concurrently" : "Concurrent marking started · the app keeps running";
    case "remark": return `Remark pause · ${ms}`;
    case "mixed": return `Stop-the-world · mixed GC (young + old regions) · ${ms}`;
    case "major": return `ZGC old cycle done · pause ${ms}`;
    case "stall": return `Allocation stall · the collector fell behind · ${ms}`;
    case "full": return `Stop-the-world · full GC · ${ms}`;
    default: return collector === "zgc" ? `ZGC young cycle · pause ${ms}` : `Stop-the-world · minor GC · ${ms}`;
  }
}
const CELL = 0.5;

// Chart colours, checked with the dataviz palette validator (contrast WARN → every line is direct-labelled).
const SERIES = { eden: "#e0a100", old: "#b0421a", oldLive: "#2b78a8" };

interface Region {
  key: "eden" | "s0" | "s1" | "old";
  name: string;
  x: number;
  y: number;
  cols: number;
  rows: number;
}

const REGIONS: Region[] = [
  { key: "eden", name: "Eden", x: 0, y: 0, cols: 12, rows: 8 },
  { key: "s0", name: "S0", x: 6.8, y: 0, cols: 3, rows: 4 },
  { key: "s1", name: "S1", x: 6.8, y: 2.5, cols: 3, rows: 4 },
  { key: "old", name: "Old gen", x: 9.2, y: 0, cols: 14, rows: 10 },
];

function cellColor(c: CellState, region: Region["key"]): string {
  if (c.kind === "dead") return "#d8cdbf";
  if (region === "old") return "#b95a26";
  if (c.age === 0) return "#f7c79c";
  if (c.age <= 2) return "#eb9a5c";
  return "#d8733a";
}

function HeapScene({ sim, view }: { sim: HeapSim; view: HeapView }) {
  const cellsFor = (r: Region): CellState[] => {
    const n = r.cols * r.rows;
    if (r.key === "eden") return sim.cells("eden", n);
    if (r.key === "old") return sim.cells("old", n);
    const holds = (r.key === "s0" ? 0 : 1) === view.fromIndex;
    return holds ? sim.cells("survivor", n) : Array.from({ length: n }, () => ({ kind: "empty" as const, age: 0 }));
  };
  const capMB = (r: Region) => (r.key === "eden" ? view.eden.capacity : r.key === "old" ? view.old.capacity : view.from.capacity);

  return (
    <svg viewBox="-112 -36 480 318" style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="Isometric view of the heap: Eden, two survivor spaces and the old generation, filled with live objects and garbage">
      {REGIONS.map((r) => {
        const w = r.cols * CELL;
        const d = r.rows * CELL;
        const cells = cellsFor(r);
        const isTo = (r.key === "s0" || r.key === "s1") && (r.key === "s0" ? 0 : 1) !== view.fromIndex;
        return (
          <g key={r.key}>
            <IsoBox x={r.x - 0.1} y={r.y - 0.1} z={-0.25} w={w + 0.2} d={d + 0.2} h={0.25} unit={U} color="#efe3d3" />
            {cells.map((c, i) => {
              if (c.kind === "empty") return null;
              const col = i % r.cols;
              const row = Math.floor(i / r.cols);
              const live = c.kind === "live";
              return (
                <IsoBox
                  key={i}
                  x={r.x + col * CELL + 0.05}
                  y={r.y + row * CELL + 0.05}
                  w={CELL - 0.1}
                  d={CELL - 0.1}
                  h={live ? 0.4 : 0.1}
                  unit={U}
                  color={cellColor(c, r.key)}
                  strokeWidth={0.7}
                  stroke={live ? "#2b2420" : "#a99a8b"}
                />
              );
            })}
            {r.key === "eden" || r.key === "old" ? (
              <WallText x={r.x} y={r.y + d + 0.1} z={-0.13} unit={U} size={11} anchor="start" color="#2b2420">
                {`${r.name} · ${Math.round(capMB(r))} MB`}
              </WallText>
            ) : null}
          </g>
        );
      })}
      <FloorText x={-0.6} y={2} unit={U} size={11} anchor="end" color="#7a6a5d">new →</FloorText>
      {REGIONS.filter((r) => r.key === "s0" || r.key === "s1").map((r) => {
        const holds = (r.key === "s0" ? 0 : 1) === view.fromIndex;
        const [px, py] = iso(r.x + (r.cols * CELL) / 2, r.y + (r.rows * CELL) / 2, 1.5, U);
        const text = `${r.name} · ${holds ? "from" : "to"}`;
        const w = text.length * 6 + 14;
        return (
          <g key={`pill-${r.key}`} transform={`translate(${px} ${py})`}>
            <line x1={0} y1={8} x2={0} y2={22} stroke="#2b2420" strokeWidth={1} />
            <rect x={-w / 2} y={-9} width={w} height={18} rx={9} fill="#fbf6ef" stroke="#2b2420" strokeWidth={1} />
            <text textAnchor="middle" dominantBaseline="central" fontSize={10} fontWeight={600} fill="#2b2420">{text}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------- charts ----------

const WINDOW = 60; // seconds shown

function OccupancyChart({ view }: { view: HeapView }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 190;
  const m = { l: 44, r: 92, t: 12, b: 26 };
  const t1 = Math.max(view.t, 10);
  const t0 = Math.max(0, t1 - WINDOW);
  const yMax = Math.max(view.old.capacity, view.eden.capacity);
  const xs = (t: number) => m.l + ((t - t0) / (t1 - t0)) * (W - m.l - m.r);
  const ys = (v: number) => m.t + (1 - v / yMax) * (H - m.t - m.b);
  const pts = view.samples.filter((s) => s.t >= t0);
  const line = (k: "eden" | "old" | "oldLive") => pts.map((s, i) => `${i ? "L" : "M"}${xs(s.t).toFixed(1)},${ys(s[k]).toFixed(1)}`).join("");
  const last = pts[pts.length - 1];
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * yMax);
  const xticks: number[] = [];
  for (let t = Math.ceil(t0 / 10) * 10; t <= t1; t += 10) xticks.push(t);
  const hovered = hover !== null ? pts.reduce((best, s) => (Math.abs(s.t - hover) < Math.abs(best.t - hover) ? s : best), pts[0]) : undefined;

  // Direct labels at line ends, nudged apart so they never collide.
  const labels = last
    ? ([
        { k: "eden", text: "Eden used", v: last.eden },
        { k: "old", text: "Old used", v: last.old },
        { k: "oldLive", text: "Old live", v: last.oldLive },
      ] as const)
        .map((l) => ({ ...l, y: ys(l.v) }))
        .sort((a, b) => a.y - b.y)
    : [];
  for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 13) labels[i].y = labels[i - 1].y + 13;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: "100%", height: "auto", display: "block" }}
      onMouseMove={(e) => {
        const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
        const px = ((e.clientX - r.left) / r.width) * W;
        if (px < m.l || px > W - m.r) return setHover(null);
        setHover(t0 + ((px - m.l) / (W - m.l - m.r)) * (t1 - t0));
      }}
      onMouseLeave={() => setHover(null)}
      role="img"
      aria-label="Line chart of Eden used, old generation used and old generation live data, in megabytes, over the last 60 simulated seconds"
    >
      {ticks.map((v) => (
        <g key={v}>
          <line x1={m.l} x2={W - m.r} y1={ys(v)} y2={ys(v)} stroke="#eee4d8" />
          <text x={m.l - 6} y={ys(v)} textAnchor="end" dominantBaseline="central" fontSize={10} fill="#7a6a5d">{Math.round(v)}</text>
        </g>
      ))}
      {xticks.map((t) => (
        <text key={t} x={xs(t)} y={H - 8} textAnchor="middle" fontSize={10} fill="#7a6a5d">{t}s</text>
      ))}
      <line x1={m.l} x2={W - m.r} y1={ys(view.old.capacity)} y2={ys(view.old.capacity)} stroke="#b0421a" strokeDasharray="3 4" opacity={0.5} />
      <path d={line("eden")} fill="none" stroke={SERIES.eden} strokeWidth={2} strokeLinejoin="round" />
      <path d={line("old")} fill="none" stroke={SERIES.old} strokeWidth={2} strokeLinejoin="round" />
      <path d={line("oldLive")} fill="none" stroke={SERIES.oldLive} strokeWidth={2} strokeDasharray="5 3" strokeLinejoin="round" />
      {labels.map((l) => (
        <g key={l.k}>
          <circle cx={xs(last!.t)} cy={ys(l.v)} r={3} fill={SERIES[l.k]} stroke="#fff" strokeWidth={1.5} />
          <text x={xs(last!.t) + 8} y={l.y} dominantBaseline="central" fontSize={10.5} fill="#2b2420">{l.text}</text>
        </g>
      ))}
      {hovered && (
        <g pointerEvents="none">
          <line x1={xs(hovered.t)} x2={xs(hovered.t)} y1={m.t} y2={H - m.b} stroke="#2b2420" strokeWidth={1} opacity={0.4} />
          {(["eden", "old", "oldLive"] as const).map((k) => (
            <circle key={k} cx={xs(hovered.t)} cy={ys(hovered[k])} r={4} fill={SERIES[k]} stroke="#fff" strokeWidth={1.5} />
          ))}
          {(() => {
            const bx = Math.min(xs(hovered.t) + 10, W - m.r - 130);
            return (
              <g transform={`translate(${bx} ${m.t + 4})`}>
                <rect width={124} height={66} rx={8} fill="#2b2420" opacity={0.94} />
                <text x={10} y={16} fontSize={10.5} fill="#f6e9da" fontWeight={700}>t = {hovered.t.toFixed(1)} s</text>
                <text x={10} y={32} fontSize={10.5} fill="#f6e9da">Eden used {hovered.eden.toFixed(0)} MB</text>
                <text x={10} y={46} fontSize={10.5} fill="#f6e9da">Old used {hovered.old.toFixed(0)} MB</text>
                <text x={10} y={60} fontSize={10.5} fill="#f6e9da">Old live {hovered.oldLive.toFixed(0)} MB</text>
              </g>
            );
          })()}
        </g>
      )}
    </svg>
  );
}

function PauseChart({ view }: { view: HeapView }) {
  const [hover, setHover] = useState<GcEvent | null>(null);
  const W = 640;
  const H = 110;
  const m = { l: 44, r: 92, t: 10, b: 22 };
  const t1 = Math.max(view.t, 10);
  const t0 = Math.max(0, t1 - WINDOW);
  const evs = view.events.filter((e) => e.t >= t0);
  const yMax = Math.max(20, ...evs.map((e) => e.pauseMs)) * 1.1;
  const xs = (t: number) => m.l + ((t - t0) / (t1 - t0)) * (W - m.l - m.r);
  const ys = (v: number) => m.t + (1 - v / yMax) * (H - m.t - m.b);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="Bar chart of each garbage collection pause in milliseconds over the last 60 simulated seconds">
      {[0, yMax / 2, yMax].map((v) => (
        <g key={v}>
          <line x1={m.l} x2={W - m.r} y1={ys(v)} y2={ys(v)} stroke="#eee4d8" />
          <text x={m.l - 6} y={ys(v)} textAnchor="end" dominantBaseline="central" fontSize={10} fill="#7a6a5d">{Math.round(v)}</text>
        </g>
      ))}
      {evs.map((e, i) => {
        const x = xs(e.t);
        const y = ys(e.pauseMs);
        return (
          <g key={`${e.t}-${i}`} onMouseEnter={() => setHover(e)} onMouseLeave={() => setHover(null)}>
            <rect x={x - 5} y={m.t} width={10} height={H - m.t - m.b} fill="transparent" />
            <path d={`M${x - 1.5},${ys(0)} V${y + 2} q0,-2 1.5,-2 q1.5,0 1.5,2 V${ys(0)} Z`} fill={BAD.has(e.kind) ? SERIES.old : "#8d7e70"} />
          </g>
        );
      })}
      <g fontSize={10.5} fill="#2b2420">
        <rect x={W - m.r + 10} y={m.t + 4} width={9} height={9} rx={2} fill="#8d7e70" />
        <text x={W - m.r + 24} y={m.t + 9} dominantBaseline="central">minor GC</text>
        <rect x={W - m.r + 10} y={m.t + 22} width={9} height={9} rx={2} fill={SERIES.old} />
        <text x={W - m.r + 24} y={m.t + 27} dominantBaseline="central">full GC</text>
      </g>
      {hover && (
        <g pointerEvents="none" transform={`translate(${Math.min(xs(hover.t) + 8, W - m.r - 150)} ${m.t})`}>
          <rect width={146} height={50} rx={8} fill="#2b2420" opacity={0.94} />
          <text x={10} y={16} fontSize={10.5} fill="#f6e9da" fontWeight={700}>{hover.kind} GC at {hover.t.toFixed(1)} s</text>
          <text x={10} y={31} fontSize={10.5} fill="#f6e9da">pause {hover.pauseMs.toFixed(1)} ms</text>
          <text x={10} y={44} fontSize={10.5} fill="#f6e9da">freed {hover.freedMB.toFixed(0)} MB</text>
        </g>
      )}
    </svg>
  );
}

// ---------- page component ----------

function Knob({ label, value, min, max, step, unit, hint, onChange }: {
  label: string; value: number; min: number; max: number; step: number; unit: string; hint?: string; onChange: (v: number) => void;
}) {
  const id = `knob-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="knob">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{value}{unit}</output>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export default function HeapSandbox() {
  const [scenarioId, setScenarioId] = useState(SCENARIOS[0].id);
  const [cfg, setCfg] = useState<HeapConfig>(SCENARIOS[0].config ?? DEFAULT_CONFIG);
  const simRef = useRef<HeapSim>(new HeapSim(cfg));
  const [, setFrame] = useState(0);
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [flash, setFlash] = useState<{ ev: GcEvent; until: number } | null>(null);
  const [target, setTarget] = useState(50);
  const [thrTarget, setThrTarget] = useState(95);
  const seenEvents = useRef(0);
  const scenario = SCENARIOS.find((s) => s.id === scenarioId)!;

  const restart = useCallback((next: HeapConfig) => {
    simRef.current = new HeapSim(next);
    seenEvents.current = 0;
    setFlash(null);
    setFrame((f) => f + 1);
  }, []);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let lastT = performance.now();
    let lastPaint = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;
      const sim = simRef.current;
      if (running && !sim.oom) sim.step(dt * speed);
      if (sim.eventSeq > seenEvents.current) {
        seenEvents.current = sim.eventSeq;
        const ev = sim.events[sim.events.length - 1];
        if (ev) setFlash({ ev, until: now + (BAD.has(ev.kind) ? 1400 : 700) });
      }
      if (now - lastPaint > (reduce ? 250 : 50)) {
        lastPaint = now;
        setFrame((f) => f + 1);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, speed]);

  const sim = simRef.current;
  const view = sim.view();
  const m = view.metrics;
  const showFlash = flash && performance.now() < flash.until ? flash.ev : null;

  const pickScenario = (id: string) => {
    const s = SCENARIOS.find((x) => x.id === id)!;
    setScenarioId(id);
    setCfg(s.config);
    restart(s.config);
    setRunning(true);
  };
  const setRestartKnob = (patch: Partial<HeapConfig>) => {
    const next = { ...cfg, ...patch };
    setCfg(next);
    restart(next);
  };
  const setLiveKnob = (patch: Partial<Pick<HeapConfig, "allocRate" | "mediumPct" | "leakPct" | "tenuring">>) => {
    setCfg((c) => ({ ...c, ...patch }));
    sim.setLive(patch);
  };

  const pauseCheck = m.maxPauseMs === 0 ? "pending" : m.maxPauseMs <= target ? "pass" : "fail";
  const oomCheck = view.oom ? "fail" : view.t >= 60 ? "pass" : "pending";
  const fullCheck = m.fullCount + sim.stallCount > 0 ? "fail" : view.t >= 60 ? "pass" : "pending";
  const thrCheck = view.t < 10 ? "pending" : m.throughputPct >= thrTarget ? (view.t >= 60 ? "pass" : "pending") : "fail";

  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} role="group" aria-label="Scenarios">
        {SCENARIOS.map((s) => (
          <button key={s.id} className="chip" aria-pressed={s.id === scenarioId} onClick={() => pickScenario(s.id)}>{s.name}</button>
        ))}
      </div>
      <p style={{ margin: "12px 0 0", maxWidth: 820 }}>
        <strong>{scenario.story}</strong> <span className="muted">{scenario.tryThis}</span>
      </p>

      <div className="sandbox-grid">
        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          <div className="heap-scene card">
            <div style={{ position: "absolute", left: 14, top: 12, fontFamily: "var(--mono)", fontSize: 12, color: "var(--muted)" }}>
              t = {view.t.toFixed(1)} s
            </div>
            {view.oom ? (
              <div className="banner oom" role="alert">java.lang.OutOfMemoryError: Java heap space</div>
            ) : showFlash ? (
              <div className={`banner${BAD.has(showFlash.kind) ? " full" : ""}`} role="status">
                {bannerText(showFlash, cfg.collector)}
                {showFlash.overflowMB > 0.05 ? ` · survivors overflowed, ${showFlash.overflowMB.toFixed(1)} MB promoted early` : ""}
              </div>
            ) : null}
            <HeapScene sim={sim} view={view} />
            <div className="legend" style={{ padding: "0 10px 10px" }}>
              <span><i style={{ background: "#f7c79c", border: "1px solid #2b2420" }} /> new, live</span>
              <span><i style={{ background: "#d8733a", border: "1px solid #2b2420" }} /> survived minor GCs</span>
              <span><i style={{ background: "#b95a26", border: "1px solid #2b2420" }} /> tenured (old gen)</span>
              <span><i style={{ background: "#d8cdbf", border: "1px solid #a99a8b" }} /> garbage, not yet collected</span>
            </div>
          </div>

          <div className="card" style={{ padding: "14px 16px" }}>
            <p className="panel-title"><span>Heap occupancy, last 60 s</span><span>MB</span></p>
            <OccupancyChart view={view} />
            <p className="panel-title" style={{ marginTop: 12 }}><span>GC pauses</span><span>ms</span></p>
            <PauseChart view={view} />
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12, flexWrap: "wrap" }}>
              <button className="btn small" onClick={() => setRunning((r) => !r)} disabled={view.oom}>{running ? "Pause" : "Run"}</button>
              <button className="btn small secondary" onClick={() => { restart(cfg); setRunning(true); }}>Restart</button>
              <div className="seg" role="group" aria-label="Simulation speed" style={{ marginLeft: "auto" }}>
                {[0.5, 1, 4].map((s) => (
                  <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}×</button>
                ))}
              </div>
            </div>
            <div className="metrics">
              <div className="metric"><div className="label">Minor GCs</div><div className="value">{m.minorCount}</div></div>
              <div className={`metric${fullCheck === "fail" ? " bad" : ""}`}><div className="label">{cfg.collector === "zgc" ? "Stalls" : "Full GCs"}</div><div className="value">{cfg.collector === "zgc" ? sim.stallCount : m.fullCount}</div></div>
              <div className={`metric${pauseCheck === "fail" ? " bad" : ""}`}><div className="label">p99 pause</div><div className="value">{m.p99PauseMs.toFixed(1)}<small>ms</small></div></div>
              <div className={`metric${pauseCheck === "fail" ? " bad" : ""}`}><div className="label">Max pause</div><div className="value">{m.maxPauseMs.toFixed(1)}<small>ms</small></div></div>
              <div className={`metric${m.throughputPct < 95 ? " bad" : ""}`}><div className="label">Throughput</div><div className="value">{m.throughputPct.toFixed(1)}<small>%</small></div></div>
              {cfg.collector === "g1" || cfg.collector === "zgc" ? (
                <div className="metric"><div className="label">Concurrent GC CPU</div><div className="value">{m.concurrentPct.toFixed(1)}<small>%</small></div></div>
              ) : (
                <div className="metric"><div className="label">Promoted</div><div className="value">{m.promotedMB.toFixed(0)}<small>MB</small></div></div>
              )}
            </div>
          </div>

          <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
            <p className="panel-title" style={{ margin: 0 }}><span>Hypotheses</span></p>
            <div className={`check ${pauseCheck}`}>
              <span className="dot" />
              <span>Max pause stays under</span>
              <input type="number" min={1} value={target} onChange={(e) => setTarget(Math.max(1, +e.target.value))} aria-label="Pause target in milliseconds" />
              <span>ms</span>
            </div>
            <div className={`check ${oomCheck}`}>
              <span className="dot" />
              <span>Survives 60 s without running out of memory{oomCheck === "pending" ? ` (${Math.min(60, view.t).toFixed(0)} s)` : ""}</span>
            </div>
            <div className={`check ${fullCheck}`}>
              <span className="dot" />
              <span>No full GC or allocation stall in 60 s</span>
            </div>
            <div className={`check ${thrCheck}`}>
              <span className="dot" />
              <span>Throughput stays at or above</span>
              <input type="number" min={50} max={100} value={thrTarget} onChange={(e) => setThrTarget(Math.min(100, Math.max(50, +e.target.value)))} aria-label="Throughput target in percent" />
              <span>%</span>
            </div>
          </div>

          <div className="card" style={{ padding: 14 }}>
            <p className="panel-title"><span>Knobs</span></p>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: "0.9rem", marginBottom: 6 }}>Collector <span className="muted" style={{ fontSize: "0.78rem" }}>(restarts)</span></div>
              <div className="seg" role="group" aria-label="Garbage collector">
                {(["serial", "parallel", "g1", "zgc"] as Collector[]).map((c) => (
                  <button key={c} aria-pressed={cfg.collector === c} onClick={() => setRestartKnob({ collector: c })}>
                    {COLLECTOR_NAME[c]}
                  </button>
                ))}
              </div>
            </div>
            {cfg.collector === "g1" && (
              <Knob label="Pause goal (restarts)" value={cfg.pauseGoal ?? 200} min={10} max={500} step={10} unit=" ms" hint={`-XX:MaxGCPauseMillis. G1 resizes Eden to meet it: now ${m.edenMB.toFixed(0)} MB.`} onChange={(v) => setRestartKnob({ pauseGoal: v })} />
            )}
            <Knob label="Heap size (restarts)" value={cfg.heapMB} min={64} max={1024} step={32} unit=" MB" hint="Young gen gets a third: Eden plus two survivor spaces." onChange={(v) => setRestartKnob({ heapMB: v })} />
            <Knob label="Allocation rate" value={cfg.allocRate} min={10} max={300} step={10} unit=" MB/s" onChange={(v) => setLiveKnob({ allocRate: v })} />
            <Knob label="Lives a few seconds" value={cfg.mediumPct} min={0} max={40} step={1} unit="%" hint="Sessions, buffers, caches with a TTL." onChange={(v) => setLiveKnob({ mediumPct: v })} />
            <Knob label="Never dies (leak)" value={cfg.leakPct} min={0} max={10} step={0.5} unit="%" onChange={(v) => setLiveKnob({ leakPct: v })} />
            <Knob label="Tenuring threshold" value={cfg.tenuring} min={1} max={15} step={1} unit=" GCs" hint="Minor GCs survived before promotion to old gen." onChange={(v) => setLiveKnob({ tenuring: v })} />
          </div>

          <div className="card" style={{ padding: 14 }}>
            <p className="panel-title"><span>GC log</span><span>newest first</span></p>
            <div className="events">
              {[...view.events].slice(-30).reverse().map((e, i) => (
                <div key={`${e.t}-${i}`}>
                  <span>{e.t.toFixed(1)}s</span>
                  <span className={BAD.has(e.kind) ? "full" : undefined}>{e.kind}</span>
                  <span>{e.kind === "mark" ? "concurrent marking started, no pause" : `${e.pauseMs.toFixed(e.pauseMs < 1 ? 2 : 1)} ms · freed ${e.freedMB.toFixed(0)} MB${e.promotedMB > 0.05 ? ` · promoted ${e.promotedMB.toFixed(1)}` : ""}`}</span>
                </div>
              ))}
              {view.events.length === 0 && <span className="muted">No collections yet.</span>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
