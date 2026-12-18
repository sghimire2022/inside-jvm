import { CHAPTERS } from "../lib/chapters";

/** Previous / next chapter links at the foot of every chapter. */
export default function ChapterNav({ n }: { n: number }) {
  const prev = CHAPTERS.find((c) => c.n === n - 1);
  const next = CHAPTERS.find((c) => c.n === n + 1);
  return (
    <nav className="chapter-nav" aria-label="Chapters">
      {prev ? (
        <a className="card chapter-link" href={`/learn/${prev.slug}/`}>
          <span className="muted">← Chapter {prev.n}</span>
          <strong>{prev.title}</strong>
        </a>
      ) : <span />}
      {next && next.available ? (
        <a className="card chapter-link next" href={`/learn/${next.slug}/`}>
          <span className="muted">Chapter {next.n} →</span>
          <strong>{next.title}</strong>
        </a>
      ) : next ? (
        <a className="card chapter-link next" href="/sandbox/">
          <span className="muted">Chapter {next.n}, {next.title}, is coming soon</span>
          <strong>Meanwhile, break a heap →</strong>
        </a>
      ) : (
        <a className="card chapter-link next" href="/sandbox/">
          <span className="muted">That&apos;s the whole course</span>
          <strong>Now go break a heap →</strong>
        </a>
      )}
    </nav>
  );
}
