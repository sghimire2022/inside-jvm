import type { Metadata } from "next";
import ChapterNav from "../../../components/ChapterNav";
import Dispatch from "../../../components/Dispatch";
import data from "../../../lib/jvm/chapter-data.json";

export const metadata: Metadata = {
  title: "Method calls & dispatch · Inside the JVM",
  description: "The five invoke instructions, and how a vtable lets a.speak() find the right method in one step.",
};

const OPCODES: [string, string, string][] = [
  ["invokestatic", "Static methods", "Exactly the method named. No object involved."],
  ["invokespecial", "Constructors, private methods, super.m()", "Exactly the method named, even if a subclass has one with the same signature."],
  ["invokevirtual", "Ordinary instance methods", "Looked up in the receiver's vtable, by a slot chosen at link time."],
  ["invokeinterface", "Methods called through an interface type", "Looked up in the receiver's itable, because slots can't be shared across unrelated classes."],
  ["invokedynamic", "Lambdas, string +, records", "Whatever a bootstrap method decides, the first time the instruction runs."],
];

export default function MethodCallsPage() {
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Chapter 5 · Method calls &amp; dispatch</div>
        <h1>Which speak() runs?</h1>
        <p className="lede">
          In chapter 4 every call went to a static method, so there was only ever one candidate. Real Java code calls methods
          on objects, and the method that runs depends on what the object turns out to be.
        </p>
      </section>

      <section className="wrap">
        <div className="prose">
          <h2>Same bytecode, different method</h2>
          <p>Here is a small program with a class hierarchy, an interface and a string concatenation:</p>
          <pre className="terminal">{data.sources.Calls}</pre>
          <p>
            javac compiles <code>a.speak()</code> to <code>invokevirtual Animal.speak</code>, whatever <code>adopt</code>{" "}
            returns. Picking between <code>Dog.speak</code> and <code>Cat.speak</code> is the JVM&apos;s job, at runtime, on every
            call. Bytecode has five instructions for calling methods, and this program uses all of them.
          </p>
        </div>
        <table className="table">
          <thead><tr><th>Instruction</th><th>Used for</th><th>Which method runs</th></tr></thead>
          <tbody>
            {OPCODES.map(([op, use, target]) => (
              <tr key={op}><td><code>{op}</code></td><td>{use}</td><td>{target}</td></tr>
            ))}
          </tbody>
        </table>

        <Dispatch />

        <div className="prose">
          <h2>The vtable trick</h2>
          <p>
            A naive JVM would answer <code>a.speak()</code> by walking up from the object&apos;s class, comparing method names,
            until it found a match. HotSpot instead builds a <strong>virtual method table</strong> for every class when it is
            linked. A subclass copies its parent&apos;s table and overwrites the entries it overrides, so a method keeps the same
            slot number all the way down the hierarchy. A virtual call becomes three memory loads: the object&apos;s class
            pointer, the table entry, the code address.
          </p>
          <p className="muted" style={{ fontSize: "0.95rem" }}>
            The tables above are simplified. In HotSpot, <code>Object</code> contributes five entries (including{" "}
            <code>finalize</code> and <code>clone</code>), and only non-private, non-static, non-final methods get a slot at all.
          </p>
          <h2>And then the JIT makes it free</h2>
          <p>
            Most call sites only ever see one class. The JIT notices, and compiles <code>a.speak()</code> as &ldquo;if this is a Cat,
            run <code>Cat.speak</code>&apos;s code inline; otherwise fall back.&rdquo; That guess is called an inline cache, and when it
            holds, a virtual call costs nothing at all. If a Dog ever turns up, the JVM throws the compiled code away and tries
            again. Chapter 11 shows it happening.
          </p>
          <h2>Try it yourself</h2>
          <pre className="terminal">{`$ javap -c Calls | grep invoke
       1: invokestatic  #13   // Method adopt:(Z)LAnimal;
       6: invokevirtual #19   // Method Animal.speak:()Ljava/lang/String;
      13: invokeinterface #25,  1  // InterfaceMethod Named.name:()Ljava/lang/String;
      26: invokedynamic #36,  0    // InvokeDynamic #0:makeConcatWithConstants:…
      31: invokevirtual #40   // Method java/io/PrintStream.println:(Ljava/lang/String;)V`}</pre>
        </div>

        <ChapterNav n={5} />
      </section>
    </>
  );
}
