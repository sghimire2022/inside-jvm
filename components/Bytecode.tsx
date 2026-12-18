import data from "../lib/jvm/chapter-data.json";

type Ins = { pc: number; op: string; args?: string; ref?: string };

/** Shorten javap's constant pool comments: "Method java/io/PrintStream.println:(I)V" → "PrintStream.println(I)V". */
export function shortRef(ref?: string) {
  if (!ref) return "";
  return ref
    .replace(/^(Method|Field|InterfaceMethod|class|String|InvokeDynamic)\s+/, "")
    .replace(/java\/(lang|io)\//g, "")
    .replace(/"<init>"/g, "<init>")
    .replace(/:\(/, "(")
    .replace(/:L?([\w/$]+);?$/, " : $1")
    .replace(/#0:makeConcatWithConstants.*/, "makeConcatWithConstants(…)");
}

export function methodCode(cls: string, method: string): Ins[] {
  const c = (data.classes as Record<string, { methods: { name: string; code: Ins[] }[] }>)[cls];
  return c?.methods.find((m) => m.name === method)?.code ?? [];
}

/** A javap -c listing of one method from chapter-data.json, with optional highlighted pcs. */
export default function Bytecode({ cls, method, highlight = [], title }: { cls: string; method: string; highlight?: number[]; title?: string }) {
  const code = methodCode(cls, method);
  return (
    <div className="panel">
      <div className="panel-title">
        <span>{title ?? `${cls}.${method}`}</span>
        <span>javap -c</span>
      </div>
      <div className="snippet">
        {code.map((ins) => (
          <div key={ins.pc} className={`row${highlight.includes(ins.pc) ? " hl" : ""}`}>
            <span className="pc">{ins.pc}</span>
            <span>{ins.op}</span>
            <span className="ref" title={ins.ref}>{shortRef(ins.ref) || ins.args || ""}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
