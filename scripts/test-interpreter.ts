// Runs every example through the mini interpreter and checks its console
// output against the real JVM (`java`), so the step-through never lies.
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import examples from "../lib/jvm/examples.json";
import { runExample } from "../lib/jvm/interpreter";
import type { Example } from "../lib/jvm/types";

const out = mkdtempSync(join(tmpdir(), "jvm-test-"));
const srcDir = join(__dirname, "../examples/java");
let failed = 0;
for (const ex of examples as Example[]) {
  execFileSync("javac", ["-d", out, join(srcDir, `${ex.className}.java`)], { stdio: "ignore" });
  const real = execFileSync("java", ["-cp", out, ex.className], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n");
  const snaps = runExample(ex);
  const ours = snaps[snaps.length - 1].console;
  const ok = JSON.stringify(real) === JSON.stringify(ours) && snaps[snaps.length - 1].done;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${ex.className}: real=${real.join(",")} ours=${ours.join(",")} steps=${snaps.length}`);
}
process.exit(failed ? 1 : 0);
