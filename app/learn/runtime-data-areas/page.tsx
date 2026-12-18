import type { Metadata } from "next";
import ChapterNav from "../../../components/ChapterNav";
import RuntimeAreas from "../../../components/RuntimeAreas";

export const metadata: Metadata = {
  title: "Runtime data areas · Inside the JVM",
  description: "A map of the JVM's memory: heap, metaspace, code cache, and each thread's stack and PC register, as a program runs.",
};

const MISTAKES = [
  { title: "\"Primitives live on the stack\"", body: "Only local variables do. The ints x and y inside a Point object live on the heap with the object. Where a value lives depends on where it is declared, not on its type." },
  { title: "\"Static fields live in metaspace\"", body: "Not since Java 8. Statics are stored in the class's java.lang.Class object, which is an ordinary heap object. Metaspace holds the metadata describing them." },
  { title: "\"-Xmx is how much memory Java uses\"", body: "-Xmx caps the heap only. Metaspace, the code cache, thread stacks, GC bookkeeping and direct buffers all come on top, so a JVM with -Xmx1g can use well over 1 GB." },
  { title: "\"Every thread costs a megabyte\"", body: "-Xss reserves address space, but the OS only commits pages that are actually touched. Still, platform threads are expensive enough that chapter 12's virtual threads exist." },
];

export default function RuntimeAreasPage() {
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Chapter 3 · Runtime data areas</div>
        <h1>A map of the JVM&apos;s memory</h1>
        <p className="lede">
          Once a class is loaded, its pieces scatter across several memory areas. Some are shared by every thread, some are
          private to one. Knowing which is which explains most of Java&apos;s memory errors.
        </p>
      </section>

      <section className="wrap">
        <div className="prose">
          <h2>Two kinds of space</h2>
          <p>
            The JVM specification names the areas: the <strong>heap</strong> and the <strong>method area</strong> (HotSpot calls
            its version metaspace) are created once and shared. Every thread then gets its own <strong>JVM stack</strong>,{" "}
            <strong>PC register</strong> and <strong>native method stack</strong>. HotSpot adds a <strong>code cache</strong>{" "}
            for compiled code.
          </p>
          <p>
            Step through the run below to see where each part of our <code>Point</code> program ends up. Switch to two threads
            and notice what gets duplicated and what doesn&apos;t.
          </p>
        </div>

        <RuntimeAreas />

        <div className="prose">
          <h2>The one-sentence version</h2>
          <div className="callout">
            Objects go on the <strong>heap</strong>. Descriptions of classes go in <strong>metaspace</strong>. Method calls in
            progress go on a thread&apos;s <strong>stack</strong>. Compiled code goes in the <strong>code cache</strong>.
          </div>
          <p>
            That split is why threads are safe with local variables but not with objects. Locals live in a frame on one
            thread&apos;s stack, where no other thread can see them. Objects live on the shared heap, where any thread holding a
            reference can read and write them at the same time. Chapter 12 is about what happens then.
          </p>
          <h2>Common misconceptions</h2>
        </div>
        <div className="notice-grid">
          {MISTAKES.map((m) => (
            <div key={m.title} className="card notice">
              <h4>{m.title}</h4>
              <p>{m.body}</p>
            </div>
          ))}
        </div>

        <div className="prose" style={{ marginTop: 28 }}>
          <h2>Try it yourself</h2>
          <p>Native Memory Tracking breaks down everything the JVM has reserved, area by area. This is a real run of an idle program with a 256 MB heap: notice the 1 GB reserved for class metadata and 240 MB for the code cache, almost none of it actually used.</p>
          <pre className="terminal">{`$ java -XX:NativeMemoryTracking=summary -Xmx256m MyApp &
$ jcmd <pid> VM.native_memory summary
-  Java Heap (reserved=262144KB, committed=221184KB)
-      Class (reserved=1048649KB, committed=201KB)
-     Thread (reserved=18485KB, committed=825KB)
-       Code (reserved=247733KB, committed=7593KB)
-         GC (reserved=46886KB, committed=46086KB)
   …`}</pre>
        </div>

        <ChapterNav n={3} />
      </section>
    </>
  );
}
