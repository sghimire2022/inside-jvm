"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import examplesJson from "../lib/jvm/examples.json";
import { lineForPc, localName, OPCODE_DOCS, opcodeFamily, runExample } from "../lib/jvm/interpreter";
import type { Example, Frame, Instruction, MethodInfo, Snapshot, Value } from "../lib/jvm/types";
import { FloorText, IsoBox, iso, WallText } from "./iso";

const EXAMPLES = examplesJson as Example[];
const U = 46; // pixels per grid unit
const SLAB = 0.45; // frame slab thickness
const LEVEL = 0.62; // vertical distance between stacked frames
const CUBE = 0.7;
const CUBE_GAP = 0.78;
const DEPTH = 2.4; // platform depth in grid units
const MAX_LEVELS = 6; // frames drawn before "+ n more"

/** A fixed viewBox per example, so the camera never jumps as frames come and go. */
function computeViewBox(width: number, maxStack: number, maxDepth: number): string {
  const levels = Math.min(maxDepth, MAX_LEVELS);
  const zMin = -(levels - 1) * LEVEL - SLAB;
  const zMax = maxStack * CUBE_GAP + 1.1;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const x of [-0.5, width - 0.5]) for (const y of [-0.5, DEPTH - 0.5]) for (const z of [zMin, zMax]) {
    const [px, py] = iso(x, y, z, U);
    xs.push(px);
    ys.push(py);
  }
  const pad = 12;
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const w = Math.max(...xs) - Math.min(...xs) + 2 * pad + 70;
  const h = Math.max(...ys) - Math.min(...ys) + 2 * pad + (maxDepth > MAX_LEVELS ? 20 : 0);
  return `${minX.toFixed(0)} ${minY.toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}`;
}

const COLORS = {
  slab: "#efe3d3",
  slabWaiting: "#e4d6c4",
  tile: "#fbf6ef",
  int: "#f2b47e",
  ref: "#8fc1b8",
  ghost: "#f7d3b3",
};

// ---------- formatting helpers ----------

function typeName(t: string): string {
  switch (t) {
    case "I": return "int";
    case "V": return "void";
    case "[Ljava/lang/String;": return "String[]";
    default: return t;
  }
}

function signature(m: MethodInfo): string {
  const params = m.descriptor.slice(1, m.descriptor.indexOf(")"));
  const ret = m.descriptor.slice(m.descriptor.indexOf(")") + 1);
  const types = params.match(/\[?L[^;]+;|\[?[IJFDZBCS]/g) ?? [];
  const names = types.map((t, i) => `${typeName(t)} ${localName(m, i, 0) ?? `arg${i}`}`);
  const mods = m.name === "main" ? "public static" : "static";
  return `${mods} ${typeName(ret)} ${m.name}(${names.join(", ")})`;
}

function shortRef(ref?: string): string | undefined {
  if (!ref) return undefined;
  if (ref.includes("System.out")) return "System.out";
  if (ref.includes("println:(I)V")) return "println(int)";
  const m = ref.match(/Method (?:[\w/$]+\.)?([\w$]+):/);
  return m ? `${m[1]}(…)` : ref;
}

function argText(ins: Instruction): string {
  if (!ins.args) return "";
  if (ins.ref) return shortRef(ins.ref) ?? "";
  if (ins.op === "iinc") return `slot ${ins.args[0]}, +${ins.args[1]}`;
  if (ins.op.startsWith("if") || ins.op === "goto") return `→ ${ins.args[0]}`;
  return ins.args.join(" ");
}

function valueLabel(v: Value): string {
  return v.kind === "int" ? String(v.v) : v.label === "System.out" ? "out" : v.label === "String[]" ? "args" : v.label;
}

// ---------- the isometric scene ----------

function Cube({ v, x, y, z, fresh }: { v: Value; x: number; y: number; z: number; fresh: boolean }) {
  return (
    <g className={fresh ? "anim-drop" : undefined}>
      <IsoBox
        x={x}
        y={y}
        z={z}
        w={CUBE}
        d={CUBE}
        h={CUBE}
        unit={U}
        color={v.kind === "int" ? COLORS.int : COLORS.ref}
        label={valueLabel(v)}
        labelSize={v.kind === "int" ? 15 : 12}
      />
    </g>
  );
}

function Scene({ snap, prev, methods, width, viewBox }: { snap: Snapshot; prev?: Snapshot; methods: Map<string, MethodInfo>; width: number; viewBox: string }) {
  const frames = snap.frames;
  const top = frames[frames.length - 1] as Frame | undefined;
  const prevIds = useMemo(() => {
    const s = new Set<number>();
    prev?.frames.forEach((f) => {
      f.stack.forEach((v) => s.add(v.id));
      f.locals.forEach((v) => v && s.add(v.id));
    });
    return s;
  }, [prev]);
  const prevFrameIds = useMemo(() => new Set(prev?.frames.map((f) => f.id) ?? []), [prev]);

  // Values that were on the top frame's stack a moment ago and are gone now.
  const ghosts = useMemo(() => {
    if (!prev || !top) return [];
    const pf = prev.frames[prev.frames.length - 1];
    if (!pf || pf.id !== top.id) return [];
    const now = new Set(top.stack.map((v) => v.id));
    return pf.stack.map((v, i) => ({ v, i })).filter(({ v }) => !now.has(v.id));
  }, [prev, top]);

  const stackX = width - 2.1;
  const depth = DEPTH;
  const visible = frames.slice(-MAX_LEVELS); // the 6 most recent frames
  const hidden = frames.length - visible.length;

  return (
    <svg viewBox={viewBox} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Isometric view of the call stack, local variables and operand stack">
      {/* Frames below the top one, sunk under it like layers of a cake. */}
      {visible.map((f, idx) => {
        const level = visible.length - 1 - idx; // 0 = top (running)
        const z = -level * LEVEL;
        const m = methods.get(f.method)!;
        const running = level === 0 && !snap.done;
        const isNew = !prevFrameIds.has(f.id);
        const locals = m.locals.filter((l) => l.slot < m.maxLocals);
        const summary = Array.from({ length: m.maxLocals }, (_, slot) => {
          const name = locals.find((l) => l.slot === slot)?.name ?? `s${slot}`;
          const v = f.locals[slot];
          return name === "args" ? null : `${name}=${v ? valueLabel(v) : "·"}`;
        })
          .filter(Boolean)
          .join("  ");
        return (
          <g key={f.id} className={isNew && idx === visible.length - 1 ? "anim-slab" : undefined}>
            <IsoBox
              x={-0.5}
              y={-0.5}
              z={z - SLAB}
              w={width}
              d={depth}
              h={SLAB}
              unit={U}
              color={running ? COLORS.slab : COLORS.slabWaiting}
              stroke={running ? "#2b2420" : "#8d7e70"}
            />
            <WallText x={-0.3} y={depth - 0.5} z={z - SLAB / 2} unit={U} size={12} anchor="start" color={running ? "#2b2420" : "#6d5e52"}>
              {f.method}() {level === 0 ? (snap.done ? "· finished" : "· running") : `· waiting${summary ? " · " + summary : ""}`}
            </WallText>
          </g>
        );
      })}
      {hidden > 0 && (
        <text x={iso(-0.5, DEPTH - 0.5, -MAX_LEVELS * LEVEL, U)[0]} y={iso(-0.5, DEPTH - 0.5, -MAX_LEVELS * LEVEL, U)[1] + 14} fontSize={11} fill="#7a6a5d">
          + {hidden} more frame{hidden === 1 ? "" : "s"} below
        </text>
      )}

      {/* Contents of the running frame. */}
      {top && !snap.done && (() => {
        const m = methods.get(top.method)!;
        return (
          <g key={`contents-${top.id}`}>
            {Array.from({ length: m.maxLocals }, (_, slot) => {
              const v = top.locals[slot];
              const name = localName(m, slot, top.pc) ?? m.locals.find((l) => l.slot === slot)?.name;
              return (
                <g key={`tile-${slot}`}>
                  <IsoBox x={slot} y={0} z={0} w={0.9} d={0.9} h={0.04} unit={U} color={COLORS.tile} stroke="#b9ab9b" />
                  <FloorText x={slot + 0.45} y={1.2} unit={U} size={13} color="#2b2420">
                    {name ?? "—"}
                  </FloorText>
                  <FloorText x={slot + 0.45} y={1.55} unit={U} size={9} color="#9c8d80" weight={500}>
                    slot {slot}
                  </FloorText>
                  {v && <Cube key={v.id} v={v} x={slot + 0.1} y={0.1} z={0.04} fresh={!prevIds.has(v.id)} />}
                </g>
              );
            })}
            {/* Operand stack: a dashed outline shows max_stack, computed by javac. */}
            <MaxStackOutline x={stackX} y={0.1} levels={m.maxStack} />
            {top.stack.map((v, i) => (
              <Cube key={v.id} v={v} x={stackX} y={0.1} z={0.04 + i * CUBE_GAP} fresh={!prevIds.has(v.id)} />
            ))}
            {ghosts.map(({ v, i }) => (
              <g key={`ghost-${v.id}-${snap.executed?.pc}`} className="anim-away">
                <IsoBox x={stackX} y={0.1} z={0.04 + i * CUBE_GAP} w={CUBE} d={CUBE} h={CUBE} unit={U} color={COLORS.ghost} stroke="#b9ab9b" label={valueLabel(v)} labelSize={14} labelColor="#9c8d80" />
              </g>
            ))}
            <FloorText x={stackX + CUBE / 2} y={1.2} unit={U} size={11} color="#2b2420">
              operand
            </FloorText>
            <FloorText x={stackX + CUBE / 2} y={1.55} unit={U} size={11} color="#2b2420">
              stack
            </FloorText>

          </g>
        );
      })()}
    </svg>
  );
}

function MaxStackOutline({ x, y, levels }: { x: number; y: number; levels: number }) {
  const h = levels * CUBE_GAP;
  const P = (a: number, b: number, c: number) => iso(a, b, c, U).map((n) => n.toFixed(1)).join(",");
  const z0 = 0.04;
  const z1 = z0 + h;
  const topFace = [P(x, y, z1), P(x + CUBE, y, z1), P(x + CUBE, y + CUBE, z1), P(x, y + CUBE, z1)].join(" ");
  const [tx, ty] = iso(x + CUBE, y, z1, U);
  return (
    <g stroke="#b9ab9b" strokeDasharray="4 4" fill="none" strokeWidth={1.2}>
      <polygon points={topFace} />
      {[[x, y + CUBE], [x + CUBE, y + CUBE], [x + CUBE, y]].map(([a, b], i) => {
        const [x0, y0] = iso(a, b, z0, U);
        const [x1, y1] = iso(a, b, z1, U);
        return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} />;
      })}
      <text x={tx + 6} y={ty} fontSize={10} fontFamily="var(--mono)" fill="#9c8d80" stroke="none">
        max_stack = {levels}
      </text>
    </g>
  );
}

// ---------- the full machine ----------

export default function StackMachine() {
  const [exampleId, setExampleId] = useState(EXAMPLES[0].id);
  const example = EXAMPLES.find((e) => e.id === exampleId)!;
  const methods = useMemo(() => new Map(example.methods.map((m) => [m.name, m])), [example]);
  const trace = useMemo(() => runExample(example), [example]);
  const width = useMemo(() => Math.max(...example.methods.map((m) => m.maxLocals)) + 2.6, [example]);
  const viewBox = useMemo(() => {
    const maxStack = Math.max(...example.methods.map((m) => m.maxStack));
    const maxDepth = Math.max(...trace.map((t) => t.frames.length));
    return computeViewBox(width, maxStack, maxDepth);
  }, [example, trace, width]);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const rootRef = useRef<HTMLDivElement>(null);

  const snap = trace[step];
  const prev = step > 0 ? trace[step - 1] : undefined;
  const last = trace.length - 1;

  useEffect(() => {
    setStep(0);
    setPlaying(false);
  }, [exampleId]);

  useEffect(() => {
    if (!playing) return;
    if (step >= last) {
      setPlaying(false);
      return;
    }
    const id = setTimeout(() => setStep((s) => Math.min(s + 1, last)), 1100 / speed);
    return () => clearTimeout(id);
  }, [playing, step, last, speed]);

  const go = useCallback((delta: number) => {
    setPlaying(false);
    setStep((s) => Math.max(0, Math.min(last, s + delta)));
  }, [last]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      const el = rootRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return; // only while visible
      if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
      else if (e.key === " ") { e.preventDefault(); setPlaying((p) => (step >= last ? false : !p)); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, step, last]);

  const top = snap.frames[snap.frames.length - 1];
  const nextIns = !snap.done && top ? { method: top.method, pc: top.pc } : undefined;
  const ranMethod = snap.executed ? methods.get(snap.executed.method) : undefined;
  const hlLine = snap.executed && ranMethod ? lineForPc(ranMethod, snap.executed.pc) : nextIns ? lineForPc(methods.get(nextIns.method)!, nextIns.pc) : undefined;
  const family = snap.executed ? opcodeFamily(snap.executed.op) : undefined;

  // main last in the source, but first in the listing reads better.
  const ordered = [...example.methods].sort((a, b) => (a.name === "main" ? -1 : b.name === "main" ? 1 : 0));

  return (
    <div className="machine card" ref={rootRef}>
      <div className="machine-top">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} role="group" aria-label="Choose an example program">
          {EXAMPLES.map((e) => (
            <button key={e.id} className="chip" aria-pressed={e.id === exampleId} onClick={() => setExampleId(e.id)}>
              {e.title}
            </button>
          ))}
        </div>
        <span className="muted" style={{ fontSize: "0.9rem" }}>{example.blurb}</span>
      </div>

      <div className="machine-grid">
        <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <div className="panel">
            <p className="panel-title"><span>{example.className}.java</span><span>source</span></p>
            <pre className="code">
              {example.source.trimEnd().split("\n").map((line, i) => (
                <span key={i} className={`ln${hlLine === i + 1 ? " hl" : ""}`}>
                  <span className="no">{i + 1}</span>
                  {line || " "}
                  {"\n"}
                </span>
              ))}
            </pre>
          </div>
          <div className="panel bytecode">
            <p className="panel-title"><span>bytecode</span><span>javap -c</span></p>
            {ordered.map((m) => (
              <div key={m.name}>
                <div className="bc-method">{signature(m)}</div>
                {m.code.map((ins) => {
                  const ran = snap.executed?.method === m.name && snap.executed.pc === ins.pc;
                  const next = nextIns?.method === m.name && nextIns.pc === ins.pc;
                  return (
                    <div key={ins.pc} className={`bc${ran ? " ran" : ""}${next && !ran ? " next" : ""}`} title={OPCODE_DOCS[opcodeFamily(ins.op)] ?? ins.op}>
                      <span className="pc">{ins.pc}</span>
                      <span>
                        {ins.op} <span className="arg">{argText(ins)}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <div className="scene-col" style={{ display: "flex", flexDirection: "column" }}>
          <div className="scene-wrap" style={{ flex: 1 }}>
            <Scene snap={snap} prev={prev} methods={methods} width={width} viewBox={viewBox} />
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <div className="panel" aria-live="polite">
            <p className="panel-title"><span>what just happened</span><span>step {step} / {last}</span></p>
            <div className="narration">
              {snap.explain}
            </div>
            {family && OPCODE_DOCS[family] && (
              <p className="muted" style={{ fontSize: "0.82rem", margin: "10px 0 0", borderTop: "1px dashed var(--line)", paddingTop: 8 }}>
                <strong className="mono">{family}</strong>: {OPCODE_DOCS[family]}
              </p>
            )}
          </div>
          <div className="panel">
            <p className="panel-title"><span>console</span><span>System.out</span></p>
            <div className="console">
              <div className="prompt">$ java {example.className}</div>
              {snap.console.map((l, i) => <div key={i}>{l}</div>)}
              {snap.done && <div className="prompt">process exited</div>}
            </div>
          </div>
          <div className="panel" style={{ fontSize: "0.85rem" }}>
            <p className="panel-title"><span>legend</span></p>
            <div className="legend" style={{ flexDirection: "column", gap: 6 }}>
              <span><i style={{ background: COLORS.int, border: "1px solid #2b2420" }} /> an int value</span>
              <span><i style={{ background: COLORS.ref, border: "1px solid #2b2420" }} /> an object reference</span>
              <span><i style={{ background: "var(--orange)" }} /> instruction that just ran</span>
              <span><i style={{ border: "1.5px dashed var(--orange)" }} /> instruction that runs next</span>
            </div>
          </div>
        </div>
      </div>

      <div className="controls">
        <button className="icon-btn" onClick={() => go(-last)} disabled={step === 0} aria-label="Back to the start">⏮</button>
        <button className="icon-btn" onClick={() => go(-1)} disabled={step === 0} aria-label="Previous instruction">◀</button>
        <button className="icon-btn primary" onClick={() => (step >= last ? (setStep(0), setPlaying(true)) : setPlaying((p) => !p))} aria-label={playing ? "Pause" : "Play"}>
          {playing ? "❚❚" : step >= last ? "↻" : "▶"}
        </button>
        <button className="icon-btn" onClick={() => go(1)} disabled={step >= last} aria-label="Next instruction">▶|</button>
        <input className="progress" type="range" min={0} max={last} value={step} onChange={(e) => { setPlaying(false); setStep(+e.target.value); }} aria-label="Scrub through the program" />
        <div className="seg" role="group" aria-label="Playback speed">
          {[0.5, 1, 2].map((s) => (
            <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}×</button>
          ))}
        </div>
        <span className="muted" style={{ fontSize: "0.8rem" }}>
          <span className="kbd">←</span> <span className="kbd">→</span> step · <span className="kbd">space</span> play
        </span>
      </div>
    </div>
  );
}
