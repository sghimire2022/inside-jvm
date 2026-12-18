import type { Metadata } from "next";
import { BumpPointer, TlabSim } from "../../../components/Allocation";
import ChapterNav from "../../../components/ChapterNav";

export const metadata: Metadata = {
  title: "Allocation & TLABs · Inside the JVM",
  description: "Why new is so cheap in Java: bump-pointer allocation and thread-local allocation buffers.",
};

export default function AllocationPage() {
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Chapter 7 · Allocation &amp; TLABs</div>
        <h1>Why <code style={{ fontSize: "0.9em" }}>new</code> is nearly free</h1>
        <p className="lede">
          Old advice said to avoid creating objects in Java because allocation was slow. On a modern JVM, allocating a small
          object takes a handful of machine instructions, often fewer than a call to <code>malloc</code> in C.
        </p>
      </section>

      <section className="wrap">
        <div className="prose">
          <h2>Allocation is a pointer bump</h2>
          <p>
            A C allocator has to search free lists for a hole the right size, because memory is freed in any order. The JVM
            doesn&apos;t, because the garbage collector compacts eden or empties it entirely on every young collection. The free
            space is always one contiguous run, so allocating is just moving a pointer forward.
          </p>
        </div>

        <BumpPointer />

        <div className="prose">
          <h2>The problem with one pointer</h2>
          <p>
            If every thread allocated from one shared top pointer, each <code>new</code> would need an atomic compare-and-swap,
            and with many threads those would collide constantly. So HotSpot gives each thread a{" "}
            <strong>thread-local allocation buffer</strong> (TLAB): a private slice of eden. Inside its TLAB a thread bumps its
            own pointer with ordinary instructions. It only touches the shared pointer when it needs a new slice.
          </p>
          <p>Below, several threads share one eden. Turn TLABs off to see the difference, then add threads.</p>
        </div>

        <TlabSim />

        <div className="prose">
          <h2>What to notice</h2>
          <ul>
            <li>With TLABs on, the shared pointer is touched about once per TLAB instead of once per object, and failed compare-and-swaps almost vanish.</li>
            <li>Bigger TLABs mean even fewer trips to the shared pointer, but more waste when a thread retires one half-used. HotSpot adapts each thread&apos;s TLAB size to balance the two.</li>
            <li>Objects too big for a TLAB are allocated straight from eden, and very large ones (humongous objects in G1) go somewhere else entirely.</li>
            <li>When eden fills up, allocation stops and a young collection runs. What happens next is the <a href="/sandbox/">heap sandbox</a>, and chapters 8 and 9.</li>
          </ul>
          <h2>Cheaper still: no allocation at all</h2>
          <p>
            If the JIT can prove an object never escapes the method that created it, it may not allocate it at all. It keeps the
            fields in registers instead. That optimisation is called <em>escape analysis</em>, and it is part of chapter 11.
          </p>
          <h2>Try it yourself</h2>
          <pre className="terminal">{`$ java -Xlog:gc+tlab=trace MyApp      # per-thread TLAB sizes and waste
$ java -XX:-UseTLAB MyApp              # turn them off and compare throughput`}</pre>
        </div>

        <ChapterNav n={7} />
      </section>
    </>
  );
}
