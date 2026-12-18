import type { Metadata } from "next";
import ChapterNav from "../../../components/ChapterNav";
import Generational from "../../../components/Generational";

export const metadata: Metadata = {
  title: "Generational GC · Inside the JVM",
  description: "Eden, survivor spaces, ages and promotion: how the JVM bets that most objects die young, and what happens when it loses.",
};

export default function GenerationalPage() {
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Chapter 9 · Generational GC</div>
        <h1>Most objects die young</h1>
        <p className="lede">
          The iterator in a for-each loop, the StringBuilder behind a log message, the JSON for a web request: most objects
          are garbage within microseconds of being created. Generational collectors are built around that one observation.
        </p>
      </section>

      <section className="wrap">
        <div className="prose">
          <h2>The weak generational hypothesis</h2>
          <p>
            Measured on real programs, object lifetimes are lopsided: the overwhelming majority die very young, and the few
            that survive a while tend to survive a long time. So HotSpot splits the heap in two. A small <strong>young
            generation</strong> is collected often, by copying, which costs nothing for the dead (chapter 8). A large{" "}
            <strong>old generation</strong> holds the long-lived objects and is collected rarely.
          </p>
          <p>Step through two minor collections and watch which objects get touched.</p>
        </div>

        <Generational />

        <div className="prose">
          <h2>Minor, major, full</h2>
          <ul>
            <li><strong>Minor (young) GC:</strong> collects Eden and the survivor spaces. Frequent and short, because little survives.</li>
            <li><strong>Major GC:</strong> collects the old generation. Rarer, and much more expensive, because nearly everything there is live.</li>
            <li><strong>Full GC:</strong> collects everything at once and compacts. With Serial and Parallel this is the long stop-the-world pause people complain about.</li>
          </ul>
          <h2>The card table</h2>
          <p>
            A minor GC must not free a young object that an old object still points to. Scanning the whole old generation to
            find such pointers would defeat the point of a small collection. Instead, every time the application stores a
            reference into an object, a few extra instructions (a <em>write barrier</em>) mark a 512-byte &ldquo;card&rdquo; of
            the heap as dirty. A minor GC only scans the dirty cards.
          </p>
          <h2>When the bet goes wrong</h2>
          <p>
            Objects that live for a few seconds are the generational collector&apos;s worst case. They survive enough minor
            GCs to be copied back and forth, overflow the survivor spaces, get promoted, then die in the old generation where
            only an expensive collection can reclaim them. Caches with a time-to-live and user sessions are classic examples.
          </p>
          <div className="callout">
            <strong>Try it:</strong> open the <a href="/sandbox/">heap sandbox</a>, pick <em>Session cache</em> and watch the
            survivor spaces overflow. Then raise the tenuring threshold, or give it a bigger heap, and see which helps.
          </div>
          <h2>Try it yourself</h2>
          <p>The age table after each minor GC, from a real run on JDK 21:</p>
          <pre className="terminal">{`$ java -XX:+UseSerialGC -Xmx64m -Xlog:gc+age=trace Churn
GC(0) Desired survivor size 1114112 bytes, new threshold 15 (max threshold 15)
GC(0) - age   1:     623736 bytes,     623736 total
GC(1) Desired survivor size 1114112 bytes, new threshold 2 (max threshold 15)`}</pre>
          <p>
            Notice the threshold dropping from 15 to 2. HotSpot adjusts it after every collection: if the survivor space
            would overflow, it lowers the threshold so older objects are promoted sooner. <code>-XX:MaxTenuringThreshold</code>{" "}
            only sets the ceiling.
          </p>
        </div>

        <ChapterNav n={9} />
      </section>
    </>
  );
}
