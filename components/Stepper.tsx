"use client";

import { useCallback, useEffect, useState, type KeyboardEvent } from "react";

/** Step state for a scrubbable diagram: index, autoplay, and helpers. */
export function useStepper(count: number, resetKey?: unknown, interval = 1600) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = Math.max(0, count - 1);

  useEffect(() => {
    setStep(0);
    setPlaying(false);
  }, [resetKey]);

  useEffect(() => {
    if (!playing) return;
    if (step >= last) {
      setPlaying(false);
      return;
    }
    const id = setTimeout(() => setStep((s) => Math.min(s + 1, last)), interval);
    return () => clearTimeout(id);
  }, [playing, step, last, interval]);

  const go = useCallback((delta: number) => {
    setPlaying(false);
    setStep((s) => Math.max(0, Math.min(last, s + delta)));
  }, [last]);

  const toggle = useCallback(() => {
    if (step >= last) {
      setStep(0);
      setPlaying(true);
    } else setPlaying((p) => !p);
  }, [step, last]);

  /** Arrow keys and space, when focus is inside the diagram. */
  const onKeyDown = useCallback((e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
    else if (e.key === " " && tag !== "BUTTON") { e.preventDefault(); toggle(); }
  }, [go, toggle]);

  // Clamp, so a stepper whose step list just got shorter never reads past the end before the reset effect runs.
  return { step: Math.min(step, last), setStep: (n: number) => { setPlaying(false); setStep(n); }, last, playing, go, toggle, onKeyDown };
}

export function StepControls({ s, label = "step" }: { s: ReturnType<typeof useStepper>; label?: string }) {
  return (
    <div className="controls">
      <button className="icon-btn" onClick={() => s.go(-s.last)} disabled={s.step === 0} aria-label="Back to the start">⏮</button>
      <button className="icon-btn" onClick={() => s.go(-1)} disabled={s.step === 0} aria-label={`Previous ${label}`}>◀</button>
      <button className="icon-btn primary" onClick={s.toggle} aria-label={s.playing ? "Pause" : "Play"}>
        {s.playing ? "❚❚" : "▶"}
      </button>
      <button className="icon-btn" onClick={() => s.go(1)} disabled={s.step >= s.last} aria-label={`Next ${label}`}>▶|</button>
      <input
        className="progress"
        type="range"
        min={0}
        max={s.last}
        value={s.step}
        onChange={(e) => s.setStep(+e.target.value)}
        aria-label={`Scrub to ${label}`}
      />
      <span className="muted mono" style={{ fontSize: "0.85rem" }}>
        {s.step + 1} / {s.last + 1}
      </span>
    </div>
  );
}
