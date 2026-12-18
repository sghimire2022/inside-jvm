// Compiles the Java used by chapters 1-3 and 5-7 with the real javac and writes
// lib/jvm/chapter-data.json: the raw bytes of Point.class (for the class file
// explorer) and javap listings of every method (for the bytecode snippets).
// The JSON is committed, so the site itself never needs a JDK.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const srcDir = join(root, "examples/chapters");
const outDir = mkdtempSync(join(tmpdir(), "jvm-chapters-"));
const SOURCES = ["Point", "Config", "Calls"];

// Plain javac (no -g): the class files are what a normal build produces.
execFileSync("javac", ["-d", outDir, ...SOURCES.map((s) => join(srcDir, `${s}.java`))], {
  stdio: ["ignore", "ignore", "inherit"],
});

/** Parses `javap -c -p` into { name, signature, code: [{ pc, op, args, ref }] } per method. */
function parseMethods(text, className) {
  const methods = [];
  let m = null;
  for (const line of text.split("\n")) {
    const header = line.match(/^  ((?:[\w$<>.\[\]]+\s)*([\w$<>.]+)\(.*\));$/) ?? line.match(/^  (static \{\});$/);
    if (header) {
      let name = header[2] ? header[2].split(".").pop() : "<clinit>";
      if (name === className) name = "<init>";
      m = { name, signature: header[1], code: [] };
      methods.push(m);
      continue;
    }
    const r = m && line.match(/^\s+(\d+): (\w+)\s*([^/]*?)\s*(?:\/\/\s*(.*))?$/);
    if (r) {
      const ins = { pc: +r[1], op: r[2] };
      if (r[3]) ins.args = r[3].replace(/,\s+/g, ", ").trim();
      if (r[4]) ins.ref = r[4].trim();
      m.code.push(ins);
    }
  }
  return methods.filter((x) => x.code.length);
}

const javap = (...args) =>
  execFileSync("javap", ["-cp", outDir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

const classes = {};
for (const name of ["Point", "Config", "Calls", "Animal", "Dog", "Cat", "Named"]) {
  classes[name] = { methods: parseMethods(javap("-c", "-p", name), name) };
}
const sources = Object.fromEntries(SOURCES.map((s) => [s, readFileSync(join(srcDir, `${s}.java`), "utf8")]));
const pointClass = readFileSync(join(outDir, "Point.class"));
const pointVerbose = javap("-v", "-p", "Point");
const cpCount = (pointVerbose.match(/^\s+#\d+ = /gm) ?? []).length;
const version = pointVerbose.match(/major version: (\d+)/)[1];

const data = {
  javac: execFileSync("javac", ["-version"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(),
  sources,
  pointClass: { base64: pointClass.toString("base64"), size: pointClass.length, javapConstants: cpCount, major: +version },
  classes,
};
writeFileSync(join(root, "lib/jvm/chapter-data.json"), JSON.stringify(data, null, 1) + "\n");
console.log(`Wrote chapter-data.json: Point.class ${pointClass.length} bytes, ${cpCount} constants, major ${version}`);
