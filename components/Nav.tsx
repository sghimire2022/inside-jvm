"use client";

import { usePathname } from "next/navigation";
import { IsoBox } from "./iso";

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-22 -26 44 44" aria-hidden="true">
      <IsoBox x={0} y={0} z={0} w={1} d={1} h={1} unit={18} color="#e07a3f" strokeWidth={1.4} />
    </svg>
  );
}

export default function Nav() {
  const path = usePathname();
  const is = (p: string) => (path?.includes(p) ? "page" : undefined);
  return (
    <header className="nav">
      <div className="wrap">
        <a href="/" className="brand">
          <Logo />
          Inside the JVM
        </a>
        <nav className="nav-links" aria-label="Main">
          <a href="/learn/stack-machine/" aria-current={is("/learn")}>Course</a>
          <a href="/sandbox/" aria-current={is("/sandbox")}>Heap sandbox</a>
        </nav>
      </div>
    </header>
  );
}
