import type { Metadata } from "next";
import HeapSandbox from "../../components/HeapSandbox";

export const metadata: Metadata = {
  title: "Heap sandbox · Inside the JVM",
  description: "Turn the knobs on a simulated generational heap and watch the garbage collector respond.",
};

export default function SandboxPage() {
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Sandbox</div>
        <h1>Break a heap</h1>
        <p className="lede">
          A generational heap, running live. New objects land in Eden. A minor GC copies the survivors across, and objects
          that keep surviving get promoted to the old generation. When that fills up, the collector you picked has to deal with it. Pick a
          scenario, switch collectors, turn the knobs, and find where it breaks.
        </p>
      </section>
      <section className="wrap">
        <HeapSandbox />

        <div className="prose" style={{ marginTop: 40 }}>
          <h2>Model limits</h2>
          <p>
            This is a teaching model, not HotSpot. Objects are grouped into batches every 50 ms instead of tracked one by one,
            and pause times are estimated from how much live data each collection has to copy or compact. Real pause times
            depend on your hardware, object graph and JVM version.
          </p>
          <ul>
            <li><strong>Serial and Parallel</strong> are modelled as described: stop-the-world copying for the young generation, stop-the-world compaction for a full GC.</li>
            <li><strong>G1</strong> starts concurrent marking when the heap is 45% full, follows it with a short remark pause and then mixed collections, and resizes Eden to meet its pause goal. Its regions are not drawn: the picture still shows a classic eden, survivor and old layout.</li>
            <li><strong>ZGC</strong> is modelled as generational ZGC (JDK 21 with <code>-XX:+ZGenerational</code>, the only mode from JDK 24). Its work runs on a quarter of the CPU alongside the application, with sub-millisecond pauses, and an allocation stall when it falls behind.</li>
            <li>G1 and ZGC also pay a small constant cost for their barriers, the extra code around every reference write or read: 2% and 4% here. Real costs vary by workload.</li>
          </ul>
          <p>
            The shapes are real, though: collections get cheaper when objects die young, survivor overflow promotes data too
            early, concurrent collectors trade CPU for short pauses, and a leak always ends in an{" "}
            <code>OutOfMemoryError</code>, whichever collector you choose. Chapters <a href="/learn/gc-basics/">8</a>,{" "}
            <a href="/learn/generational-gc/">9</a> and <a href="/learn/modern-collectors/">10</a> explain what you are seeing.
          </p>
        </div>
      </section>
    </>
  );
}
