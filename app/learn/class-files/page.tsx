import type { Metadata } from "next";
import ChapterNav from "../../../components/ChapterNav";
import ClassFileExplorer from "../../../components/ClassFileExplorer";
import data from "../../../lib/jvm/chapter-data.json";

export const metadata: Metadata = {
  title: "From .java to .class · Inside the JVM",
  description: "Explore a real class file byte by byte: the magic number, the constant pool, fields, methods and bytecode.",
};

const DESCRIPTORS: [string, string][] = [
  ["I", "int"], ["J", "long (L was taken)"], ["Z", "boolean"], ["D", "double"], ["V", "void (return types only)"],
  ["Ljava/lang/String;", "a reference to String"], ["[I", "int[]"], ["(II)V", "a method taking two ints and returning nothing"],
];

/** The first line of `xxd Point.class`, computed from the real bytes. */
function xxdFirstLine() {
  const b = Buffer.from(data.pointClass.base64, "base64").subarray(0, 16);
  const hexPart = b.toString("hex").match(/.{4}/g)!.join(" ");
  const ascii = Array.from(b, (c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : ".")).join("");
  return `00000000: ${hexPart}  ${ascii}`;
}

export default function ClassFilesPage() {
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Chapter 1 · From .java to .class</div>
        <h1>{data.pointClass.size} bytes that start with CAFEBABE</h1>
        <p className="lede">
          The JVM never sees your Java source. It reads class files: compact binary documents that javac writes, one per class.
          Here is a real one, byte for byte.
        </p>
      </section>

      <section className="wrap">
        <div className="prose">
          <h2>What javac actually produces</h2>
          <p>
            Take this small class. Running <code>javac Point.java</code> turns it into <code>Point.class</code>, and that file is
            all the JVM needs. It doesn&apos;t care which language wrote it: Kotlin, Scala and Clojure all emit the same format.
          </p>
          <pre className="terminal">{data.sources.Point}</pre>
          <p>
            A class file is a strict sequence of sections in a fixed order, laid out in the{" "}
            <a href="https://docs.oracle.com/javase/specs/jvms/se21/html/jvms-4.html">JVM specification</a>. There are no
            section markers, so a reader has to parse each part to find where the next one starts. Every count and index is
            big-endian.
          </p>
          <div className="callout">
            <strong>Take the tour</strong> with the play button, or hover over any byte to see what it means. The bytes on screen
            are the real output of {data.javac}, and the parser decoding them runs in your browser.
          </div>
        </div>

        <ClassFileExplorer />

        <div className="prose">
          <h2>The constant pool is a symbol table</h2>
          <p>
            Bytecode never contains a name directly. When <code>main</code> calls <code>println</code>, the instruction is{" "}
            <code>invokevirtual #N</code>, and entry N is a <em>Methodref</em>. That points to a <em>Class</em> entry and a{" "}
            <em>NameAndType</em> entry, and those point to plain <em>Utf8</em> strings. Click through the chain above and you can
            follow it by hand.
          </p>
          <p>
            These are <strong>symbolic references</strong>. Nothing in the file says where <code>PrintStream</code> lives in
            memory, because nobody knows yet. The JVM swaps each symbol for a real pointer the first time it is used. That step
            is called resolution, and it happens in chapter 2.
          </p>

          <h2>Types are spelled in descriptors</h2>
          <p>Field and method types use a terse code that you will see everywhere in <code>javap</code> output:</p>
        </div>
        <table className="table" style={{ maxWidth: 680 }}>
          <thead><tr><th>Descriptor</th><th>Means</th></tr></thead>
          <tbody>
            {DESCRIPTORS.map(([d, m]) => (
              <tr key={d}><td><code>{d}</code></td><td>{m}</td></tr>
            ))}
          </tbody>
        </table>

        <div className="prose">
          <h2>Where the code lives</h2>
          <p>
            Each method carries a <code>Code</code> attribute: the stack and locals sizes, then the bytecode itself, then tables
            for exceptions and line numbers. Notice there are three methods, not two. javac wrote a constructor,{" "}
            <code>&lt;init&gt;</code>, and the class&apos;s superclass is <code>java/lang/Object</code> even though the source
            never said so.
          </p>
          <h2>Try it yourself</h2>
          <pre className="terminal">{`$ javac Point.java
$ xxd Point.class | head -1
${xxdFirstLine()}
$ javap -v Point      # the whole file, decoded`}</pre>
          <p>
            <code>0x41</code> is 65: Java 21. Compile with <code>--release 8</code> and the same bytes read <code>0x34</code>.
          </p>
        </div>

        <ChapterNav n={1} />
      </section>
    </>
  );
}
