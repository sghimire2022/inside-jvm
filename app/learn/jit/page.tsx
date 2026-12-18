import type { Metadata } from "next";
import ChapterNav from "../../../components/ChapterNav";
import { Deoptimization, EscapeAnalysis, InliningView, TieredPipeline } from "../../../components/Jit";

export const metadata: Metadata = {
  title: "The JIT compiler · Inside the JVM",
  description: "How HotSpot turns hot bytecode into machine code: tiered compilation with C1 and C2, inlining, escape analysis and deoptimisation, with real JDK 21 logs.",
};

const TIERS = [
  { t: "0", who: "Interpreter", what: "Runs bytecode one instruction at a time and counts calls and loop back-edges." },
  { t: "1", who: "C1", what: "Full C1 optimisation, no profiling. Used for trivial methods, like getters, that C2 can't improve." },
  { t: "2", who: "C1", what: "Light profiling (call and loop counters only). Used when C2's queue is long." },
  { t: "3", who: "C1", what: "Full profiling: branch frequencies, receiver types at each call site. The usual stop on the way to C2." },
  { t: "4", who: "C2", what: "The optimising compiler. Uses the profile to inline, unroll, remove checks and speculate." },
];

const SPEED = [
  { flag: "-Xint", what: "interpreter only", ms: 4220 },
  { flag: "-XX:TieredStopAtLevel=1", what: "C1 only", ms: 130 },
  { flag: "-XX:-TieredCompilation", what: "interpreter, then straight to C2", ms: 108 },
  { flag: "(default)", what: "tiered: interpreter, C1, C2", ms: 97 },
];

export default function JitPage() {
  const max = SPEED[0].ms;
  return (
    <>
      <section className="wrap chapter-head">
        <div className="eyebrow">Chapter 11 · The JIT compiler</div>
        <h1>From bytecode to machine code, while it runs</h1>
        <p className="lede">
          The interpreter in chapter 4 is simple and starts instantly, but it is slow: about 40 times slower than compiled code
          on the loop below. HotSpot watches what your program actually does, compiles the parts that matter, and bets on the
          patterns it sees.
        </p>
      </section>

      <section className="wrap">
        <div className="prose">
          <h2>Why not compile everything up front?</h2>
          <p>
            Compiling takes time, and most code runs only a handful of times: startup, configuration, error paths. Spending
            milliseconds of compiler time on code that runs once is a loss. So HotSpot starts every method in the
            interpreter and compiles only what turns out to be <em>hot</em>. That is where the name HotSpot comes from.
          </p>
          <p>The same loop, a square function called 200 million times, under four settings on JDK 21:</p>
        </div>

        <div className="card" style={{ padding: "16px 18px" }}>
          {SPEED.map((r) => (
            <div key={r.flag} style={{ display: "grid", gridTemplateColumns: "minmax(0, 15em) 1fr 4.5em", gap: 10, alignItems: "center", margin: "6px 0" }}>
              <div><code style={{ fontSize: "0.8rem" }}>{r.flag}</code><div className="muted" style={{ fontSize: "0.78rem" }}>{r.what}</div></div>
              <div style={{ background: "var(--paper)", borderRadius: 6, height: 16 }}>
                <div style={{ width: `${Math.max(1, (r.ms / max) * 100)}%`, height: "100%", borderRadius: 6, background: r.ms > 1000 ? "var(--red)" : "var(--teal)" }} />
              </div>
              <div className="mono" style={{ textAlign: "right", fontSize: "0.85rem" }}>{r.ms.toLocaleString("en-US")} ms</div>
            </div>
          ))}
          <p className="muted" style={{ margin: "8px 0 0", fontSize: "0.8rem" }}>
            <code>Work.java</code> in the repo, one run each on a 4-core machine. Your numbers will differ; the ratio is the point.
          </p>
        </div>

        <div className="prose">
          <h2>Tiered compilation</h2>
          <p>
            HotSpot has two JIT compilers. <strong>C1</strong> compiles quickly and produces decent code. <strong>C2</strong>{" "}
            takes longer and produces excellent code, but it needs to know how the method behaves. So a hot method usually
            climbs through tiers: interpreter, then C1 with profiling, then C2. Here is the real log of that climb for two
            small methods.
          </p>
        </div>

        <TieredPipeline />

        <table className="table">
          <thead><tr><th>Tier</th><th>Who</th><th>What it does</th></tr></thead>
          <tbody>
            {TIERS.map((t) => (
              <tr key={t.t}><td><strong>{t.t}</strong></td><td>{t.who}</td><td>{t.what}</td></tr>
            ))}
          </tbody>
        </table>

        <div className="prose">
          <p>
            The thresholds are flags you can print with <code>java -XX:+PrintFlagsFinal</code>: a method heads for tier 3
            after about 200 calls (<code>Tier3InvocationThreshold</code>) and for tier 4 after about 5,000
            (<code>Tier4InvocationThreshold</code>), with separate counters for loops. The JVM scales them with how busy the
            compiler threads are, so you won&apos;t see exact numbers in practice.
          </p>
          <h3>Reading a PrintCompilation line</h3>
          <pre className="terminal">{`26   10 %     4       Hot::sum @ 4 (25 bytes)
│     │  │     │       │         │    └ size of the bytecode
│     │  │     │       │         └ OSR entry: bytecode index of the loop head
│     │  │     │       └ the method
│     │  │     └ tier
│     │  └ % = on-stack replacement   (others: s synchronized, ! has handlers, n native)
│     └ compile ID
└ milliseconds since JVM start`}</pre>

          <h2>Inlining: the mother of all optimisations</h2>
          <p>
            The most important thing C2 does is copy small, hot methods into their callers. A call has a fixed cost: a new
            frame (chapter 5), argument passing, a jump and a return. For a getter or a tiny helper, that costs more than the
            method&apos;s body. But the bigger win is what comes after: once the code is in one place, every other optimisation
            can see through it.
          </p>
        </div>

        <InliningView />

        <div className="prose">
          <h2>Escape analysis: objects that never exist</h2>
          <p>
            After inlining, C2 can ask a powerful question about every <code>new</code>: does this object ever escape the
            method? If it is never stored in a field, returned, or passed to code C2 can&apos;t see, nobody else can ever observe
            it. Then the object doesn&apos;t need to exist at all: its fields can live in registers.
          </p>
        </div>

        <EscapeAnalysis />

        <div className="prose">
          <p>
            This is why small, short-lived objects like iterators, <code>Optional</code>s and records used as return values
            are often free in hot code. It is also fragile: if the method that receives the object is too big to inline,
            the object escapes, and the allocation comes back.
          </p>

          <h2>Speculation and deoptimisation</h2>
          <p>
            A static compiler must handle every case that could ever happen. C2 compiles for what <em>has</em> happened, and
            keeps an escape hatch for everything else. If an interface call site has only ever seen one class, C2 inlines
            that class&apos;s method behind a one-instruction check. If the check fails, the JVM <strong>deoptimises</strong>:
            it throws the compiled frame away, rebuilds the interpreter&apos;s view of it, and carries on in the interpreter.
          </p>
        </div>

        <Deoptimization />

        <div className="prose">
          <p>
            Other bets work the same way: a branch that has never been taken is left out of the compiled code; a class with
            no subclasses has its methods inlined, until a subclass is loaded. Deoptimisation makes all of them safe, and it is
            the reason Java&apos;s virtual calls are, in practice, rarely virtual.
          </p>
          <div className="callout">
            <strong>Why benchmarks lie:</strong> code that runs for 100 ms may never reach C2, and a loop whose result is never
            used may be optimised away entirely. Measure with a harness like JMH, which warms up, forks fresh JVMs and
            consumes results.
          </div>

          <h2>Where compiled code lives</h2>
          <p>
            Compiled methods go into the <strong>code cache</strong>, a native memory area outside the heap (240 MB by
            default with tiered compilation, <code>-XX:ReservedCodeCacheSize</code>). If it fills, the JIT stops compiling
            and the JVM logs a warning; the program keeps running, slower. The compilers run on their own threads, which you
            will meet in chapter 13: <code>C1 CompilerThread0</code> and <code>C2 CompilerThread0</code>.
          </p>

          <h2>Try it yourself</h2>
          <p>All the programs on this page are in <code>examples/m4</code> in the repo. On any JDK 17+:</p>
          <pre className="terminal">{`$ java -XX:+PrintCompilation Hot | grep Hot::
$ java -XX:+UnlockDiagnosticVMOptions -XX:+PrintInlining -XX:+PrintCompilation Shapes
$ java -Xlog:deoptimization=debug Shapes | grep total
$ java Escape  &&  java -XX:-DoEscapeAnalysis Escape
$ java -Xint Work  &&  java Work`}</pre>
          <p>
            To see the actual machine code, add <code>-XX:+PrintAssembly</code>. It needs the hsdis disassembler plugin, which
            is not bundled with the JDK.
          </p>
        </div>

        <ChapterNav n={11} />
      </section>
    </>
  );
}
