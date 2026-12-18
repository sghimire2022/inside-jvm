import type { Metadata } from "next";
import ChapterNav from "../../../components/ChapterNav";
import { LayoutCalculator, MarkWord } from "../../../components/ObjectLayout";

export const metadata: Metadata = {
  title: "Objects in memory · Inside the JVM",
  description: "What new Object() really costs: headers, mark words, field reordering, padding and compressed pointers.",
};

export default function ObjectsPage() {
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Chapter 6 · Objects in memory</div>
        <h1>An empty object costs 16 bytes</h1>
        <p className="lede">
          Every Java object carries a header before its first field, and every object is rounded up to a multiple of 8 bytes.
          Once you can see the layout, you know why a <code>List&lt;Integer&gt;</code> can use five times the memory of an{" "}
          <code>int[]</code>.
        </p>
      </section>

      <section className="wrap">
        <div className="prose">
          <h2>Header, fields, padding</h2>
          <p>On a 64-bit HotSpot JVM with default settings, an object is laid out like this:</p>
          <ul>
            <li><strong>Mark word</strong>, 8 bytes: the identity hash, GC age and lock state.</li>
            <li><strong>Class pointer</strong>, 4 bytes: which class this object is an instance of. It is how <code>invokevirtual</code> finds the vtable (chapter 5).</li>
            <li><strong>Fields</strong>, in an order the JVM chooses, not the order you wrote them.</li>
            <li><strong>Padding</strong> up to the next multiple of 8, so every object starts on an 8-byte boundary.</li>
          </ul>
          <p>
            Pick a class below, edit its fields and flip the flags. The colours show where each byte goes. Each row is one 8-byte
            word.
          </p>
        </div>

        <LayoutCalculator />

        <div className="callout prose">
          <strong>Checked against the real thing.</strong> The calculator follows HotSpot&apos;s field layout rules for JDK 15 and
          later. Its test suite compiles every preset and 40 random classes, measures them with{" "}
          <a href="https://github.com/openjdk/jol">JOL</a> on JDK 21 under all three flag combinations, and checks that every
          offset and size matches.
        </div>

        <div className="prose">
          <h2>Why the JVM reorders fields</h2>
          <p>
            Hardware wants a long to start at an address divisible by 8, an int at one divisible by 4, and so on. Laying fields
            out in declaration order would leave holes everywhere. So HotSpot sorts them, largest first, and drops each one into
            the first gap that fits. That is why <code>count</code> in the mixed bag jumps ahead into the 4 spare bytes at offset
            12. Primitives are placed first, then references.
          </p>
          <p>
            The five-times figure from the top of the page falls out of this. An <code>int[]</code> spends 4 bytes per number.
            An <code>ArrayList&lt;Integer&gt;</code> spends a 4-byte reference in its backing array plus a 16-byte{" "}
            <code>Integer</code> object for every number outside the small cached range: 20 bytes.
          </p>
          <h2>Compressed pointers</h2>
          <p>
            A 64-bit pointer is 8 bytes, but objects are 8-byte aligned, so the bottom 3 bits of every address are always zero.
            HotSpot stores references as 32-bit numbers and shifts them left by 3 when it uses them, which reaches 2³² × 8 = 32
            GB. That is why heaps just over 32 GB can hold <em>fewer</em> objects than heaps just under it: past that point the
            JVM turns <code>UseCompressedOops</code> off and every reference doubles in size.
          </p>
          <h2>The mark word</h2>
          <p>
            The first 8 bytes of every object are shared by three features that are rarely needed at the same time. Press the
            buttons to change the object&apos;s state and watch the bits change meaning.
          </p>
        </div>

        <MarkWord />

        <div className="prose">
          <p>
            Since JDK 24, HotSpot can go further. With <code>-XX:+UseCompactObjectHeaders</code> (a product feature from JDK 25,{" "}
            <a href="https://openjdk.org/jeps/519">JEP 519</a>) the class pointer moves into the mark word and the whole header
            shrinks to 8 bytes, so a boxed <code>Integer</code> drops from 16 bytes to 12, still padded to 16, while a{" "}
            <code>Point</code> drops from 24 to 16.
          </p>
          <h2>Try it yourself</h2>
          <pre className="terminal">{`// with org.openjdk.jol:jol-core on the class path
System.out.println(ClassLayout.parseClass(Point.class).toPrintable());

Point object internals:
OFF  SZ   TYPE DESCRIPTION               VALUE
  0   8        (object header: mark)     N/A
  8   4        (object header: class)    N/A
 12   4    int Point.x                   N/A
 16   4    int Point.y                   N/A
 20   4        (object alignment gap)
Instance size: 24 bytes`}</pre>
        </div>

        <ChapterNav n={6} />
      </section>
    </>
  );
}
