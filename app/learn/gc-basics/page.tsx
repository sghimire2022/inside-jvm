import type { Metadata } from "next";
import ChapterNav from "../../../components/ChapterNav";
import GcBasics from "../../../components/GcBasics";

export const metadata: Metadata = {
  title: "Garbage collection basics · Inside the JVM",
  description: "How the JVM finds garbage: GC roots, reachability, tri-colour marking, sweeping and compaction.",
};

const STRATEGIES = [
  { name: "Mark-sweep", how: "Mark the live objects, then free everything else where it lies.", good: "No copying, so it's cheap when most objects survive.", bad: "Leaves the heap fragmented, so allocation needs free lists." },
  { name: "Mark-compact", how: "Mark, then slide the live objects together.", good: "No fragmentation, and allocation stays a pointer bump.", bad: "Moving objects and fixing every reference costs time." },
  { name: "Copying", how: "Copy the live objects into an empty space, then wipe the old one whole.", good: "The cost depends only on the live objects, however much garbage there is.", bad: "Needs a spare empty space to copy into." },
];

export default function GcBasicsPage() {
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Chapter 8 · Garbage collection basics</div>
        <h1>Garbage is whatever you can&apos;t reach</h1>
        <p className="lede">
          Java has <code>new</code> but no <code>delete</code>. Some part of the JVM has to work out which objects are no
          longer needed and take their memory back. It does that without ever asking whether an object is garbage. It asks
          which objects are still reachable.
        </p>
      </section>

      <section className="wrap">
        <div className="prose">
          <h2>Reachability, not reference counts</h2>
          <p>
            An obvious design is to count the references to each object and free it when the count hits zero. Python does
            this. It costs work on every assignment, and it can never free a cycle: two objects pointing at each other keep
            each other&apos;s counts at 1 forever.
          </p>
          <p>
            HotSpot&apos;s collectors trace instead. They start from the <strong>GC roots</strong> and follow every reference. Any
            object they reach is live. Anything they don&apos;t reach is garbage, cycles included, and costs nothing to find,
            because the collector never even looks at it.
          </p>
        </div>

        <GcBasics />

        <div className="prose">
          <h2>What counts as a root</h2>
          <ul>
            <li>Local variables and operand stack slots in every frame of every thread (chapter 4).</li>
            <li>Static fields of every loaded class, which live in each class&apos;s <code>Class</code> object (chapter 3).</li>
            <li>References held by native code through JNI, monitors in use by <code>synchronized</code>, and a few JVM internals.</li>
          </ul>
          <h2>Why the world stops</h2>
          <p>
            While the collector traces, the application could rewrite a reference behind its back: move the only pointer to a
            white object into a black one that has already been scanned. The collector would never see it and would free a live
            object. The simple fix is to stop every application thread at a <strong>safepoint</strong> first. That is the
            &ldquo;stop-the-world pause&rdquo; you see in GC logs. Chapter 10 shows how modern collectors avoid most of it.
          </p>
          <h2>Three ways to reclaim</h2>
        </div>
        <table className="table">
          <thead><tr><th>Strategy</th><th>How</th><th>Good at</th><th>Costs</th></tr></thead>
          <tbody>
            {STRATEGIES.map((s) => (
              <tr key={s.name}><td><strong>{s.name}</strong></td><td>{s.how}</td><td>{s.good}</td><td>{s.bad}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="prose">
          <p>
            Copying looks wasteful, but it has one killer property: garbage is free. If 98% of a space is garbage, copying the
            2% that survives and wiping the rest is far cheaper than sweeping the 98%. Chapter 9 is about exploiting exactly
            that.
          </p>
          <h2>Try it yourself</h2>
          <p>Every collection, logged. This is a real run of a small program that allocates in a loop, on JDK 21:</p>
          <pre className="terminal">{`$ java -XX:+UseParallelGC -Xmx256m -Xlog:gc Churn
[0.003s][info][gc] Using Parallel
[0.054s][info][gc] GC(0) Pause Young (Allocation Failure) 55M->2M(205M) 1.065ms
[0.067s][info][gc] GC(1) Pause Young (Allocation Failure) 56M->4M(219M) 1.121ms
[0.086s][info][gc] GC(2) Pause Young (Allocation Failure) 72M->6M(219M) 1.216ms`}</pre>
          <p>
            Read each line as: heap used before, heap used after, heap size, pause. 55 MB went in, 2 MB came out. Almost all
            of it was garbage, and the collection took about a millisecond.
          </p>
        </div>

        <ChapterNav n={8} />
      </section>
    </>
  );
}
