// A tiny JVM interpreter: enough of the instruction set to run the course's
// examples exactly as javac compiled them. It records a snapshot after every
// instruction, so the UI can step forwards and backwards freely.

import type { Example, Frame, Instruction, MethodInfo, Snapshot, StepKind, Value } from "./types";

export const OPCODE_DOCS: Record<string, string> = {
  iconst: "Push a small int constant (-1 to 5) baked into the opcode itself.",
  bipush: "Push a byte-sized int constant stored right after the opcode.",
  sipush: "Push a short-sized int constant stored right after the opcode.",
  iload: "Copy an int from a local variable slot onto the operand stack.",
  istore: "Pop an int off the operand stack into a local variable slot.",
  iadd: "Pop two ints, push their sum.",
  isub: "Pop two ints, push the first minus the second.",
  imul: "Pop two ints, push their product.",
  idiv: "Pop two ints, push the first divided by the second.",
  irem: "Pop two ints, push the remainder.",
  iinc: "Add a constant directly to a local variable. The operand stack isn't touched.",
  if_icmp: "Pop two ints and compare them; jump if the condition holds.",
  if: "Pop one int and compare it with zero; jump if the condition holds.",
  goto: "Jump unconditionally to another instruction.",
  getstatic: "Push the value of a static field, here System.out.",
  invokestatic: "Call a static method: pop its arguments into a fresh frame.",
  invokevirtual: "Call an instance method on an object reference.",
  ireturn: "Pop an int, destroy this frame, push the int onto the caller's stack.",
  return: "Destroy this frame and return to the caller with no value.",
  dup: "Duplicate the value on top of the stack.",
  pop: "Throw away the value on top of the stack.",
};

/** Map a concrete opcode like iload_2 or if_icmpgt onto its OPCODE_DOCS key. */
export function opcodeFamily(op: string): string {
  if (op.startsWith("iconst")) return "iconst";
  if (op.startsWith("iload")) return "iload";
  if (op.startsWith("istore")) return "istore";
  if (op.startsWith("if_icmp")) return "if_icmp";
  if (/^if(eq|ne|lt|ge|gt|le)$/.test(op)) return "if";
  return op;
}

const COND: Record<string, { sym: string; test: (a: number, b: number) => boolean }> = {
  eq: { sym: "==", test: (a, b) => a === b },
  ne: { sym: "!=", test: (a, b) => a !== b },
  lt: { sym: "<", test: (a, b) => a < b },
  ge: { sym: ">=", test: (a, b) => a >= b },
  gt: { sym: ">", test: (a, b) => a > b },
  le: { sym: "<=", test: (a, b) => a <= b },
};

const MAX_STEPS = 5000;

export class JvmError extends Error {}

export function localName(method: MethodInfo, slot: number, pc: number): string | undefined {
  // Prefer a variable whose scope covers pc; fall back to any name for the slot.
  const inScope = method.locals.find((l) => l.slot === slot && pc >= l.start && pc < l.start + l.length);
  return (inScope ?? method.locals.find((l) => l.slot === slot))?.name;
}

export function lineForPc(method: MethodInfo, pc: number): number | undefined {
  let line: number | undefined;
  for (const entry of method.lines) if (entry.pc <= pc) line = entry.line;
  return line;
}

function show(v: Value): string {
  return v.kind === "int" ? String(v.v) : v.label;
}

function countIntArgs(descriptor: string): number {
  const params = descriptor.slice(1, descriptor.indexOf(")"));
  // The examples only pass ints; anything else would be rejected below.
  if (/[^I]/.test(params)) throw new JvmError(`Unsupported parameter types in ${descriptor}`);
  return params.length;
}

export function runExample(example: Example): Snapshot[] {
  const methods = new Map(example.methods.map((m) => [m.name, m]));
  const main = methods.get("main");
  if (!main) throw new JvmError("No main method");

  let nextId = 1;
  const int = (v: number): Value => ({ id: nextId++, kind: "int", v: v | 0 });
  const ref = (label: string): Value => ({ id: nextId++, kind: "ref", label });

  const frames: Frame[] = [];
  const consoleOut: string[] = [];
  const snaps: Snapshot[] = [];

  const newFrame = (m: MethodInfo, args: Value[]): Frame => {
    const locals: (Value | null)[] = Array.from({ length: m.maxLocals }, () => null);
    args.forEach((a, i) => (locals[i] = a));
    return { id: nextId++, method: m.name, pc: 0, locals, stack: [] };
  };

  const record = (kind: StepKind, explain: string, executed?: Snapshot["executed"], done = false) => {
    snaps.push({
      frames: frames.map((f) => ({ ...f, locals: [...f.locals], stack: [...f.stack] })),
      console: [...consoleOut],
      executed,
      kind,
      explain,
      done,
    });
  };

  frames.push(newFrame(main, [ref("String[]")]));
  record(
    "start",
    `The JVM finds ${example.className}.main and creates its first frame: an empty operand stack and ${main.maxLocals} local variable slot${main.maxLocals === 1 ? "" : "s"}. Slot 0 holds args.`,
  );

  let steps = 0;
  while (frames.length) {
    if (++steps > MAX_STEPS) throw new JvmError("Too many steps");
    const frame = frames[frames.length - 1];
    const method = methods.get(frame.method)!;
    const idx = method.code.findIndex((c) => c.pc === frame.pc);
    if (idx < 0) throw new JvmError(`No instruction at pc ${frame.pc} in ${frame.method}`);
    const ins: Instruction = method.code[idx];
    const nextPc = idx + 1 < method.code.length ? method.code[idx + 1].pc : -1;
    const executed = { method: frame.method, pc: ins.pc, op: ins.op, frameId: frame.id };
    const op = ins.op;
    const pop = (): Value => {
      const v = frame.stack.pop();
      if (!v) throw new JvmError(`Stack underflow at ${frame.method}:${ins.pc}`);
      return v;
    };
    const popInt = (): number => {
      const v = pop();
      if (v.kind !== "int") throw new JvmError(`Expected int at ${frame.method}:${ins.pc}`);
      return v.v;
    };
    const varName = (slot: number) => {
      const n = localName(method, slot, ins.pc);
      return n ? `slot ${slot} (${n})` : `slot ${slot}`;
    };
    let m: RegExpMatchArray | null;

    if ((m = op.match(/^iconst_(m1|\d)$/))) {
      const v = m[1] === "m1" ? -1 : +m[1];
      frame.stack.push(int(v));
      frame.pc = nextPc;
      record("push", `${op} pushes the constant ${v}. Tiny constants are baked into the opcode, so there's nothing to read.`, executed);
    } else if (op === "bipush" || op === "sipush") {
      const v = Number(ins.args![0]);
      frame.stack.push(int(v));
      frame.pc = nextPc;
      record("push", `${op} pushes ${v}, which is stored in the bytes right after the opcode.`, executed);
    } else if ((m = op.match(/^iload(?:_(\d))?$/))) {
      const slot = m[1] !== undefined ? +m[1] : Number(ins.args![0]);
      const v = frame.locals[slot];
      if (!v || v.kind !== "int") throw new JvmError(`Uninitialised local ${slot}`);
      frame.stack.push(int(v.v));
      frame.pc = nextPc;
      record("load", `${op} copies ${v.v} from ${varName(slot)} onto the operand stack. The local keeps its value.`, executed);
    } else if ((m = op.match(/^istore(?:_(\d))?$/))) {
      const slot = m[1] !== undefined ? +m[1] : Number(ins.args![0]);
      const v = popInt();
      frame.locals[slot] = int(v);
      frame.pc = nextPc;
      record("store", `${op} pops ${v} and stores it in ${varName(slot)}.`, executed);
    } else if ((m = op.match(/^i(add|sub|mul|div|rem)$/))) {
      const b = popInt();
      const a = popInt();
      let r: number;
      let sym: string;
      switch (m[1]) {
        case "add": r = a + b; sym = "+"; break;
        case "sub": r = a - b; sym = "−"; break;
        case "mul": r = Math.imul(a, b); sym = "×"; break;
        case "div":
          if (b === 0) throw new JvmError("ArithmeticException: / by zero");
          r = Math.trunc(a / b); sym = "÷"; break;
        default:
          if (b === 0) throw new JvmError("ArithmeticException: / by zero");
          r = a % b; sym = "mod"; break;
      }
      frame.stack.push(int(r));
      frame.pc = nextPc;
      record("math", `${op} pops ${b} and ${a}, computes ${a} ${sym} ${b}, and pushes ${r | 0}. Operands come from the stack, so the instruction needs no addresses.`, executed);
    } else if (op === "iinc") {
      const slot = Number(ins.args![0]);
      const delta = Number(ins.args![1]);
      const cur = frame.locals[slot];
      if (!cur || cur.kind !== "int") throw new JvmError(`Uninitialised local ${slot}`);
      frame.locals[slot] = int(cur.v + delta);
      frame.pc = nextPc;
      record("store", `iinc adds ${delta} to ${varName(slot)} in place: ${cur.v} → ${cur.v + delta}. This is i++, and it never touches the operand stack.`, executed);
    } else if ((m = op.match(/^if_icmp(eq|ne|lt|ge|gt|le)$/))) {
      const b = popInt();
      const a = popInt();
      const c = COND[m[1]];
      const taken = c.test(a, b);
      const target = Number(ins.args![0]);
      frame.pc = taken ? target : nextPc;
      record(
        "branch",
        `${op} pops ${b} and ${a} and checks ${a} ${c.sym} ${b}. That's ${taken ? "true, so it jumps" : "false, so it falls through"} to instruction ${frame.pc}.`,
        executed,
      );
    } else if ((m = op.match(/^if(eq|ne|lt|ge|gt|le)$/))) {
      const a = popInt();
      const c = COND[m[1]];
      const taken = c.test(a, 0);
      frame.pc = taken ? Number(ins.args![0]) : nextPc;
      record("branch", `${op} pops ${a} and checks ${a} ${c.sym} 0. That's ${taken ? "true, so it jumps" : "false, so it falls through"} to instruction ${frame.pc}.`, executed);
    } else if (op === "goto") {
      frame.pc = Number(ins.args![0]);
      record("branch", `goto jumps back to instruction ${frame.pc}. This is how the loop repeats: there is no loop instruction at all.`, executed);
    } else if (op === "getstatic") {
      if (!ins.ref?.includes("System.out")) throw new JvmError(`Unsupported field ${ins.ref}`);
      frame.stack.push(ref("System.out"));
      frame.pc = nextPc;
      record("push", "getstatic pushes a reference to the PrintStream object in System.out. The call to println comes later; first its arguments must be on the stack.", executed);
    } else if (op === "invokevirtual") {
      if (!ins.ref?.includes("println:(I)V")) throw new JvmError(`Unsupported call ${ins.ref}`);
      const v = popInt();
      pop(); // the PrintStream reference
      consoleOut.push(String(v));
      frame.pc = nextPc;
      record("print", `invokevirtual calls println on System.out. It pops the argument ${v} and the object reference, and ${v} appears on the console.`, executed);
    } else if (op === "invokestatic") {
      const name = ins.ref?.match(/Method (?:[\w/$]+\.)?([\w$]+):(\(.*\).)/);
      const callee = name && methods.get(name[1]);
      if (!callee) throw new JvmError(`Unsupported call ${ins.ref}`);
      const n = countIntArgs(callee.descriptor);
      const args: Value[] = [];
      for (let i = 0; i < n; i++) args.unshift(pop());
      frame.pc = nextPc; // where we'll resume after the call
      frames.push(newFrame(callee, args.map((a) => (a.kind === "int" ? int(a.v) : a))));
      const names = args.map((_, i) => localName(callee, i, 0) ?? `slot ${i}`);
      record(
        "call",
        `invokestatic calls ${callee.name}. It pops ${n} argument${n === 1 ? "" : "s"} (${args.map(show).join(", ")}) and a new frame is pushed on top, with them already in its locals as ${names.join(", ")}. The caller's frame waits underneath.`,
        executed,
      );
    } else if (op === "ireturn") {
      const v = popInt();
      frames.pop();
      const caller = frames[frames.length - 1];
      caller.stack.push(int(v));
      record("return", `ireturn pops ${v}, destroys the ${frame.method} frame with all its locals, and pushes ${v} onto ${caller.method}'s operand stack.`, executed);
    } else if (op === "return") {
      frames.pop();
      if (frames.length) {
        record("return", `return destroys the ${frame.method} frame and goes back to ${frames[frames.length - 1].method}.`, executed);
      } else {
        record("end", "return destroys main's frame. With no frames left on this thread, the program is finished.", executed, true);
      }
    } else if (op === "dup") {
      const v = pop();
      frame.stack.push(v, { ...v, id: nextId++ });
      frame.pc = nextPc;
      record("push", `dup duplicates ${show(v)} on top of the stack.`, executed);
    } else if (op === "pop") {
      const v = pop();
      frame.pc = nextPc;
      record("pop", `pop throws away ${show(v)}.`, executed);
    } else {
      throw new JvmError(`Opcode ${op} isn't supported by this mini interpreter yet`);
    }

    const top = frames[frames.length - 1];
    if (top) {
      const tm = methods.get(top.method)!;
      if (top.stack.length > tm.maxStack) throw new JvmError(`Stack exceeded max_stack in ${top.method}`);
    }
  }
  return snaps;
}
