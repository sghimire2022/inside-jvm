import type { Metadata } from "next";
import ChapterNav from "../../../components/ChapterNav";
import { G1Regions, ZgcRelocation } from "../../../components/ModernGc";

export const metadata: Metadata = {
  title: "G1 & ZGC · Inside the JVM",
  description: "How G1 collects a region-based heap within a pause goal, and how ZGC moves objects while the program keeps running.",
};

const COLLECTORS = [
  { name: "Serial", flag: "-XX:+UseSerialGC", pauses: "Long: everything stops, one GC thread", best: "Small heaps, one CPU, containers with tiny limits", since: "The original" },
  { name: "Parallel", flag: "-XX:+UseParallelGC", pauses: "Long, but shorter: everything stops, all cores collect", best: "Batch jobs where total throughput is all that matters", since: "Default up to JDK 8" },
  { name: "G1", flag: "-XX:+UseG1GC", pauses: "Aims for a goal, 200 ms by default; usually tens of ms", best: "Most server applications: a balance of latency and throughput", since: "Default since JDK 9" },
  { name: "ZGC", flag: "-XX:+UseZGC", pauses: "Under a millisecond, whatever the heap size", best: "Latency-sensitive services, very large heaps", since: "Production in JDK 15, generational in JDK 21" },
  { name: "Shenandoah", flag: "-XX:+UseShenandoahGC", pauses: "A few milliseconds or less", best: "Similar goals to ZGC, different design (forwarding pointers)", since: "Production in JDK 15 (not in every vendor's build)" },
];

export default function ModernCollectorsPage() {
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Chapter 10 · G1 &amp; ZGC</div>
        <h1>Collecting without stopping the world</h1>
        <p className="lede">
          A full stop-the-world collection of a 30 GB heap can take seconds. Modern collectors attack that from two
          directions: G1 collects a little at a time, and ZGC does nearly all its work while the program keeps running.
        </p>
      </section>

      <section className="wrap">
        <div className="prose">
          <h2>G1: garbage first</h2>
          <p>
            The classic collectors (chapter 9) have one problem they can&apos;t escape: eventually the old generation must be
            compacted, all of it, in one pause. G1, the default collector since Java 9, avoids ever doing that by splitting
            the heap into many small regions and collecting the old generation in pieces.
          </p>
        </div>

        <G1Regions />

        <div className="prose">
          <p>
            G1 still stops the world to copy objects, but each pause handles only a few regions, chosen so the pause fits
            the goal you set with <code>-XX:MaxGCPauseMillis</code>. If marking can&apos;t keep up with how fast the old
            generation fills, G1 falls back to a full GC, and the logs say so.
          </p>

          <h2>ZGC: move objects while they are in use</h2>
          <p>
            Compacting means moving objects and fixing every pointer to them. Doing that while the program runs sounds
            impossible: what if a thread reads a field mid-move? ZGC solves it with <strong>load barriers</strong>. Every
            time compiled code loads a reference from the heap, it first checks a few metadata bits in the pointer itself.
          </p>
        </div>

        <ZgcRelocation />

        <div className="prose">
          <h2>Nothing is free</h2>
          <p>
            Concurrent collectors move work out of the pauses, they don&apos;t make it disappear. The GC threads compete with your
            application for CPU, the barriers add a few instructions to every reference load or store, and if the application
            allocates faster than the collector can free memory, threads must wait: an <em>allocation stall</em>. Low latency
            costs some throughput. Parallel is still the most efficient collector when nobody is waiting on individual
            requests.
          </p>
          <div className="callout">
            <strong>Try it:</strong> in the <a href="/sandbox/">heap sandbox</a>, pick <em>Low-latency service</em> and compare
            G1 with ZGC. Then pick <em>Batch job</em> and compare Parallel with ZGC on throughput.
          </div>
          <h2>Which one should I use?</h2>
        </div>
        <table className="table">
          <thead><tr><th>Collector</th><th>Pauses</th><th>Best for</th><th>Status</th></tr></thead>
          <tbody>
            {COLLECTORS.map((c) => (
              <tr key={c.name}><td><strong>{c.name}</strong><br /><code>{c.flag}</code></td><td>{c.pauses}</td><td>{c.best}</td><td>{c.since}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="prose">
          <p>
            Start with the default, G1, and measure. Switch only when the GC logs show a problem that another collector&apos;s
            trade-offs fix.
          </p>
          <h2>Try it yourself</h2>
          <p>The same small program on JDK 21, first with G1, showing one full marking cycle:</p>
          <pre className="terminal">{`$ java -XX:+UseG1GC -Xmx256m -Xlog:gc Churn
GC(35) Pause Young (Concurrent Start) (G1 Evacuation Pause) 241M->131M(256M) 1.783ms
GC(36) Concurrent Mark Cycle
GC(36) Pause Remark 159M->101M(250M) 0.643ms
GC(36) Pause Cleanup 124M->124M(250M) 0.105ms
GC(36) Concurrent Mark Cycle 15.432ms
GC(37) Pause Young (Prepare Mixed) (G1 Evacuation Pause) 182M->78M(250M) 1.525ms
GC(38) Pause Young (Mixed) (G1 Evacuation Pause) 216M->81M(250M) 2.170ms`}</pre>
          <p>Then with generational ZGC. Its pauses are measured in microseconds:</p>
          <pre className="terminal">{`$ java -XX:+UseZGC -XX:+ZGenerational -Xmx256m -Xlog:gc*=info Churn | grep Pause
GC(0) Y: Pause Mark Start (Major) 0.014ms
GC(0) Y: Pause Mark End 0.006ms
GC(0) Y: Pause Relocate Start 0.005ms
GC(0) O: Pause Mark End 0.004ms
GC(0) O: Pause Relocate Start 0.008ms`}</pre>
          <p>
            On JDK 23 and later, <code>-XX:+ZGenerational</code> is the default, and from JDK 24 it is the only mode.
          </p>
        </div>

        <ChapterNav n={10} />
      </section>
    </>
  );
}
