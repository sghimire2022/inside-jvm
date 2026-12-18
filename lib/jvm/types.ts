// Shapes of the data produced by scripts/build-examples.mjs.

export interface Instruction {
  pc: number;
  op: string;
  args?: (number | string)[];
  /** javap's resolved comment, e.g. "Method fact:(I)I" */
  ref?: string;
}

export interface LocalVar {
  start: number;
  length: number;
  slot: number;
  name: string;
  type: string;
}

export interface MethodInfo {
  name: string;
  descriptor: string;
  maxStack: number;
  maxLocals: number;
  code: Instruction[];
  lines: { line: number; pc: number }[];
  locals: LocalVar[];
}

export interface Example {
  id: string;
  className: string;
  title: string;
  blurb: string;
  source: string;
  methods: MethodInfo[];
}

// ---- Runtime values ----

export type Value =
  | { id: number; kind: "int"; v: number }
  | { id: number; kind: "ref"; label: string };

export interface Frame {
  /** Unique per call, so the UI can animate frames in and out. */
  id: number;
  method: string;
  pc: number;
  locals: (Value | null)[];
  stack: Value[];
}

export type StepKind = "start" | "push" | "pop" | "math" | "store" | "load" | "branch" | "call" | "return" | "print" | "end";

export interface Snapshot {
  frames: Frame[];
  console: string[];
  /** The instruction that produced this snapshot (absent for the first). */
  executed?: { method: string; pc: number; op: string; frameId: number };
  kind: StepKind;
  /** Plain-language account of what just happened. */
  explain: string;
  done: boolean;
}
