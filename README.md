# Inside the JVM

An interactive course and sandbox for the Java Virtual Machine, in the spirit of
[Building System](https://www.buildingsystem.org/en) and
[Designed to Scale](https://designed-to-scale.vercel.app/): warm cream, isometric
scenes, and every idea shown in motion.

## What's here (Milestone 1)

| Page | What it does |
| --- | --- |
| `/` | Landing page, chapter map (13 chapters planned) |
| `/learn/stack-machine/` | **Chapter 4.** Step through real bytecode: source, `javap -c` listing, an isometric view of frames, locals and the operand stack, and a plain-language narration of every instruction |
| `/sandbox/` | **Heap sandbox.** A live generational heap (Eden, S0/S1, old gen) with Serial and Parallel collectors, knobs, scenarios, pause and occupancy charts, a GC log and hypothesis checks |

## How the step-through stays honest

1. `examples/java/*.java` are compiled with the real `javac -g`.
2. `scripts/build-examples.mjs` runs `javap -c -l -v` and writes the bytecode,
   line tables and local variable names to `lib/jvm/examples.json` (committed, so
   the site builds without a JDK).
3. `lib/jvm/interpreter.ts` is a tiny JVM that executes that bytecode and records
   a snapshot after every instruction.
4. `npm test` runs every example through the interpreter **and** through `java`,
   and fails if the console output differs.

To add an example: drop a `.java` file in `examples/java/`, add its title to
`META`/`ORDER` in `scripts/build-examples.mjs`, then run `npm run examples && npm test`.
The interpreter supports int arithmetic, locals, branches, `goto`, `iinc`,
`invokestatic` within the class, and `System.out.println(int)`.

## The heap model

`lib/heap/engine.ts` is a deterministic (seeded) model, not HotSpot. Allocation is
batched into cohorts every 50 ms with three lifetimes (dies young, lives a few
seconds, never dies). Minor GCs copy live young data into the other survivor space,
promote by age or on overflow, and full GCs compact old gen. Pauses are estimated
from live bytes copied or compacted. The UI shows these limits on the page.

## Develop

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # needs a JDK on PATH
npm run examples   # regenerate lib/jvm/examples.json (needs a JDK)
npm run build      # static export to out/
```

Deploys as a static site (`output: "export"`), so Vercel, Netlify, GitHub Pages
or any bucket works.

## Layout

```
app/                    pages (Next.js App Router)
components/iso.tsx      isometric drawing primitives (IsoBox, FloorText, WallText)
components/StackMachine.tsx
components/HeapSandbox.tsx
components/HeroScene.tsx
lib/jvm/                bytecode types, interpreter, generated examples
lib/heap/engine.ts      generational heap simulation
lib/chapters.ts         the 13-chapter plan
examples/java/          source for the step-through examples
scripts/                example builder and interpreter test
```

## Roadmap

- **M1 (this):** chapter 4 + minimal sandbox
- **M2:** chapters 1–3 and 5–7 (class files, loading, memory areas, objects)
- **M3:** chapters 8–10 + G1/ZGC in the sandbox, templates, more hypothesis checks
- **M4:** chapters 11–13 (JIT, threads, the whole picture)
