import type { Metadata } from "next";
import Link from "next/link";
import ChapterNav from "../../../components/ChapterNav";
import WholePicture from "../../../components/WholePicture";

export const metadata: Metadata = {
  title: "The whole picture · Inside the JVM",
  description: "Everything that happens in the 34 milliseconds after you type java Hello, from the launcher to shutdown, traced with real JDK 21 logs.",
};

const MAP = [
  { n: 1, slug: "class-files", title: "From .java to .class", role: "javac turned Hello.java into 401 bytes: a constant pool and one four-instruction main." },
  { n: 2, slug: "class-loading", title: "Class loading", role: "455 classes loaded, 452 of them from the CDS archive; Hello by the app loader, after delegation." },
  { n: 3, slug: "runtime-data-areas", title: "Runtime data areas", role: "A heap reserved, metaspace filled with classes, a stack for main and every VM thread." },
  { n: 4, slug: "stack-machine", title: "The stack machine", role: "main ran in the interpreter: getstatic, ldc, invokevirtual, return." },
  { n: 5, slug: "method-calls", title: "Method calls & dispatch", role: "println was found through PrintStream's vtable, and got its own frame." },
  { n: 6, slug: "objects", title: "Objects in memory", role: "Every String and byte[] got a header, with compressed oops turned on at startup." },
  { n: 7, slug: "allocation", title: "Allocation & TLABs", role: "Those objects were bump-allocated in main's TLAB, inside one eden region." },
  { n: 8, slug: "gc-basics", title: "Garbage collection basics", role: "Nothing ran: 2.3 MB used in a 214 MB heap never triggers a collection." },
  { n: 9, slug: "generational-gc", title: "Generational GC", role: "All allocation went to eden: one young region, no survivors." },
  { n: 10, slug: "modern-collectors", title: "G1 & ZGC", role: "G1 was picked by default, with 2 MB regions and five threads of its own." },
  { n: 11, slug: "jit", title: "The JIT compiler", role: "C1 compiled six hot JDK methods during startup; main was never compiled." },
  { n: 12, slug: "threads", title: "Threads & virtual threads", role: "The JVM ended only when the last non-daemon thread, main, had finished." },
];

const THREADS = [
  { name: "main", what: "Your code. Created by the launcher, not by the JVM." },
  { name: "VM Thread", what: "Runs safepoint operations: GC pauses, deoptimisation, thread dumps." },
  { name: "GC Thread#0, G1 Main Marker, G1 Conc#0, G1 Refine#0, G1 Service", what: "G1's pause workers, concurrent marking, remembered-set refinement and housekeeping. More GC threads start on demand." },
  { name: "C2 CompilerThread0, C1 CompilerThread0", what: "The two JIT compilers, compiling in the background." },
  { name: "Reference Handler, Finalizer, Common-Cleaner", what: "Process soft, weak and phantom references after a GC finds them unreachable." },
  { name: "Signal Dispatcher, Attach Listener", what: "Handle OS signals (Ctrl+\\ prints a thread dump) and tools like jcmd attaching." },
  { name: "Service Thread, Monitor Deflation Thread, Notification Thread, VM Periodic Task Thread", what: "Background housekeeping: JMX notifications, shrinking idle locks, periodic sampling." },
];

export default function WholePicturePage() {
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Chapter 13 · The whole picture</div>
        <h1>Everything that happens when you type java Hello</h1>
        <p className="lede">
          Five lines of Java, printed in about 34 milliseconds. In that time the JVM reserves a heap, starts a dozen
          threads, loads 455 classes, generates an interpreter, compiles six methods and shuts it all down again. Here is
          that run, moment by moment, with every chapter of this course in its place.
        </p>
      </section>

      <section className="wrap">
        <div className="prose">
          <pre className="terminal">{`$ cat Hello.java
public class Hello {
    public static void main(String[] args) {
        System.out.println("Hello");
    }
}
$ javac Hello.java && java Hello
Hello`}</pre>
        </div>

        <WholePicture />

        <div className="prose">
          <p className="muted" style={{ fontSize: "0.85rem" }}>
            Timestamps come from runs of the same command with <code>-Xlog:startuptime</code>, <code>-Xlog:gc+init</code>,{" "}
            <code>-Xlog:os+thread</code>, <code>-Xlog:class+load</code> and <code>-XX:+PrintCompilation</code> on JDK 21, on
            a 4-core Linux machine. They vary by a millisecond or two between runs, and logging itself adds a little time.
          </p>

          <h2>The course, in one run</h2>
          <p>Every chapter had a part to play in those 34 milliseconds:</p>
        </div>

        <div className="map-grid">
          {MAP.map((m) => (
            <Link key={m.n} href={`/learn/${m.slug}/`}>
              <b>Chapter {m.n} · {m.title}</b>
              <span style={{ fontSize: "0.88rem" }}>{m.role}</span>
            </Link>
          ))}
        </div>

        <div className="prose">
          <h2>Who else is running</h2>
          <p>
            Your program has one thread. The JVM has many more. This is the full list from <code>jcmd &lt;pid&gt; Thread.print</code>{" "}
            on a program that only sleeps:
          </p>
        </div>
        <table className="table">
          <thead><tr><th>Thread</th><th>What it does</th></tr></thead>
          <tbody>
            {THREADS.map((t) => (
              <tr key={t.name}><td><code>{t.name}</code></td><td>{t.what}</td></tr>
            ))}
          </tbody>
        </table>

        <div className="prose">
          <h2>Where startup time goes</h2>
          <p>
            Two thirds of Hello&apos;s run is creating the VM (22.8 ms), and the biggest single piece is Genesis. The rest is
            mostly loading and initialising JDK classes. That is why the CDS archive matters so much: turn it off with{" "}
            <code>-Xshare:off</code> and the same program loads 490 classes from scratch and takes about 49 ms instead of 34.
          </p>
          <p>For a real application, which loads thousands of classes and then waits for the JIT to warm up, the JDK has more tools:</p>
          <ul>
            <li>
              <strong>AppCDS</strong> (<code>-XX:ArchiveClassesAtExit=app.jsa</code>, then <code>-XX:SharedArchiveFile=app.jsa</code>):
              your own classes in the archive too.
            </li>
            <li>
              <strong>The AOT cache</strong> from Project Leyden (JDK 24 and later, <code>-XX:AOTCache</code>): classes loaded
              and linked ahead of time, and in later releases method profiles too, so the JIT starts warm.
            </li>
            <li>
              <strong>Native images</strong> (GraalVM): the whole program compiled ahead of time to a native executable. Starts
              in milliseconds, but gives up dynamic class loading and the JIT&apos;s speculation.
            </li>
          </ul>

          <h2>Where to go from here</h2>
          <p>
            Put the pieces together in the <Link href="/sandbox/">heap sandbox</Link>: pick a scenario, form a hypothesis, and see
            if the collector agrees. Then go to the sources this course was checked against:
          </p>
          <ul>
            <li><em>The Java Virtual Machine Specification</em>: class files, bytecode, loading and linking.</li>
            <li><em>The Java Language Specification</em>, chapter 17: the memory model.</li>
            <li>The HotSpot source in the <code>openjdk/jdk</code> repository, especially <code>src/hotspot/share</code>.</li>
            <li>JOL (Java Object Layout) and JMH, from the OpenJDK code tools project, for measuring objects and code.</li>
          </ul>
          <h2>Try it yourself</h2>
          <pre className="terminal">{`$ java -Xlog:startuptime Hello
$ java -Xlog:class+load Hello | grep -vc "shared objects file"
$ java -Xlog:gc+init -Xlog:gc+heap+exit Hello
$ java -XX:+PrintCompilation Hello
$ time java Hello  ;  time java -Xshare:off Hello`}</pre>
        </div>

        <ChapterNav n={13} />
      </section>
    </>
  );
}
