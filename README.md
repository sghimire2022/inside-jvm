# Inside the JVM

An interactive course and sandbox for the Java Virtual Machine, in the spirit of
[Building System](https://www.buildingsystem.org/en) and
[Designed to Scale](https://designed-to-scale.vercel.app/): warm cream, isometric
scenes, and every idea shown in motion.

## What's here (Milestones 1 to 4)

| Page | What it does |
| --- | --- |
| `/` | Landing page, chapter map (all 13 chapters live) |
| `/learn/class-files/` | **Chapter 1.** A real `Point.class`, byte by byte: hex dump, section layers and a decoder that follows constant pool references |
| `/learn/class-loading/` | **Chapter 2.** Parent delegation across five scenarios (including `Plugin cannot be cast to Plugin`), then load → verify → prepare → resolve → initialise with `Config`'s static fields and its real `<clinit>` |
| `/learn/runtime-data-areas/` | **Chapter 3.** Heap, metaspace, code cache, stacks and PC registers, as `java Point` runs; toggle a second thread |
| `/learn/stack-machine/` | **Chapter 4.** Step through real bytecode: source, `javap -c` listing, an isometric view of frames, locals and the operand stack, and a plain-language narration of every instruction |
| `/learn/method-calls/` | **Chapter 5.** All five invoke instructions on real bytecode, with vtables, itables and an invokedynamic bootstrap |
| `/learn/objects/` | **Chapter 6.** An object layout calculator (presets, editable fields, compressed pointer flags) and a mark word you can hash, age and lock |
| `/learn/allocation/` | **Chapter 7.** `new Point(3, 4)` as a pointer bump, then a live multi-thread eden simulation with TLABs on and off |
| `/learn/gc-basics/` | **Chapter 8.** Roots, tri-colour marking, sweep (and the fragmentation it leaves) and compaction on a small object graph |
| `/learn/generational-gc/` | **Chapter 9.** Two minor GCs step by step: Eden, survivor spaces, ages, the card table, promotion and premature promotion |
| `/learn/modern-collectors/` | **Chapter 10.** G1's regions, concurrent marking and mixed GCs; ZGC's concurrent relocation with load barriers; a collector comparison and real JDK 21 GC logs |
| `/learn/jit/` | **Chapter 11.** Tiered compilation replayed from a real `-XX:+PrintCompilation` log, inlining from bytecode to unrolled loop, escape analysis on/off with measured allocation, and a deoptimisation when a new class shows up |
| `/learn/threads/` | **Chapter 12.** A lost update in `count++`, a stop flag that never stops until it is `volatile`, happens-before rules, and virtual threads mounting, unmounting and pinning, with measured runs |
| `/learn/whole-picture/` | **Chapter 13.** The 34 ms of `java Hello`, moment by moment from real startup logs, mapped onto every chapter |
| `/sandbox/` | **Heap sandbox.** A live generational heap (Eden, S0/S1, old gen) with Serial, Parallel, G1 and ZGC, six scenarios, knobs, pause and occupancy charts, a GC log and four hypothesis checks |

## How the step-through stays honest

1. `examples/java/*.java` are compiled with the real `javac -g`.
2. `scripts/build-examples.mjs` runs `javap -c -l -v` and writes the bytecode,
   line tables and local variable names to `lib/jvm/examples.json` (committed, so
   the site builds without a JDK).
3. `lib/jvm/interpreter.ts` is a tiny JVM that executes that bytecode and records
   a snapshot after every instruction.
4. `npm test` runs every example through the interpreter **and** through `java`,
   and fails if the console output differs.

Chapters 1–3 and 5–7 use `examples/chapters/*.java`, compiled by
`scripts/build-chapter-data.mjs` into `lib/jvm/chapter-data.json` (the raw bytes of
`Point.class` plus `javap -c` listings). `npm test` also checks:

- the class file parser (`lib/jvm/classfile.ts`) against `javap -v`: constant count,
  version, methods, fields, bytecode lengths, and that every byte is accounted for;
- the object layout calculator (`lib/jvm/layout.ts`) against
  [JOL](https://github.com/openjdk/jol) on the local JDK, for every preset and 40
  random classes under three flag combinations (it downloads `jol-core` from Maven
  Central on first run).

To add an example: drop a `.java` file in `examples/java/`, add its title to
`META`/`ORDER` in `scripts/build-examples.mjs`, then run `npm run examples && npm test`.
The interpreter supports int arithmetic, locals, branches, `goto`, `iinc`,
`invokestatic` within the class, and `System.out.println(int)`.

Chapters 11–13 quote real JDK 21 output. The programs that produced it are in
`examples/m4/` (`Hot`, `Shapes`, `Escape`, `Work`, `Race`, `Stop`, `StopV`, `Many`, `VMem`,
`Pin`, `Hello`); each page lists the commands to reproduce it. Timings are from a
4-core Linux container and will differ on your machine.

## The heap model

`npm test` also runs `scripts/test-heap.ts`, which checks that the model keeps the
shapes the chapters promise (a leak ends in OOM under every collector, ZGC pauses
stay under 1 ms, Parallel beats ZGC on throughput for the batch job, and so on).


`lib/heap/engine.ts` is a deterministic (seeded) model, not HotSpot. Allocation is
batched into cohorts every 50 ms with three lifetimes (dies young, lives a few
seconds, never dies). Minor GCs copy live young data into the other survivor space,
promote by age or on overflow, and full GCs compact old gen. Pauses are estimated
from live bytes copied or compacted. G1 adds concurrent marking at 45% occupancy,
remark pauses, mixed GCs and a pause goal that resizes Eden. ZGC is modelled as
generational ZGC: concurrent work on a quarter of the CPU, sub-millisecond pauses
and allocation stalls when it falls behind. The UI shows these limits on the page.

## Develop

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # needs a JDK on PATH
npm run examples   # regenerate lib/jvm/examples.json and chapter-data.json (needs a JDK)
npm run build      # static export to out/
```

Deploys as a static site (`output: "export"`), so Vercel, Netlify, GitHub Pages
or any bucket works.

## Layout

```
app/                    pages (Next.js App Router)
components/iso.tsx      isometric drawing primitives (IsoBox, FloorText, WallText)
components/Stepper.tsx  shared step/play/scrub controls for chapter diagrams
components/*.tsx        one component per chapter diagram, plus the sandbox
lib/jvm/                interpreter, class file parser, object layout, generated data
lib/heap/engine.ts      generational heap simulation
lib/chapters.ts         the 13-chapter plan
examples/java/          source for the chapter 4 step-through examples
examples/chapters/      source for chapters 1-3 and 5-7
examples/m4/            programs behind the real JDK output quoted in chapters 11-13
scripts/                data builders and tests
```

## Roadmap

- **M1 (done):** chapter 4 + minimal sandbox
- **M2 (done):** chapters 1–3 and 5–7 (class files, loading, memory areas, method calls, objects, allocation)
- **M3 (done):** chapters 8–10 + G1/ZGC in the sandbox, more scenarios, more hypothesis checks
- **M4 (done):** chapters 11–13 (JIT, threads and virtual threads, the whole picture)
