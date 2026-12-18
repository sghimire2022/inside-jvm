// Checks the class file parser against javap's view of the same bytes.
import data from "../lib/jvm/chapter-data.json";
import { decodeBase64, parseClassFile } from "../lib/jvm/classfile";

const bytes = decodeBase64(data.pointClass.base64);
const pc = parseClassFile(bytes);
const fails: string[] = [];
const expect = (name: string, ok: boolean, got: unknown) => {
  console.log(`${ok ? "PASS" : "FAIL"} classfile ${name}: ${JSON.stringify(got)}`);
  if (!ok) fails.push(name);
};
const constants = pc.constants.filter(Boolean).length;
expect("constant count matches javap -v", constants === data.pointClass.javapConstants, constants);
expect("major version", pc.major === data.pointClass.major, pc.major);
expect("this/super", pc.thisClass === "Point" && pc.superClass === "java/lang/Object", [pc.thisClass, pc.superClass]);
const methods = pc.methods.map((m) => m.name);
const javapMethods = data.classes.Point.methods.map((m) => m.name);
expect("methods match javap", JSON.stringify(methods) === JSON.stringify(javapMethods), methods);
expect("fields", JSON.stringify(pc.fields.map((f) => `${f.name}:${f.descriptor}`)) === '["x:I","y:I"]', pc.fields.map((f) => f.name));
// Bytecode length from javap: last pc + instruction length is unknown, so check last pc < code length.
for (const m of pc.methods) {
  const code = m.attributes.find((a) => a.bytecode)?.bytecode;
  const jm = data.classes.Point.methods.find((x) => x.name === m.name)!;
  const last = jm.code[jm.code.length - 1];
  const len = code ? code.end - code.start : 0;
  expect(`${m.name} bytecode ends with ${last.op}`, !!code && last.pc < len && len - last.pc <= 3, len);
}
// Every byte belongs to exactly one region.
const owner = new Array(bytes.length).fill(0);
for (const r of pc.regions) for (let i = r.start; i < r.end; i++) owner[i]++;
expect("every byte in exactly one region", owner.every((n) => n === 1), owner.filter((n) => n !== 1).length);
if (fails.length) process.exit(1);
