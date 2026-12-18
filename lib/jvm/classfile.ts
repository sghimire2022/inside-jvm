// A small parser for the Java class file format (JVMS chapter 4). It keeps the
// byte range of every structure so the explorer can map hex bytes to meaning.

export type SectionId = "magic" | "version" | "pool" | "access" | "classes" | "interfaces" | "fields" | "methods" | "attributes";

export const SECTIONS: { id: SectionId; title: string; color: string; blurb: string }[] = [
  { id: "magic", title: "Magic number", color: "#e07a3f", blurb: "Four bytes, always CAFEBABE. A JVM refuses any file that does not start with them." },
  { id: "version", title: "Version", color: "#e3b04b", blurb: "Minor and major version. Major 65 means Java 21. An older JVM rejects a newer major version with UnsupportedClassVersionError." },
  { id: "pool", title: "Constant pool", color: "#8fc1b8", blurb: "Every name, string, number and reference the class uses, stored once and pointed at by index. Usually the biggest part of the file." },
  { id: "access", title: "Access flags", color: "#c9a0dc", blurb: "public, final, interface, abstract and friends, packed into two bytes of bit flags." },
  { id: "classes", title: "This & super", color: "#f2b47e", blurb: "Two indexes into the constant pool: the name of this class and of its superclass." },
  { id: "interfaces", title: "Interfaces", color: "#b8c97a", blurb: "A count, then one constant pool index per interface the class implements." },
  { id: "fields", title: "Fields", color: "#9cb6d9", blurb: "Each field: flags, a name index, a type descriptor index and its own attributes." },
  { id: "methods", title: "Methods", color: "#e8a3a3", blurb: "Each method: flags, name, descriptor, and a Code attribute holding the bytecode itself." },
  { id: "attributes", title: "Class attributes", color: "#d8cdbf", blurb: "Extra facts about the class, like the source file name or nest members." },
];

export interface Region {
  start: number;
  end: number; // exclusive
  section: SectionId;
  label: string;
  detail: string;
  /** Index of the constant, field or method this region belongs to, if any. */
  ref?: string;
}

export interface Constant {
  index: number;
  tag: number;
  kind: string;
  /** Human readable value, with references resolved. */
  text: string;
  /** Raw indexes this constant points to. */
  refs: number[];
  start: number;
  end: number;
}

export interface Attribute {
  name: string;
  start: number;
  end: number;
  summary: string;
  bytecode?: { start: number; end: number; maxStack: number; maxLocals: number };
}

export interface Member {
  access: number;
  flags: string[];
  name: string;
  descriptor: string;
  start: number;
  end: number;
  attributes: Attribute[];
}

export interface ParsedClass {
  bytes: Uint8Array;
  minor: number;
  major: number;
  constants: (Constant | undefined)[];
  access: string[];
  thisClass: string;
  superClass: string;
  interfaces: string[];
  fields: Member[];
  methods: Member[];
  attributes: Attribute[];
  regions: Region[];
}

const TAGS: Record<number, string> = {
  1: "Utf8", 3: "Integer", 4: "Float", 5: "Long", 6: "Double", 7: "Class", 8: "String", 9: "Fieldref",
  10: "Methodref", 11: "InterfaceMethodref", 12: "NameAndType", 15: "MethodHandle", 16: "MethodType",
  17: "Dynamic", 18: "InvokeDynamic", 19: "Module", 20: "Package",
};

const CLASS_FLAGS: [number, string][] = [
  [0x0001, "public"], [0x0010, "final"], [0x0020, "super"], [0x0200, "interface"], [0x0400, "abstract"],
  [0x1000, "synthetic"], [0x2000, "annotation"], [0x4000, "enum"], [0x8000, "module"],
];
const MEMBER_FLAGS: [number, string][] = [
  [0x0001, "public"], [0x0002, "private"], [0x0004, "protected"], [0x0008, "static"], [0x0010, "final"],
  [0x0020, "synchronized"], [0x0040, "volatile/bridge"], [0x0080, "transient/varargs"], [0x0100, "native"],
  [0x0400, "abstract"], [0x0800, "strict"], [0x1000, "synthetic"], [0x4000, "enum"],
];

function flagNames(v: number, table: [number, string][]) {
  return table.filter(([bit]) => v & bit).map(([, n]) => n);
}

export function hex(n: number, width: number) {
  return n.toString(16).toUpperCase().padStart(width, "0");
}

export function decodeBase64(b64: string): Uint8Array {
  if (typeof atob === "function") return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new Uint8Array(Buffer.from(b64, "base64"));
}

/** Decode the JVM's "modified UTF-8" (close enough to UTF-8 for ordinary class names). */
function utf8(bytes: Uint8Array) {
  return new TextDecoder().decode(bytes);
}

export function parseClassFile(bytes: Uint8Array): ParsedClass {
  let p = 0;
  const regions: Region[] = [];
  const u1 = () => bytes[p++];
  const u2 = () => (p += 2, (bytes[p - 2] << 8) | bytes[p - 1]);
  const u4 = () => (p += 4, ((bytes[p - 4] << 24) | (bytes[p - 3] << 16) | (bytes[p - 2] << 8) | bytes[p - 1]) >>> 0);
  const region = (start: number, section: SectionId, label: string, detail: string, ref?: string) =>
    regions.push({ start, end: p, section, label, detail, ref });

  const magic = u4();
  if (magic !== 0xcafebabe) throw new Error("Not a class file: missing CAFEBABE");
  region(0, "magic", "Magic number", "0xCAFEBABE, the signature of every class file.");
  const minor = u2();
  region(4, "version", "Minor version", `${minor}. Non-zero only for preview features.`);
  const major = u2();
  region(6, "version", "Major version", `${major}, which means Java ${major - 44}.`);

  // ---- constant pool ----
  let s = p;
  const count = u2();
  region(s, "pool", "Constant pool count", `${count}: entries are numbered 1 to ${count - 1}. Index 0 is never used.`);
  const raw: (Constant | undefined)[] = [undefined];
  for (let i = 1; i < count; i++) {
    s = p;
    const tag = u1();
    const kind = TAGS[tag] ?? `tag ${tag}`;
    let text = "";
    const refs: number[] = [];
    switch (tag) {
      case 1: {
        const len = u2();
        text = utf8(bytes.slice(p, p + len));
        p += len;
        break;
      }
      case 3: text = String(u4() | 0); break;
      case 4: { const v = new DataView(bytes.buffer, bytes.byteOffset + p, 4).getFloat32(0); p += 4; text = `${v}f`; break; }
      case 5: { const v = new DataView(bytes.buffer, bytes.byteOffset + p, 8).getBigInt64(0); p += 8; text = `${v}L`; break; }
      case 6: { const v = new DataView(bytes.buffer, bytes.byteOffset + p, 8).getFloat64(0); p += 8; text = `${v}d`; break; }
      case 7: case 8: case 16: case 19: case 20: refs.push(u2()); break;
      case 9: case 10: case 11: case 12: refs.push(u2(), u2()); break;
      case 15: { const k = u1(); refs.push(u2()); text = `kind ${k}`; break; }
      case 17: case 18: { const bsm = u2(); refs.push(u2()); text = `bootstrap #${bsm}`; break; }
      default: throw new Error(`Unknown constant tag ${tag} at byte ${s}`);
    }
    raw[i] = { index: i, tag, kind, text, refs, start: s, end: p };
    if (tag === 5 || tag === 6) raw[++i] = undefined; // 8-byte constants take two slots
  }

  const resolve = (i: number, depth = 0): string => {
    const c = raw[i];
    if (!c || depth > 4) return `#${i}`;
    switch (c.tag) {
      case 1: case 3: case 4: case 5: case 6: return c.text;
      case 7: return resolve(c.refs[0], depth + 1);
      case 8: return `"${resolve(c.refs[0], depth + 1)}"`;
      case 9: case 10: case 11: return `${resolve(c.refs[0], depth + 1)}.${resolve(c.refs[1], depth + 1)}`;
      case 12: return `${resolve(c.refs[0], depth + 1)}:${resolve(c.refs[1], depth + 1)}`;
      case 16: return resolve(c.refs[0], depth + 1);
      case 18: case 17: return `${c.text} ${resolve(c.refs[0], depth + 1)}`;
      default: return c.text || `#${i}`;
    }
  };
  for (const c of raw) {
    if (!c) continue;
    if (c.tag !== 1 && c.tag !== 3 && c.tag !== 4 && c.tag !== 5 && c.tag !== 6) c.text = resolve(c.index);
    const pointer = c.refs.length ? ` → ${c.refs.map((r) => `#${r}`).join(", ")}` : "";
    regions.push({
      start: c.start, end: c.end, section: "pool", label: `#${c.index} ${c.kind}`,
      detail: `${c.kind}${pointer}: ${c.tag === 1 ? `"${c.text}"` : c.text}`, ref: `cp${c.index}`,
    });
  }
  const name = (i: number) => (raw[i]?.tag === 1 ? raw[i]!.text : resolve(i));

  // ---- class header ----
  s = p;
  const accessBits = u2();
  const access = flagNames(accessBits, CLASS_FLAGS);
  region(s, "access", "Access flags", `0x${hex(accessBits, 4)}: ${access.join(", ")}`);
  s = p;
  const thisIdx = u2();
  region(s, "classes", "This class", `#${thisIdx} → ${resolve(thisIdx)}`, `cp${thisIdx}`);
  s = p;
  const superIdx = u2();
  region(s, "classes", "Super class", `#${superIdx} → ${resolve(superIdx)}`, `cp${superIdx}`);

  s = p;
  const ifCount = u2();
  region(s, "interfaces", "Interfaces count", `${ifCount}`);
  const interfaces: string[] = [];
  for (let i = 0; i < ifCount; i++) {
    s = p;
    const idx = u2();
    interfaces.push(resolve(idx));
    region(s, "interfaces", "Interface", `#${idx} → ${resolve(idx)}`, `cp${idx}`);
  }

  // ---- attributes (shared by fields, methods and the class) ----
  const readAttributes = (section: SectionId, owner: string): Attribute[] => {
    const countStart = p;
    const n = u2();
    if (owner === "Class") region(countStart, section, "Attributes count", `${n}`);
    const out: Attribute[] = [];
    for (let i = 0; i < n; i++) {
      const start = p;
      const nameIdx = u2();
      const len = u4();
      const attrName = name(nameIdx);
      const bodyEnd = p + len;
      const attr: Attribute = { name: attrName, start, end: bodyEnd, summary: `${len} bytes` };
      if (attrName === "Code") {
        const maxStack = u2();
        const maxLocals = u2();
        const codeLen = u4();
        region(start, section, `${owner}: Code header`, `Code attribute, ${len} bytes. max_stack = ${maxStack}, max_locals = ${maxLocals}, then ${codeLen} bytes of bytecode.`);
        const cs = p;
        p += codeLen;
        region(cs, section, `${owner}: bytecode`, `${codeLen} bytes of instructions. These are the opcodes chapter 4 steps through.`);
        attr.bytecode = { start: cs, end: p, maxStack, maxLocals };
        attr.summary = `max_stack ${maxStack}, max_locals ${maxLocals}, ${codeLen} bytes of bytecode`;
        const rest = p;
        p = bodyEnd;
        if (p > rest) region(rest, section, `${owner}: Code tables`, "The exception table and nested attributes such as LineNumberTable, which maps bytecode offsets back to source lines.");
      } else {
        p = bodyEnd;
        let summary = `${len} bytes`;
        if (attrName === "SourceFile") summary = name((bytes[start + 6] << 8) | bytes[start + 7]);
        if (attrName === "ConstantValue") summary = resolve((bytes[start + 6] << 8) | bytes[start + 7]);
        attr.summary = summary;
        region(start, section, `${owner}: ${attrName}`, `${attrName} attribute: ${summary}.`);
      }
      out.push(attr);
    }
    return out;
  };

  const readMembers = (section: SectionId, kind: string): Member[] => {
    const cs = p;
    const n = u2();
    region(cs, section, `${kind} count`, `${n}`);
    const out: Member[] = [];
    for (let i = 0; i < n; i++) {
      const start = p;
      const acc = u2();
      const nameIdx = u2();
      const descIdx = u2();
      const flags = flagNames(acc, MEMBER_FLAGS);
      const memberName = name(nameIdx);
      const descriptor = name(descIdx);
      p += 2; // attributes_count, re-read by readAttributes
      region(start, section, `${kind.slice(0, -1)} ${memberName}`, `${flags.join(" ") || "package-private"} ${memberName} ${descriptor}: name #${nameIdx}, descriptor #${descIdx}.`, `cp${nameIdx}`);
      p -= 2;
      const attributes = readAttributes(section, memberName);
      out.push({ access: acc, flags, name: memberName, descriptor, start, end: p, attributes });
    }
    return out;
  };

  const fields = readMembers("fields", "Fields");
  const methods = readMembers("methods", "Methods");
  const attributes = readAttributes("attributes", "Class");
  if (p !== bytes.length) throw new Error(`Trailing bytes: parsed ${p} of ${bytes.length}`);

  regions.sort((a, b) => a.start - b.start || b.end - a.end);
  return {
    bytes, minor, major, constants: raw, access, thisClass: resolve(thisIdx), superClass: resolve(superIdx),
    interfaces, fields, methods, attributes, regions,
  };
}

/** The region that owns a byte (the innermost one if they nest). */
export function regionAt(regions: Region[], offset: number): number {
  let best = -1;
  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    if (r.start <= offset && offset < r.end && (best < 0 || r.end - r.start <= regions[best].end - regions[best].start)) best = i;
  }
  return best;
}
