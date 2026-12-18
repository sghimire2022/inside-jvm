import HeroScene from "../components/HeroScene";
import { CHAPTERS } from "../lib/chapters";

export default function Home() {
  return (
    <>
      <section className="wrap hero">
        <div>
          <div className="eyebrow">An interactive course</div>
          <h1>Inside the JVM</h1>
          <p className="lede">
            See how Java really runs. Step through real bytecode one instruction at a time, then break a heap on purpose and
            watch the garbage collector fight back.
          </p>
          <div className="hero-actions">
            <a className="btn" href="/learn/class-files/">Start the course →</a>
            <a className="btn secondary" href="/sandbox/">Open the heap sandbox</a>
          </div>
        </div>
        <HeroScene />
      </section>

      <section className="wrap section">
        <div className="two-up">
          <a href="/learn/class-files/" className="card feature">
            <span className="pill live">Course</span>
            <h3>Step through it</h3>
            <p className="muted">
              Each chapter is one animated diagram you scrub through. The examples are compiled with the real javac, and a tiny
              interpreter runs their bytecode so every step is computed, not drawn by hand.
            </p>
          </a>
          <a href="/sandbox/" className="card feature">
            <span className="pill live">Sandbox</span>
            <h3>Break it</h3>
            <p className="muted">
              Turn the knobs on a simulated generational heap: allocation rate, object lifetimes, heap size, collector. Find
              the setting where pauses explode, or leak memory until it runs out.
            </p>
          </a>
        </div>
      </section>

      <section className="wrap section" id="chapters">
        <div className="eyebrow">Chapters</div>
        <h2>From source file to running program</h2>
        <p className="muted prose">All 13 chapters are live, from the class file to the JIT, virtual threads and everything that happens when you type <code>java Hello</code>.</p>
        <div className="chapters">
          {CHAPTERS.map((c) =>
            c.available ? (
              <a key={c.n} href={`/learn/${c.slug}/`} className="card chapter available">
                <span className="num">{c.n}</span>
                <div>
                  <h4>{c.title} <span className="pill live" style={{ marginLeft: 4 }}>live</span></h4>
                  <p>{c.summary}</p>
                </div>
              </a>
            ) : (
              <div key={c.n} className="card chapter soon">
                <span className="num">{c.n}</span>
                <div>
                  <h4>{c.title}</h4>
                  <p>{c.summary}</p>
                </div>
              </div>
            ),
          )}
        </div>
      </section>
    </>
  );
}
