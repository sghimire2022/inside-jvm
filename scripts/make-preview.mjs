// Copies the static export (out/) into preview/ with every internal URL made
// relative, so the site also works when it is served from a sub-path (for
// example a hosted preview) rather than the root of a domain.
import { cpSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const src = join(root, "out");
const dst = join(root, "preview");
rmSync(dst, { recursive: true, force: true });
cpSync(src, dst, { recursive: true });
// Some hosts reserve names starting with "_".
renameSync(join(dst, "_next"), join(dst, "assets"));
for (const p of ["404", "404.html"]) rmSync(join(dst, p), { recursive: true, force: true });

const ROUTES = [
  "learn/class-files/", "learn/class-loading/", "learn/runtime-data-areas/", "learn/stack-machine/",
  "learn/method-calls/", "learn/objects/", "learn/allocation/", "learn/gc-basics/", "learn/generational-gc/",
  "learn/modern-collectors/", "learn/jit/", "learn/threads/", "learn/whole-picture/", "sandbox/", "",
];
function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
for (const file of walk(dst)) {
  if (file.endsWith(".txt")) { rmSync(file); continue; }
  let s = readFileSync(file, "utf8");
  if (file.endsWith(".html")) {
    const depth = relative(dst, file).split(sep).length - 1;
    const rel = depth ? "../".repeat(depth) : "./";
    s = s.replaceAll("/_next/", `${rel}assets/`);
    // href="/route/" in markup and \"href\":\"/route/\" in the hydration payload
    for (const r of ROUTES) {
      s = s.replaceAll(`href="/${r}"`, `href="${rel}${r}"`);
      s = s.replaceAll(`\\"href\\":\\"/${r}\\"`, `\\"href\\":\\"${rel}${r}\\"`);
    }
  } else if (file.endsWith(".js")) {
    // webpack's public path: derive it from where the runtime script itself was loaded.
    s = s.replace('r.p="/_next/"', 'r.p=(document.currentScript&&document.currentScript.src.replace(/static\\/chunks\\/.*$/,""))||"/assets/"');
    s = s.replaceAll("/_next/", "/assets/");
  }
  writeFileSync(file, s);
}
console.log("preview/ written");
