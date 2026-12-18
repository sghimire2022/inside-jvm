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
          that keep surviving get promoted to the old generation. When that fills up, everything stops for a full GC. Pick a
          scenario, turn the knobs, and find where it breaks.
        </p>
      </section>
      <section className="wrap">
        <HeapSandbox />

        <div className="prose" style={{ marginTop: 40 }}>
          <h2>Model limits</h2>
          <p>
            This is a teaching model, not HotSpot. Objects are grouped into batches every 50 ms instead of tracked one by one,
            pause times are estimated from how much live data each collection has to copy or compact, and only the classic
            Serial and Parallel generational collectors are modelled. Real pause times depend on your hardware, object graph
            and JVM version.
          </p>
          <p>
            The shapes are real, though: collections get cheaper when objects die young, survivor overflow promotes data too
            early, and a leak always ends in an <code>OutOfMemoryError</code>, however big the heap is. G1, ZGC and the
            collector chapters arrive in a later milestone.
          </p>
        </div>
      </section>
    </>
  );
}
