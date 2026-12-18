"use client";

import { useMemo, useState } from "react";
import data from "../lib/jvm/chapter-data.json";
import { decodeBase64, hex, parseClassFile, regionAt, SECTIONS, type SectionId } from "../lib/jvm/classfile";
import { IsoBox, iso, shade } from "./iso";
import { StepControls, useStepper } from "./Stepper";

const COLOR: Record<SectionId, string> = Object.fromEntries(SECTIONS.map((s) => [s.id, s.color])) as Record<SectionId, string>;

/** The class file drawn as a stack of slabs, one per section, thickness by byte count. */
function Layers({ sizes, active, onPick }: { sizes: Record<SectionId, number>; active: SectionId; onPick: (s: SectionId) => void }) {
  const U = 30;
  const total = Object.values(sizes).reduce((a, b) => a + b, 0);
  let z = 0;
  const slabs = SECTIONS.map((s) => {
    const h = Math.max(0.16, (sizes[s.id] / total) * 5);
    const slab = { ...s, z, h };
    z += h;
    return slab;
  });
  const [lx] = iso(4.2, 0, 0, U);
  return (
    <svg viewBox="-105 -205 345 300" role="img" aria-label="The class file drawn as stacked layers, one per section">
      <IsoBox x={-0.3} y={-0.3} z={-0.2} w={3.6} d={3.6} h={0.2} unit={U} color="#efe3d3" />
      {slabs.map((s) => {
        const on = s.id === active;
        return (
          <g key={s.id} onClick={() => onPick(s.id)} style={{ cursor: "pointer" }} transform={on ? "translate(-10 0)" : undefined}>
            <IsoBox x={0} y={0} z={s.z} w={3} d={3} h={s.h} unit={U} color={on ? s.color : shade(s.color, 0.35)} strokeWidth={on ? 1.8 : 1} />
          </g>
        );
      })}
      {(() => {
        // Spread labels apart so thin sections don't overlap, with a leader line to their slab.
        const anchors = slabs.map((s) => iso(3, 0, s.z + s.h / 2, U));
        const ys: number[] = [];
        anchors.forEach(([, y], i) => ys.push(i === 0 ? y : Math.min(y, ys[i - 1] - 13)));
        return slabs.map((s, i) => {
          const on = s.id === active;
          const [ax, ay] = anchors[i];
          return (
            <g key={s.id} style={{ cursor: "pointer" }} onClick={() => onPick(s.id)}>
              <polyline points={`${ax + 2},${ay} ${lx + 2},${ys[i]} ${lx + 6},${ys[i]}`} fill="none" stroke={on ? "#2b2420" : "#c9b9a6"} strokeWidth={0.8} />
              <text x={lx + 9} y={ys[i]} fontSize={on ? 11 : 9.5} fontWeight={on ? 700 : 500} fill={on ? "#2b2420" : "#7a6a5d"} dominantBaseline="central">
                {s.title} · {sizes[s.id]} B
              </text>
            </g>
          );
        });
      })()}
    </svg>
  );
}

export default function ClassFileExplorer() {
  const cls = useMemo(() => parseClassFile(decodeBase64(data.pointClass.base64)), []);
  const { bytes, regions } = cls;
  const owner = useMemo(() => {
    const o = new Int32Array(bytes.length).fill(-1);
    regions.forEach((r, i) => { for (let b = r.start; b < r.end; b++) o[b] = i; });
    return o;
  }, [bytes, regions]);
  const sizes = useMemo(() => {
    const s = Object.fromEntries(SECTIONS.map((x) => [x.id, 0])) as Record<SectionId, number>;
    regions.forEach((r) => (s[r.section] += r.end - r.start));
    return s;
  }, [regions]);

  const tour = useStepper(SECTIONS.length, undefined, 2600);
  const section = SECTIONS[tour.step];
  const [pick, setPick] = useState<{ i: number; step: number } | null>(null);
  const picked = pick && pick.step === tour.step ? pick.i : null;
  const [hover, setHover] = useState<number | null>(null);

  const shown = hover ?? picked ?? regions.findIndex((r) => r.section === section.id);
  const region = regions[shown];
  const activeSection = region?.section ?? section.id;

  const pickSection = (id: SectionId) => {
    tour.setStep(SECTIONS.findIndex((s) => s.id === id));
    setPick(null);
  };
  const pickRegion = (i: number) => {
    const step = SECTIONS.findIndex((s) => s.id === regions[i].section);
    setPick({ i, step });
    tour.setStep(step);
  };
  const jumpToConstant = (n: number) => {
    const i = regions.findIndex((r) => r.ref === `cp${n}` && r.section === "pool");
    if (i >= 0) {
      pickRegion(i);
      document.getElementById(`byte-${regions[i].start}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  };

  const constant = region?.section === "pool" && region.ref ? cls.constants[+region.ref.slice(2)] : undefined;
  const pointsTo = region?.ref && region.section !== "pool" ? +region.ref.slice(2) : undefined;
  const rows = Math.ceil(bytes.length / 16);

  return (
    <div className="card diagram" onKeyDown={tour.onKeyDown}>
      <div className="machine-top">
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {SECTIONS.map((s) => (
            <button key={s.id} className="chip" aria-pressed={activeSection === s.id} onClick={() => pickSection(s.id)}>
              <i style={{ width: 10, height: 10, borderRadius: 3, background: s.color, display: "inline-block" }} />
              {s.title}
            </button>
          ))}
        </div>
        <span className="muted" style={{ fontSize: "0.85rem" }}>Point.class · {bytes.length} bytes · {data.javac}</span>
      </div>

      <div className="cf-grid">
        <div className="panel cf-hex" onMouseLeave={() => setHover(null)}>
          <div className="panel-title"><span>Hex dump</span><span>hover a byte</span></div>
          <div className="hex">
            {Array.from({ length: rows }, (_, row) => (
              <div key={row} className="hex-row">
                <span className="off">{hex(row * 16, 4)}</span>
                <span className="bytes">
                  {Array.from({ length: 16 }, (_, col) => {
                    const b = row * 16 + col;
                    if (b >= bytes.length) return <span key={col} className="b empty" />;
                    const ri = owner[b];
                    const r = regions[ri];
                    const inSection = r.section === activeSection;
                    const isShown = ri === shown;
                    return (
                      <span
                        key={col}
                        id={`byte-${b}`}
                        className={`b${isShown ? " on" : ""}${r.start === b ? " first" : ""}`}
                        style={{ background: isShown ? r && COLOR[r.section] : inSection ? shade(COLOR[r.section], 0.45) : shade(COLOR[r.section], 0.8) }}
                        onMouseEnter={() => setHover(ri)}
                        onClick={() => pickRegion(ri)}
                      >
                        {hex(bytes[b], 2)}
                      </span>
                    );
                  })}
                </span>
                <span className="ascii">
                  {Array.from(bytes.slice(row * 16, row * 16 + 16), (c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : "·")).join("")}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="side">
          <div className="diagram-scene" style={{ minHeight: 0 }}>
            <Layers sizes={sizes} active={activeSection} onPick={pickSection} />
          </div>
          <div className="panel" aria-live="polite">
            <div className="panel-title"><span>{SECTIONS.find((s) => s.id === activeSection)?.title}</span><span>bytes {region?.start}–{region ? region.end - 1 : ""}</span></div>
            <p className="step-title">{region?.label}</p>
            <p style={{ margin: "0 0 8px", fontSize: "0.95rem", wordBreak: "break-word" }}>{region?.detail}</p>
            {constant && constant.refs.length > 0 && (
              <p style={{ margin: "0 0 8px", fontSize: "0.88rem" }}>
                Points to{" "}
                {constant.refs.map((r) => (
                  <button key={r} className="chip" style={{ padding: "2px 9px", marginRight: 4 }} onClick={() => jumpToConstant(r)}>#{r}</button>
                ))}
              </p>
            )}
            {pointsTo !== undefined && (
              <p style={{ margin: "0 0 8px", fontSize: "0.88rem" }}>
                Look it up: <button className="chip" style={{ padding: "2px 9px" }} onClick={() => jumpToConstant(pointsTo)}>#{pointsTo}</button>
              </p>
            )}
            <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>{SECTIONS.find((s) => s.id === activeSection)?.blurb}</p>
          </div>
        </div>
      </div>
      <StepControls s={tour} label="section" />
    </div>
  );
}
