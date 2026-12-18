import type { Metadata } from "next";
import StackMachine from "../../../components/StackMachine";

export const metadata: Metadata = {
  title: "The stack machine · Inside the JVM",
  description: "Step through real Java bytecode and watch the operand stack, local variables and frames change.",
};

const NOTICES = [
  {
    title: "The type is in the opcode",
    body: "iadd adds ints. Longs, floats and doubles get ladd, fadd and dadd. The verifier checks types before a single instruction runs.",
  },
  {
    title: "Small constants are free",
    body: "iconst_0 to iconst_5 carry their value inside the opcode. Up to 127, bipush stores it in one extra byte.",
  },
  {
    title: "Loops are just jumps",
    body: "There is no loop instruction. A for loop compiles to a compare, a conditional branch out, and a goto back to the top.",
  },
  {
    title: "i++ skips the stack",
    body: "iinc changes a local variable in place, which is why the counter in the loop example never lands on the operand stack.",
  },
  {
    title: "Every call gets a fresh frame",
    body: "Arguments popped from the caller's stack become the callee's first locals. Recurse too deep and the thread runs out of stack: StackOverflowError.",
  },
  {
    title: "javac barely optimises",
    body: "x + y * 4 is compiled exactly as written. The clever work happens later, at runtime, in the JIT compiler (chapter 11).",
  },
];

export default function StackMachinePage() {
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Chapter 4 · The stack machine</div>
        <h1>A computer with no registers</h1>
        <p className="lede">
          Your CPU has registers. The JVM pretends it doesn&apos;t. Every Java method runs on a tiny imaginary machine with
          only two places to keep things: numbered local variable slots, and a stack.
        </p>
      </section>

      <section className="wrap">
        <div className="prose">
          <h2>Why a stack?</h2>
          <p>
            Java bytecode has to run on any processor. An x86 chip has 16 general-purpose registers, a 64-bit ARM chip has 31,
            and Java can&apos;t know in advance which one it will get. So bytecode assumes none at all. An instruction takes its
            inputs from the top of a stack and pushes its result back.
          </p>
          <p>
            That makes instructions tiny. <code>iadd</code> doesn&apos;t say <em>which</em> numbers to add, because the answer is
            always &ldquo;the top two&rdquo;, so it fits in a single byte. Later, the JIT compiler maps the stack onto whatever real
            registers the machine has.
          </p>
          <div className="callout">
            <strong>Each method call gets a frame</strong> with two workspaces: an array of <em>local variable slots</em> and an{" "}
            <em>operand stack</em>. javac works out exactly how big both need to be and writes it into the class file as{" "}
            <code>max_locals</code> and <code>max_stack</code>, so the JVM never has to grow them.
          </div>
          <p>
            Below, four small programs. Pick one and step through it. The bytecode on the left is exactly what <code>javap -c</code>{" "}
            prints, and each step is computed by running it.
          </p>
        </div>

        <StackMachine />

        <div className="prose">
          <h2>What to notice</h2>
        </div>
        <div className="notice-grid">
          {NOTICES.map((n) => (
            <div key={n.title} className="card notice">
              <h4>{n.title}</h4>
              <p>{n.body}</p>
            </div>
          ))}
        </div>

        <div className="prose" style={{ marginTop: 36 }}>
          <h2>Try it yourself</h2>
          <p>Any JDK can show you the bytecode for your own code:</p>
          <pre className="terminal">
{`$ javac Arithmetic.java
$ javap -c Arithmetic

  public static void main(java.lang.String[]);
    Code:
       0: iconst_2
       1: istore_1
       2: iconst_3
       ...`}
          </pre>
          <p>
            Add <code>-v</code> to see <code>max_stack</code>, <code>max_locals</code> and the constant pool. That pool is where
            chapter 1 begins.
          </p>
        </div>

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", margin: "40px 0 0" }}>
          <span className="btn secondary" aria-disabled="true" style={{ opacity: 0.5, cursor: "default" }}>
            Chapter 5 · Method calls (coming soon)
          </span>
          <a className="btn" href="/sandbox/">Meanwhile, break a heap →</a>
        </div>
      </section>
    </>
  );
}
