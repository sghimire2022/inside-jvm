// Checks lib/jvm/layout.ts against JOL (Java Object Layout) on the local JDK:
// every preset plus a batch of random classes, under three flag combinations.
// Downloads jol-core from Maven Central on first run.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { layoutArray, layoutObject, PRESETS, type FieldSpec, type FieldType, type LayoutOptions } from "../lib/jvm/layout";

const JOL_URL = "https://repo1.maven.org/maven2/org/openjdk/jol/jol-core/0.17/jol-core-0.17.jar";
const dir = join(tmpdir(), "jvm-layout-test");
mkdirSync(dir, { recursive: true });
const jar = join(dir, "jol-core-0.17.jar");
if (!existsSync(jar)) execFileSync("curl", ["-sSfL", "-o", jar, JOL_URL]);

const JAVA: Record<FieldType, string> = {
  boolean: "boolean", byte: "byte", char: "char", short: "short", int: "int", float: "float", long: "long", double: "double", ref: "Object",
};
const TYPES = Object.keys(JAVA) as FieldType[];

// Deterministic random classes.
let seed = 42;
const rand = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n);
const classes: { name: string; fields: FieldSpec[] }[] = PRESETS.filter((p) => p.fields).map((p) => ({ name: `P_${p.id}`, fields: p.fields! }));
for (let i = 0; i < 40; i++) {
  const n = rand(7);
  classes.push({ name: `R${i}`, fields: Array.from({ length: n }, (_, j) => ({ name: `f${j}`, type: TYPES[rand(TYPES.length)] })) });
}
const arrays = PRESETS.filter((p) => p.array).map((p) => p.array!).concat([{ elem: "long", length: 2 }, { elem: "double", length: 1 }, { elem: "short", length: 5 }]);

const src = `import org.openjdk.jol.info.*;
public class Probe {
${classes.map((c) => `  static class ${c.name} { ${c.fields.map((f) => `${JAVA[f.type]} ${f.name};`).join(" ")} }`).join("\n")}
  public static void main(String[] a) {
    StringBuilder sb = new StringBuilder("{\\"classes\\":{");
    Class<?>[] cs = { ${classes.map((c) => `${c.name}.class`).join(", ")} };
    for (int i = 0; i < cs.length; i++) {
      ClassLayout l = ClassLayout.parseClass(cs[i]);
      sb.append(i > 0 ? "," : "").append("\\"").append(cs[i].getSimpleName()).append("\\":{\\"size\\":").append(l.instanceSize()).append(",\\"fields\\":{");
      int j = 0;
      for (FieldLayout f : l.fields()) sb.append(j++ > 0 ? "," : "").append("\\"").append(f.name()).append("\\":").append(f.offset());
      sb.append("}}");
    }
    sb.append("},\\"arrays\\":[");
    Object[] arrs = { ${arrays.map((x) => `new ${JAVA[x.elem]}[${x.length}]`).join(", ")} };
    for (int i = 0; i < arrs.length; i++) {
      ClassLayout l = ClassLayout.parseInstance(arrs[i]);
      sb.append(i > 0 ? "," : "").append("{\\"size\\":").append(l.instanceSize()).append(",\\"header\\":").append(l.headerSize()).append("}");
    }
    System.out.println(sb.append("]}"));
  }
}
`;
writeFileSync(join(dir, "Probe.java"), src);
execFileSync("javac", ["-cp", jar, "-d", dir, join(dir, "Probe.java")], { stdio: ["ignore", "ignore", "inherit"] });

const MODES: { flags: string[]; opts: LayoutOptions }[] = [
  { flags: [], opts: { compressedOops: true, compressedClassPointers: true } },
  { flags: ["-XX:-UseCompressedOops"], opts: { compressedOops: false, compressedClassPointers: true } },
  { flags: ["-XX:-UseCompressedClassPointers"], opts: { compressedOops: true, compressedClassPointers: false } },
];

let failed = 0;
let checked = 0;
for (const { flags, opts } of MODES) {
  const out = execFileSync("java", [...flags, "-Djol.magicFieldOffset=true", "-cp", `${jar}:${dir}`, "Probe"], {
    encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
  });
  const real = JSON.parse(out.trim().split("\n").pop()!);
  const mode = flags.join(" ") || "default flags";
  for (const c of classes) {
    const ours = layoutObject(c.fields, opts);
    const r = real.classes[c.name];
    const offsets = Object.fromEntries(ours.blocks.filter((b) => b.kind === "field").map((b) => [b.label, b.offset]));
    const ok = r.size === ours.size && c.fields.every((f) => offsets[f.name] === r.fields[f.name]);
    checked++;
    if (!ok) {
      failed++;
      console.log(`FAIL layout ${c.name} (${mode}): JOL ${JSON.stringify(r)} ours size=${ours.size} ${JSON.stringify(offsets)}`);
    }
  }
  arrays.forEach((a, i) => {
    const ours = layoutArray(a.elem, a.length, opts);
    const r = real.arrays[i];
    checked++;
    // JOL's headerSize counts mark + class pointer + length; elements may start later, after alignment.
    const lengthEnd = ours.blocks.find((b) => b.kind === "length")!.offset + 4;
    if (r.size !== ours.size || r.header !== lengthEnd) {
      failed++;
      console.log(`FAIL layout ${a.elem}[${a.length}] (${mode}): JOL ${JSON.stringify(r)} ours size=${ours.size} header=${ours.headerSize}`);
    }
  });
  console.log(`${failed ? "...." : "PASS"} layout ${mode}: ${classes.length} classes, ${arrays.length} arrays`);
}
console.log(`${failed ? "FAIL" : "PASS"} layout: ${checked - failed}/${checked} match JOL`);
process.exit(failed ? 1 : 0);
