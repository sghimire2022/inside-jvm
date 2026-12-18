import type { Metadata } from "next";
import ChapterNav from "../../../components/ChapterNav";
import { Delegation, Lifecycle } from "../../../components/ClassLoading";
import data from "../../../lib/jvm/chapter-data.json";

export const metadata: Metadata = {
  title: "Class loading · Inside the JVM",
  description: "Watch class loaders delegate to their parents, then follow a class through loading, linking and initialisation.",
};

export default function ClassLoadingPage() {
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Chapter 2 · Class loading</div>
        <h1>Nothing is loaded until it is needed</h1>
        <p className="lede">
          When you type <code>java Point</code>, the JVM does not load your whole program. It loads classes one at a time, the
          first moment each one is actually used, and it asks a chain of class loaders to find them.
        </p>
      </section>

      <section className="wrap">
        <div className="prose">
          <h2>Three loaders, one rule</h2>
          <p>A running JVM starts with three class loaders stacked in a hierarchy:</p>
          <ul>
            <li><strong>Bootstrap</strong> is part of the JVM itself, written in C++. It loads the core of the platform, such as <code>java.lang</code>.</li>
            <li><strong>Platform</strong> loads the rest of the JDK&apos;s modules, such as <code>java.sql</code>.</li>
            <li><strong>Application</strong> loads your code from the class path or module path.</li>
          </ul>
          <p>
            The rule is <em>parent delegation</em>: a loader asked for a class first asks its parent, and only searches itself
            if the parent comes back empty. Pick a scenario and step through it.
          </p>
        </div>

        <Delegation />

        <div className="prose">
          <h2>Why delegate at all?</h2>
          <p>
            Security and sanity. Because the bootstrap loader always answers first, nobody can slip a fake{" "}
            <code>java.lang.String</code> onto the class path. And because each class is loaded once by one loader, every part
            of the program sees the same <code>Class</code> object.
          </p>
          <p>
            The last scenario shows the flip side. A class&apos;s identity is its name <em>plus</em> its defining loader. Application
            servers, IDEs and plugin systems use separate loaders deliberately, so two versions of a library can live side by
            side and a plugin can be unloaded by dropping its loader.
          </p>

          <h2>Load, link, initialise</h2>
          <p>
            Finding the bytes is only the first step. Before any code in a class runs, the JVM verifies it, prepares its static
            fields and, at the very end, runs its static initialiser. Here is the class we&apos;ll follow:
          </p>
          <pre className="terminal">{data.sources.Config}</pre>
        </div>

        <Lifecycle />

        <div className="prose">
          <h2>What to notice</h2>
          <p>
            There is a moment, after preparation and before initialisation, when <code>max</code> is 0 and <code>name</code> is{" "}
            <code>null</code>. Code can observe it: if two classes&apos; static initialisers read each other&apos;s fields, one of
            them sees the defaults. That is the classic static initialisation order bug.
          </p>
          <p>
            <code>LIMIT</code> never takes part. javac copies compile-time constants straight into the code that uses them. Look
            at <code>main</code>&apos;s bytecode and the 5 is already baked into the string recipe, so reading <code>LIMIT</code>{" "}
            doesn&apos;t even trigger initialisation.
          </p>
          <h2>Try it yourself</h2>
          <pre className="terminal">{`$ java -Xlog:class+load Point | grep Point
[0.028s][info][class,load] Point source: file:/home/you/
$ java -Xlog:class+load Point | wc -l
456`}</pre>
          <p>
            Even this tiny program loads about 450 classes before <code>main</code> runs, most of them from the CDS archive, a
            pre-parsed snapshot of the JDK&apos;s classes that makes startup fast.
          </p>
        </div>

        <ChapterNav n={2} />
      </section>
    </>
  );
}
