// Checks that the heap model keeps the shapes the chapters and sandbox promise.
// These are properties of the model, not measurements of HotSpot.
import { HeapSim, SCENARIOS, type Collector } from "../lib/heap/engine";

function run(id: string, collector: Collector, seconds: number) {
  const sc = SCENARIOS.find((s) => s.id === id)!;
  const sim = new HeapSim({ ...sc.config, collector });
  for (let t = 0; t < seconds && !sim.oom; t += 0.05) sim.step(0.05);
  return { sim, m: sim.metrics() };
}

let failed = 0;
const check = (name: string, ok: boolean, detail: string) => {
  console.log(`${ok ? "PASS" : "FAIL"} heap ${name}: ${detail}`);
  if (!ok) failed++;
};

for (const c of ["serial", "parallel", "g1", "zgc"] as Collector[]) {
  const { sim } = run("leak", c, 180);
  check(`leak ends in OOM with ${c}`, sim.oom, `oom at ${sim.t.toFixed(0)} s`);
}
{
  const { m } = run("latency", "zgc", 60);
  check("ZGC pauses stay under 1 ms", m.maxPauseMs < 1, `max ${m.maxPauseMs.toFixed(2)} ms`);
}
{
  const g1 = run("latency", "g1", 60).m;
  const par = run("latency", "parallel", 60).m;
  check("G1 pauses beat Parallel on a big heap", g1.maxPauseMs < par.maxPauseMs, `G1 ${g1.maxPauseMs.toFixed(0)} ms vs Parallel ${par.maxPauseMs.toFixed(0)} ms`);
}
{
  const { sim } = run("sessions", "g1", 60);
  check("G1 mixed GCs avoid full GCs for sessions", sim.fullCount === 0, `${sim.fullCount} full GCs`);
}
{
  const par = run("batch", "parallel", 60).m;
  const zgc = run("batch", "zgc", 60).m;
  check("Parallel out-throughputs ZGC on the batch job", par.throughputPct > zgc.throughputPct, `${par.throughputPct.toFixed(1)}% vs ${zgc.throughputPct.toFixed(1)}%`);
}
{
  const { m } = run("rest", "serial", 60);
  check("REST API: no full GCs, high throughput", m.fullCount === 0 && m.throughputPct > 97, `${m.fullCount} full, ${m.throughputPct.toFixed(1)}%`);
}
process.exit(failed ? 1 : 0);
