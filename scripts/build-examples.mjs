// Compiles every example in examples/java with the real javac, disassembles
// it with javap, and writes lib/jvm/examples.json for the step-through.
// The JSON is committed, so the site itself never needs a JDK.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const srcDir = join(root, "examples/java");
const outDir = mkdtempSync(join(tmpdir(), "jvm-examples-"));

const META = {
  Arithmetic: {
    title: "Arithmetic",
    blurb: "Two locals, one expression. Watch y * 4 happen before the addition.",
  },
  Loop: {
    title: "A for loop",
    blurb: "Loops are just jumps: a compare, a conditional branch and a goto.",
  },
  Max: {
    title: "Calling a method",
    blurb: "Arguments travel on the operand stack into a brand-new frame.",
  },
  Factorial: {
    title: "Recursion",
    blurb: "Every call to fact gets its own frame, its own locals, its own stack.",
  },
};
const ORDER = ["Arithmetic", "Loop", "Max", "Factorial"];

const files = readdirSync(srcDir).filter((f) => f.endsWith(".java"));
execFileSync("javac", ["-g", "-d", outDir, ...files.map((f) => join(srcDir, f))], {
  stdio: ["ignore", "ignore", "inherit"],
});

function parseJavap(text) {
  const methods = [];
  const lines = text.split("\n");
  let m = null;
  let section = null;
  for (const raw of lines) {
    const line = raw.replace(/\r$/, "");
    const header = line.match(/^  (?:[\w$<>\[\]]+\s)*([\w$<>]+)\((.*)\);$/);
    if (header) {
      m = { name: header[1], descriptor: "", maxStack: 0, maxLocals: 0, code: [], lines: [], locals: [] };
      if (m.name === "Arithmetic" || m.name === "Loop" || m.name === "Max" || m.name === "Factorial") {
        m.name = "<init>";
      }
      methods.push(m);
      section = null;
      continue;
    }
    if (!m) continue;
    let r;
    if ((r = line.match(/^\s+descriptor: (.*)$/))) m.descriptor = r[1];
    else if ((r = line.match(/stack=(\d+), locals=(\d+)/))) {
      m.maxStack = +r[1];
      m.maxLocals = +r[2];
      section = "code";
    } else if (/^\s+LineNumberTable:/.test(line)) section = "lines";
    else if (/^\s+LocalVariableTable:/.test(line)) section = "locals";
    else if (/^\s+(StackMapTable|Exceptions|Signature|MethodParameters|RuntimeVisible)/.test(line)) section = null;
    else if (section === "code" && (r = line.match(/^\s+(\d+): (\w+)\s*([^/]*?)\s*(?:\/\/\s*(.*))?$/))) {
      const [, pc, op, args, comment] = r;
      const ins = { pc: +pc, op };
      const parts = args.split(/[\s,]+/).filter(Boolean);
      if (parts.length) ins.args = parts.map((p) => (p.startsWith("#") ? p : Number(p)));
      if (comment) ins.ref = comment.trim();
      m.code.push(ins);
    } else if (section === "lines" && (r = line.match(/line (\d+): (\d+)/))) {
      m.lines.push({ line: +r[1], pc: +r[2] });
    } else if (section === "locals" && (r = line.match(/^\s+(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\S+)/))) {
      m.locals.push({ start: +r[1], length: +r[2], slot: +r[3], name: r[4], type: r[5] });
    }
  }
  return methods;
}

const examples = [];
for (const name of ORDER) {
  const source = readFileSync(join(srcDir, `${name}.java`), "utf8");
  const text = execFileSync("javap", ["-c", "-l", "-p", "-v", "-cp", outDir, name], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const methods = parseJavap(text).filter((x) => x.name !== "<init>" && x.code.length);
  examples.push({ id: name.toLowerCase(), className: name, ...META[name], source, methods });
}

writeFileSync(join(root, "lib/jvm/examples.json"), JSON.stringify(examples, null, 2) + "\n");
console.log(`Wrote ${examples.length} examples:`, examples.map((e) => `${e.className}(${e.methods.map((m) => m.name).join(",")})`).join(" "));
void basename;
