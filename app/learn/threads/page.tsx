import type { Metadata } from "next";
import ChapterNav from "../../../components/ChapterNav";
import { DataRace, VirtualThreads, Visibility } from "../../../components/Threads";

export const metadata: Metadata = {
  title: "Threads & virtual threads · Inside the JVM",
  description: "Data races, the Java memory model, volatile and happens-before, and how virtual threads run a million threads on a few carriers. With real JDK 21 runs.",
};

const HB = [
  { rule: "Program order", text: "Within one thread, each action happens-before the next one in the code." },
  { rule: "Monitor lock", text: "Releasing a lock happens-before every later acquire of the same lock (synchronized, ReentrantLock)." },
  { rule: "volatile", text: "A write to a volatile field happens-before every later read of that field." },
  { rule: "Thread start", text: "Everything before thread.start() happens-before anything the new thread does." },
  { rule: "Thread join", text: "Everything a thread does happens-before another thread returns from join() on it." },
  { rule: "Transitivity", text: "If A happens-before B and B happens-before C, then A happens-before C." },
];

const RUNS = [
  { what: "10,000 tasks sleeping 1 s", platform: "3,110 ms", virtual: "1,088 ms" },
  { what: "100,000 tasks sleeping 1 s", platform: "24,530 ms", virtual: "1,525 ms" },
  { what: "1,000,000 tasks sleeping 1 s", platform: "not attempted", virtual: "6,979 ms" },
  { what: "Memory per blocked thread", platform: "1 MB of stack reserved (ThreadStackSize=1024K)", virtual: "≈1.2 KB of heap, measured" },
];

export default function ThreadsPage() {
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Chapter 12 · Threads &amp; virtual threads</div>
        <h1>Many threads, one heap</h1>
        <p className="lede">
          Every thread gets its own stack and program counter (chapter 3), but they all share the heap. That sharing is
          what makes threads useful, and what makes them hard. This chapter covers what goes wrong, the rules that make it
          right, and how virtual threads make threads cheap enough to have a million of them.
        </p>
      </section>

      <section className="wrap">
        <div className="prose">
          <h2>Races: when two threads touch the same field</h2>
          <p>
            A Java statement is not one step. <code>count++</code> compiles to four bytecodes, and a thread can be paused, or
            another core can run, between any two of them.
          </p>
        </div>

        <DataRace />

        <div className="prose">
          <p>
            Notice that <code>volatile int</code> lost updates too. <code>volatile</code> makes each read and each write
            visible to other threads, but it doesn&apos;t make read-add-write one indivisible step. For that you need a lock or
            an atomic.
          </p>

          <h2>Visibility: the bug that isn&apos;t in your code</h2>
          <p>
            Races lose updates. Visibility bugs are stranger: one thread writes a value, and another thread never sees it.
            Flip the toggle and run both versions.
          </p>
        </div>

        <Visibility />

        <div className="prose">
          <h2>The Java memory model</h2>
          <p>
            Compilers and CPUs reorder and remove memory accesses all the time, because it makes single-threaded code
            faster. The Java memory model (JLS chapter 17) says when they may not. Its central idea is the{" "}
            <strong>happens-before</strong> relation: if a write happens-before a read, the read is guaranteed to see that
            write, or a later one. If no happens-before connects them, the program has a data race, and all bets are off.
          </p>
        </div>
        <table className="table">
          <thead><tr><th>Rule</th><th>What it guarantees</th></tr></thead>
          <tbody>
            {HB.map((r) => (
              <tr key={r.rule}><td><strong>{r.rule}</strong></td><td>{r.text}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="prose">
          <p>
            In the stop-flag example, the plain field had no happens-before edge between main&apos;s write and the
            worker&apos;s reads, so C2 was free to hoist the read. Making the field <code>volatile</code> adds the edge.
            Under the hood, HotSpot turns those edges into memory barriers: on x86 a volatile write is followed by a{" "}
            <code>lock</code>-prefixed instruction that drains the store buffer, and a volatile read is a plain load the
            JIT must not move. On ARM, both need explicit barrier instructions.
          </p>
          <div className="callout">
            <strong>A rule of thumb:</strong> if a field is written by one thread and read by another, every access must be
            ordered by something: <code>synchronized</code>, <code>volatile</code>, an atomic, a concurrent collection, or{" "}
            <code>start</code>/<code>join</code>. &quot;It worked on my machine&quot; means nothing here; the stop-flag bug only
            appears once C2 compiles the loop.
          </div>

          <h2>Locks are cheaper than you think</h2>
          <p>
            Remember the mark word from chapter 6? Its last two bits are the lock state. When a thread enters a{" "}
            <code>synchronized</code> block that nobody else holds, HotSpot locks it with a single compare-and-swap on that
            word: no OS call. Only when threads actually contend does the lock inflate into a full monitor with a wait queue,
            where waiting threads are parked by the OS. Uncontended locking costs tens of nanoseconds; contention is what
            costs.
          </p>

          <h2>Why threads used to be expensive</h2>
          <p>
            A <code>java.lang.Thread</code> has always been a thin wrapper over an operating system thread. Each one
            reserves a native stack (1 MB by default on 64-bit Linux), and the OS kernel schedules them. That works for
            hundreds or a few thousand threads. A server that gives each request its own thread runs out long before it
            runs out of CPU, because most of those threads are just waiting on a database or a socket. The usual escape
            was asynchronous code: callbacks and reactive pipelines, which are fast and hard to read and debug.
          </p>

          <h2>Virtual threads</h2>
          <p>
            Java 21 made virtual threads final (JEP 444). A virtual thread is a <code>Thread</code> implemented by the JDK
            instead of the OS. It is still written as plain, blocking code. The trick is in what happens when it blocks.
          </p>
        </div>

        <VirtualThreads />

        <div className="prose">
          <p>
            Every blocking call in the JDK (<code>sleep</code>, socket and file reads, locks from{" "}
            <code>java.util.concurrent</code>, <code>BlockingQueue.take</code>) was rewritten to unmount a virtual thread
            rather than block its carrier. That is why ordinary blocking code scales without changes. The same program,
            run with each kind of thread on a 4-core machine:
          </p>
        </div>
        <table className="table">
          <thead><tr><th></th><th>Platform threads</th><th>Virtual threads</th></tr></thead>
          <tbody>
            {RUNS.map((r) => (
              <tr key={r.what}><td><strong>{r.what}</strong></td><td>{r.platform}</td><td>{r.virtual}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="prose">
          <p className="muted" style={{ fontSize: "0.85rem" }}>
            From <code>Many.java</code> and <code>VMem.java</code> in <code>examples/m4</code>. The platform stack is
            reserved address space; the OS commits pages only as the stack grows. Times include creating and starting
            every thread.
          </p>
          <h3>What virtual threads don&apos;t do</h3>
          <ul>
            <li>They don&apos;t make CPU-bound work faster. There are still only as many carriers as cores.</li>
            <li>They don&apos;t remove the need for the memory model. Races and visibility bugs work exactly the same.</li>
            <li>
              They shouldn&apos;t be pooled. They are cheap to create; use one per task, and limit access to scarce resources with
              a <code>Semaphore</code> instead of a small pool.
            </li>
            <li>
              Pinning is the main trap on JDK 21: blocking inside <code>synchronized</code>, or inside native code, holds
              the carrier. Use <code>ReentrantLock</code> around blocking calls, or move to JDK 24 or later.
            </li>
          </ul>

          <h2>Try it yourself</h2>
          <pre className="terminal">{`$ java Race                      # lost updates, run it twice for different numbers
$ java Stop  ;  java StopV       # the hoisted read, then the volatile fix
$ java Many virtual 1000000      # a million threads, about 7 s on 4 cores
$ java Many platform 10000
$ java -Djdk.tracePinnedThreads=short Pin
$ jcmd <pid> Thread.dump_to_file -format=json threads.json   # includes virtual threads`}</pre>
        </div>

        <ChapterNav n={12} />
      </section>
    </>
  );
}
