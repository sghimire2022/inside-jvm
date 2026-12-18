/**
 * A strip of real JVM log output, revealed line by line as a diagram steps forward.
 * Lines up to `upto` are shown; the ones in `on` are highlighted.
 */
export default function LogPanel({ title, lines, upto, on = [], command }: {
  title: string;
  lines: string[];
  upto: number;
  on?: number[];
  command?: string;
}) {
  return (
    <div className="panel">
      <div className="panel-title"><span>{title}</span><span className="muted">real JDK 21 output</span></div>
      <div className="log" aria-label={title}>
        {command && <span className="ln cmd">$ {command}</span>}
        {lines.map((l, i) => (
          <span key={i} className={`ln${i > upto ? " hidden" : on.includes(i) ? " on" : ""}`}>{l}</span>
        ))}
      </div>
    </div>
  );
}
