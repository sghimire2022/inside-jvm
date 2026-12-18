"use client";

import { useMemo, useState } from "react";
import { layoutArray, layoutObject, PRESETS, TYPE_SIZE, type Block, type FieldSpec, type FieldType, type LayoutOptions } from "../lib/jvm/layout";
import { FloorText, IsoBox, iso } from "./iso";

const KIND_COLOR: Record<Block["kind"], string> = {
  mark: "#e3b04b",
  klass: "#c9a0dc",
  length: "#9cb6d9",
  field: "#f2b47e",
  elements: "#8fc1b8",
  gap: "#efe3d3",
  padding: "#efe3d3",
};
const TYPE_COLOR: Partial<Record<FieldType, string>> = { ref: "#8fc1b8", long: "#e07a3f", double: "#e07a3f" };
const TYPES: FieldType[] = ["boolean", "byte", "char", "short", "int", "float", "long", "double", "ref"];

/** The object as a wall of bytes: one row per 8-byte word, one column per byte. */
function ByteWall({ blocks, size }: { blocks: Block[]; size: number }) {
  const U = 26;
  const rows = size / 8;
  // Split blocks at word boundaries so each piece sits on one row.
  const pieces: (Block & { row: number; col: number; len: number; first: boolean })[] = [];
  for (const b of blocks) {
    let at = b.offset;
    let first = true;
    while (at < b.offset + b.size) {
      const row = Math.floor(at / 8);
      const col = at % 8;
      const len = Math.min(8 - col, b.offset + b.size - at);
      pieces.push({ ...b, row, col, len, first });
      first = false;
      at += len;
    }
  }
  const [minX] = iso(0, rows, 0, U);
  const [maxX] = iso(8, 0, 0, U);
  const [, maxY] = iso(8, rows, 0, U);
  return (
    <svg viewBox={`${minX - 60} ${-50} ${maxX - minX + 120} ${maxY + 80}`} role="img" aria-label="The object's bytes laid out in 8-byte rows">
      <IsoBox x={-0.3} y={-0.3} z={-0.25} w={8.6} d={rows + 0.6} h={0.25} unit={U} color="#efe3d3" />
      {Array.from({ length: 8 }, (_, c) => (
        <FloorText key={c} x={c + 0.5} y={-0.55} unit={U} size={9} color="#9d8f82">+{c}</FloorText>
      ))}
      {Array.from({ length: rows }, (_, r) => (
        <FloorText key={r} x={-0.6} y={r + 0.5} unit={U} size={9} anchor="end" color="#9d8f82">{r * 8}</FloorText>
      ))}
      {pieces.map((p, i) => {
        const empty = p.kind === "gap" || p.kind === "padding";
        const color = p.kind === "field" ? TYPE_COLOR[p.type!] ?? KIND_COLOR.field : KIND_COLOR[p.kind];
        const label = p.first || p.kind === "elements" ? (p.kind === "elements" ? "" : p.label) : "";
        return (
          <IsoBox key={i} x={p.col + 0.06} y={p.row + 0.08} w={p.len - 0.12} d={0.84} h={empty ? 0.02 : 0.42} unit={U}
            color={empty ? "#f6efe6" : color} stroke={empty ? "#c9b9a6" : "#2b2420"} strokeWidth={empty ? 0.8 : 1.1}
            label={p.len >= 2 || label.length <= 2 ? (label.length > p.len * 3 ? label.slice(0, Math.max(1, p.len * 3 - 1)) + "…" : label) : ""}
            labelSize={9.5} flatLabel />
        );
      })}
    </svg>
  );
}

export function LayoutCalculator() {
  const [presetId, setPresetId] = useState("messy");
  const [custom, setCustom] = useState<FieldSpec[] | null>(null);
  const [arrayLen, setArrayLen] = useState<number | null>(null);
  const [opts, setOpts] = useState<LayoutOptions>({ compressedOops: true, compressedClassPointers: true });
  const preset = PRESETS.find((p) => p.id === presetId)!;
  const fields = custom ?? preset.fields;
  const len = arrayLen ?? preset.array?.length ?? 0;

  const layout = useMemo(
    () => (preset.array && !custom ? layoutArray(preset.array.elem, len, opts) : layoutObject(fields ?? [], opts)),
    [preset, custom, fields, len, opts],
  );

  const pick = (id: string) => {
    setPresetId(id);
    setCustom(null);
    setArrayLen(null);
  };
  const editable = !preset.array || custom;
  const edit = (next: FieldSpec[]) => setCustom(next);
  const shown = custom ?? fields ?? [];

  return (
    <div className="card diagram">
      <div className="machine-top">
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {PRESETS.map((p) => (
            <button key={p.id} className="chip" aria-pressed={p.id === presetId && !custom} onClick={() => pick(p.id)}>{p.label}</button>
          ))}
        </div>
      </div>
      <div className="diagram-grid">
        <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <div className="diagram-scene" style={{ minHeight: 300 }}><ByteWall blocks={layout.blocks} size={layout.size} /></div>
          <div className="metrics four">
            <div className="metric"><div className="label">Instance size</div><div className="value">{layout.size}<small>bytes</small></div></div>
            <div className="metric"><div className="label">Header</div><div className="value">{layout.blocks.filter((b) => b.kind === "mark" || b.kind === "klass" || b.kind === "length").reduce((s, b) => s + b.size, 0)}<small>bytes</small></div></div>
            <div className="metric"><div className="label">Your data</div><div className="value">{layout.dataBytes}<small>bytes</small></div></div>
            <div className={`metric${layout.wasted > layout.dataBytes ? " bad" : ""}`}><div className="label">Gaps + padding</div><div className="value">{layout.wasted}<small>bytes</small></div></div>
          </div>
        </div>
        <div className="side">
          <div className="panel">
            <div className="panel-title"><span>{custom ? "Your class" : preset.label}</span>{editable && <span>edit fields</span>}</div>
            {preset.array && !custom ? (
              <div className="knob">
                <label htmlFor="alen">Length</label>
                <output>{len}</output>
                <input id="alen" type="range" min={0} max={16} value={len} onChange={(e) => setArrayLen(+e.target.value)} />
              </div>
            ) : (
              <div className="field-list">
                {shown.map((f, i) => (
                  <div key={i} className="field-row">
                    <select value={f.type} onChange={(e) => edit(shown.map((g, j) => (j === i ? { ...g, type: e.target.value as FieldType } : g)))} aria-label={`Type of ${f.name}`}>
                      {TYPES.map((t) => <option key={t} value={t}>{t === "ref" ? "Object" : t}</option>)}
                    </select>
                    <span className="mono">{f.name}</span>
                    <span className="muted mono" style={{ fontSize: "0.75rem" }}>{f.type === "ref" ? (opts.compressedOops ? 4 : 8) : TYPE_SIZE[f.type]} B</span>
                    <button className="icon-btn" style={{ width: 26, height: 26, fontSize: "0.75rem" }} onClick={() => edit(shown.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>✕</button>
                  </div>
                ))}
                {shown.length < 8 && (
                  <button className="btn small secondary" onClick={() => edit([...shown, { name: `f${shown.length + 1}`, type: "boolean" }])}>+ add field</button>
                )}
              </div>
            )}
            <p className="muted" style={{ margin: "10px 0 0", fontSize: "0.88rem" }}>{custom ? "The JVM sorts fields by size and fills gaps first, whatever order you declare them in." : preset.note}</p>
          </div>
          <div className="panel">
            <div className="panel-title"><span>JVM flags</span></div>
            <label className="toggle"><input type="checkbox" checked={opts.compressedOops} onChange={(e) => setOpts({ ...opts, compressedOops: e.target.checked })} /> <code>UseCompressedOops</code><span className="muted"> references: {opts.compressedOops ? 4 : 8} bytes</span></label>
            <label className="toggle"><input type="checkbox" checked={opts.compressedClassPointers} onChange={(e) => setOpts({ ...opts, compressedClassPointers: e.target.checked })} /> <code>UseCompressedClassPointers</code><span className="muted"> header: {opts.compressedClassPointers ? 12 : 16} bytes</span></label>
          </div>
          <div className="panel">
            <div className="panel-title"><span>JOL-style printout</span></div>
            <pre className="code" style={{ fontSize: "0.72rem" }}>
              {"OFF  SZ  DESCRIPTION\n" +
                layout.blocks.map((b) => `${String(b.offset).padStart(3)} ${String(b.size).padStart(3)}  ${b.kind === "field" ? `${b.type === "ref" ? "Object" : b.type} ${b.label}` : b.kind === "elements" ? `${b.label}` : `(${b.label})`}`).join("\n")}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// The mark word: 64 bits that change meaning with the object's state
// ------------------------------------------------------------------

type LockState = "unlocked" | "thin" | "fat";

export function MarkWord() {
  const [hash, setHash] = useState<number | null>(null);
  const [age, setAge] = useState(0);
  const [lock, setLock] = useState<LockState>("unlocked");
  const [note, setNote] = useState("A fresh object. The lock bits say 01: unlocked. No hash has been computed yet, and it has survived no collections.");

  // Build the 64 bits, most significant first, with a role per bit.
  const bits: { v: number; role: string }[] = [];
  if (lock === "unlocked") {
    for (let i = 0; i < 25; i++) bits.push({ v: 0, role: "unused" });
    const h = hash ?? 0;
    for (let i = 30; i >= 0; i--) bits.push({ v: (h >> i) & 1, role: "hash" });
    bits.push({ v: 0, role: "unused" });
    for (let i = 3; i >= 0; i--) bits.push({ v: (age >> i) & 1, role: "age" });
    bits.push({ v: 0, role: "unused" });
    bits.push({ v: 0, role: "lock" }, { v: 1, role: "lock" });
  } else {
    // A pointer (to a lock record on the owner's stack, or to a monitor), then 2 lock bits.
    const ptr = lock === "thin" ? 0x7f3a_1c40 : 0x5581_2e10;
    for (let i = 61; i >= 0; i--) bits.push({ v: i < 32 ? (ptr >>> i) & 1 : 0, role: "pointer" });
    if (lock === "thin") bits.push({ v: 0, role: "lock" }, { v: 0, role: "lock" });
    else bits.push({ v: 1, role: "lock" }, { v: 0, role: "lock" });
  }
  const lockBits = lock === "unlocked" ? "01" : lock === "thin" ? "00" : "10";

  return (
    <div className="card diagram">
      <div className="markword" aria-label={`Mark word bits, lock state ${lockBits}`}>
        {bits.map((b, i) => (
          <span key={i} className={`bit ${b.role}`} title={b.role}>{b.v}</span>
        ))}
      </div>
      <div className="legend" style={{ margin: "10px 0 14px" }}>
        {lock === "unlocked" ? (
          <>
            <span><i style={{ background: "#e3b04b" }} />identity hash (31 bits)</span>
            <span><i style={{ background: "#8fc1b8" }} />GC age (4 bits)</span>
          </>
        ) : (
          <span><i style={{ background: "#c9a0dc" }} />pointer to {lock === "thin" ? "a lock record on the owning thread's stack" : "an inflated ObjectMonitor"}</span>
        )}
        <span><i style={{ background: "#e07a3f" }} />lock bits: {lockBits}</span>
        <span><i style={{ background: "#efe3d3" }} />unused</span>
      </div>
      <div className="diagram-grid" style={{ gridTemplateColumns: "minmax(0,1fr) 320px" }}>
        <div className="panel" aria-live="polite"><p style={{ margin: 0 }}>{note}</p></div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignContent: "flex-start" }}>
          <button className="btn small" disabled={lock !== "unlocked"} onClick={() => {
            if (hash === null) {
              const h = (Math.floor(Math.random() * 0x7fffffff) || 1) & 0x7fffffff;
              setHash(h);
              setNote(`hashCode() was called for the first time. The JVM picked a random identity hash, ${h}, and stored it in the header so it never changes. Calling it again just reads these bits.`);
            } else setNote("The hash is already stored, so hashCode() just reads it back. That stability is the whole point.");
          }}>o.hashCode()</button>
          <button className="btn small" disabled={lock !== "unlocked" || age >= 15} onClick={() => {
            const a = Math.min(15, age + 1);
            setAge(a);
            setNote(a >= 15 ? "Age 15, the largest number 4 bits can hold. This is why -XX:MaxTenuringThreshold can't go above 15: by now the collector has promoted the object to the old generation." : `The object survived a young collection, so its age went up to ${a}. Collectors use the age to decide when to promote it (chapter 9).`);
          }}>survive a GC</button>
          <button className="btn small" disabled={lock !== "unlocked"} onClick={() => {
            setLock("thin");
            setNote("synchronized (o): with no competition, the thread copies the header into a lock record on its own stack and swaps in a pointer to it with one compare-and-swap. Lock bits 00. The hash and age are safe in the copy.");
          }}>synchronized (o)</button>
          <button className="btn small" disabled={lock !== "thin"} onClick={() => {
            setLock("fat");
            setNote("A second thread wants the lock. The JVM inflates it into a full ObjectMonitor, with a queue of waiting threads, and the header now points at that. Lock bits 10.");
          }}>another thread waits</button>
          <button className="btn small secondary" disabled={lock === "unlocked"} onClick={() => {
            setLock("unlocked");
            setNote("The lock is released and the original header, hash and age included, is put back. Lock bits 01 again.");
          }}>release</button>
          <button className="btn small secondary" onClick={() => {
            setHash(null); setAge(0); setLock("unlocked");
            setNote("A fresh object. The lock bits say 01: unlocked. No hash has been computed yet, and it has survived no collections.");
          }}>reset</button>
        </div>
      </div>
    </div>
  );
}
