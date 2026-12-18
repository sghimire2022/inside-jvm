// HotSpot's object layout for JDK 15+ (the FieldLayoutBuilder rules), checked
// against JOL on JDK 21 by scripts/test-layout.ts.
//
// Rules: fields are sorted by size, largest first (declaration order breaks ties),
// primitives before references, and each one goes into the first gap after the
// header that is big enough and suitably aligned. The object is padded to 8 bytes.

export type FieldType = "boolean" | "byte" | "char" | "short" | "int" | "float" | "long" | "double" | "ref";

export interface FieldSpec {
  name: string;
  type: FieldType;
}

export interface LayoutOptions {
  compressedOops: boolean; // -XX:+UseCompressedOops (default for heaps under 32 GB)
  compressedClassPointers: boolean; // -XX:+UseCompressedClassPointers (default)
}

export interface Block {
  offset: number;
  size: number;
  kind: "mark" | "klass" | "length" | "field" | "elements" | "gap" | "padding";
  label: string;
  type?: FieldType;
}

export interface Layout {
  blocks: Block[];
  size: number;
  headerSize: number;
  dataBytes: number;
  wasted: number;
}

export const TYPE_SIZE: Record<Exclude<FieldType, "ref">, number> = {
  boolean: 1, byte: 1, char: 2, short: 2, int: 4, float: 4, long: 8, double: 8,
};

export function sizeOf(t: FieldType, o: LayoutOptions) {
  return t === "ref" ? (o.compressedOops ? 4 : 8) : TYPE_SIZE[t];
}

const align = (n: number, a: number) => Math.ceil(n / a) * a;

function header(o: LayoutOptions): Block[] {
  const klass = o.compressedClassPointers ? 4 : 8;
  return [
    { offset: 0, size: 8, kind: "mark", label: "mark word" },
    { offset: 8, size: klass, kind: "klass", label: "class pointer" },
  ];
}

/** Fill the space between blocks with gap blocks and pad the end to 8 bytes. */
function finish(blocks: Block[], headerSize: number): Layout {
  blocks.sort((a, b) => a.offset - b.offset);
  const out: Block[] = [];
  let at = 0;
  for (const b of blocks) {
    if (b.offset > at) out.push({ offset: at, size: b.offset - at, kind: "gap", label: "gap" });
    out.push(b);
    at = Math.max(at, b.offset + b.size);
  }
  const size = Math.max(16, align(at, 8));
  if (size > at) out.push({ offset: at, size: size - at, kind: "padding", label: "padding" });
  const dataBytes = out.filter((b) => b.kind === "field" || b.kind === "elements").reduce((s, b) => s + b.size, 0);
  const wasted = out.filter((b) => b.kind === "gap" || b.kind === "padding").reduce((s, b) => s + b.size, 0);
  return { blocks: out, size, headerSize, dataBytes, wasted };
}

export function layoutObject(fields: FieldSpec[], o: LayoutOptions): Layout {
  const blocks = header(o);
  const headerSize = 8 + blocks[1].size;
  const order = fields
    .map((f, i) => ({ f, i, size: sizeOf(f.type, o), ref: f.type === "ref" }))
    .sort((a, b) => Number(a.ref) - Number(b.ref) || b.size - a.size || a.i - b.i);
  const used: [number, number][] = [[0, headerSize]];
  for (const { f, size } of order) {
    // First fit: try every aligned offset from the end of the header.
    let off = align(headerSize, size);
    for (;;) {
      const clash = used.find(([s, e]) => off < e && off + size > s);
      if (!clash) break;
      off = align(clash[1], size);
    }
    used.push([off, off + size]);
    blocks.push({ offset: off, size, kind: "field", label: f.name, type: f.type });
  }
  return finish(blocks, headerSize);
}

export function layoutArray(elem: FieldType, length: number, o: LayoutOptions): Layout {
  const blocks = header(o);
  const lengthOffset = 8 + blocks[1].size;
  blocks.push({ offset: lengthOffset, size: 4, kind: "length", label: "length" });
  // On JDK 21 the first element always starts on an 8-byte boundary.
  const base = align(lengthOffset + 4, 8);
  const es = sizeOf(elem, o);
  if (length > 0) blocks.push({ offset: base, size: es * length, kind: "elements", label: `${length} × ${elem === "ref" ? "reference" : elem}`, type: elem });
  return finish(blocks, base);
}

export interface Preset {
  id: string;
  label: string;
  fields?: FieldSpec[];
  array?: { elem: FieldType; length: number };
  note: string;
}

export const PRESETS: Preset[] = [
  { id: "object", label: "new Object()", fields: [], note: "No fields at all, and it still costs 16 bytes: 12 of header, 4 of padding." },
  { id: "integer", label: "Integer", fields: [{ name: "value", type: "int" }], note: "The int fits in the 4 bytes after the header, so a boxed int costs 16 bytes to hold 4." },
  { id: "long", label: "Long", fields: [{ name: "value", type: "long" }], note: "A long must start on an 8-byte boundary, so it can't use the 4-byte gap at offset 12." },
  { id: "point", label: "Point", fields: [{ name: "x", type: "int" }, { name: "y", type: "int" }], note: "Our Point from chapter 3: 20 bytes of real content, padded to 24." },
  { id: "string", label: "String", fields: [{ name: "value", type: "ref" }, { name: "coder", type: "byte" }, { name: "hash", type: "int" }, { name: "hashIsZero", type: "boolean" }], note: "The String object is only the wrapper. The characters live in a separate byte[] that value points to." },
  { id: "messy", label: "Mixed bag", fields: [{ name: "flag", type: "boolean" }, { name: "id", type: "long" }, { name: "count", type: "int" }, { name: "owner", type: "ref" }, { name: "kind", type: "byte" }], note: "Declared in a bad order on purpose. The JVM reorders the fields: count jumps into the gap at 12, before id." },
  { id: "ints", label: "int[3]", array: { elem: "int", length: 3 }, note: "Arrays carry a 4-byte length after the class pointer." },
  { id: "bytes", label: "byte[10]", array: { elem: "byte", length: 10 }, note: "10 bytes of data, 16 of header, padded to 32." },
  { id: "refs", label: "Object[4]", array: { elem: "ref", length: 4 }, note: "An array of references holds only pointers. Each element points to its own separate object." },
];
