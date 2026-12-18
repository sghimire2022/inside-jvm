export interface Chapter {
  n: number;
  slug: string;
  title: string;
  summary: string;
  available: boolean;
}

export const CHAPTERS: Chapter[] = [
  { n: 1, slug: "class-files", title: "From .java to .class", summary: "What javac produces: magic numbers, the constant pool, methods.", available: false },
  { n: 2, slug: "class-loading", title: "Class loading", summary: "Loaders, parent delegation, and load → link → initialise.", available: false },
  { n: 3, slug: "runtime-data-areas", title: "Runtime data areas", summary: "Heap, metaspace, thread stacks and PC registers, mapped out.", available: false },
  { n: 4, slug: "stack-machine", title: "The stack machine", summary: "Step through real bytecode as it pushes, pops, jumps and calls.", available: true },
  { n: 5, slug: "method-calls", title: "Method calls & dispatch", summary: "Frames, invokevirtual, and how vtables pick the right method.", available: false },
  { n: 6, slug: "objects", title: "Objects in memory", summary: "Headers, mark words, padding and compressed pointers.", available: false },
  { n: 7, slug: "allocation", title: "Allocation & TLABs", summary: "Why new is cheap: bump pointers and thread-local buffers.", available: false },
  { n: 8, slug: "gc-basics", title: "Garbage collection basics", summary: "Roots, reachability, mark, sweep and compact.", available: false },
  { n: 9, slug: "generational-gc", title: "Generational GC", summary: "Eden, survivors, promotion: the bet that most objects die young.", available: false },
  { n: 10, slug: "modern-collectors", title: "G1 & ZGC", summary: "Regions, concurrent marking, and pauses under a millisecond.", available: false },
  { n: 11, slug: "jit", title: "The JIT compiler", summary: "Interpreter → C1 → C2, inlining, escape analysis, deoptimisation.", available: false },
  { n: 12, slug: "threads", title: "Threads & virtual threads", summary: "The memory model, volatile, and carriers for a million threads.", available: false },
  { n: 13, slug: "whole-picture", title: "The whole picture", summary: "Everything that happens when you type java Hello.", available: false },
];
