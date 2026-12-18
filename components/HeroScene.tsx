import { IsoBox, iso } from "./iso";

const U = 26;

function Label({ x, y, z, text }: { x: number; y: number; z: number; text: string }) {
  const [px, py] = iso(x, y, z, U);
  const w = text.length * 7 + 16;
  return (
    <g transform={`translate(${px} ${py - 18})`}>
      <line x1={0} y1={8} x2={0} y2={18} stroke="#2b2420" strokeWidth={1.2} />
      <rect x={-w / 2} y={-11} width={w} height={20} rx={10} fill="#fbf6ef" stroke="#2b2420" strokeWidth={1.2} />
      <text x={0} y={0} textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={600} fontFamily="var(--sans)" fill="#2b2420">
        {text}
      </text>
    </g>
  );
}

/** The landing page illustration: the JVM's runtime areas as a tiny isometric city. */
export default function HeroScene() {
  // Objects living on the heap: [x, y, colour]
  const objects: [number, number, string][] = [
    [1, 3.5, "#f2b47e"], [2, 3.5, "#f2b47e"], [3.2, 3.6, "#e07a3f"], [1.2, 4.7, "#f2b47e"],
    [2.4, 4.8, "#f2b47e"], [4.2, 4.4, "#e07a3f"], [3.4, 5.6, "#f2b47e"], [1.4, 5.8, "#d8cdbf"],
    [4.4, 5.7, "#f2b47e"], [2.5, 6, "#d8cdbf"],
  ];
  return (
    <svg viewBox="-190 -90 440 340" role="img" aria-label="Illustration of the JVM's parts as isometric buildings: class loader, metaspace, thread stacks, heap and execution engine">
      <IsoBox x={0} y={0} z={-0.4} w={10} d={7.2} h={0.4} unit={U} color="#efe3d3" />
      <IsoBox x={0.5} y={0.5} w={2} d={1.6} h={1.1} unit={U} color="#8fc1b8" />
      <IsoBox x={3.1} y={0.5} w={2.4} d={1.6} h={0.7} unit={U} color="#e3b04b" />
      {[6.4, 7.5, 8.6].map((x, i) => (
        <IsoBox key={x} x={x} y={0.6} w={0.8} d={0.8} h={1.6 + i * 0.5} unit={U} color="#c4ddd7" />
      ))}
      <IsoBox x={0.5} y={3} z={0} w={5} d={3.7} h={0.12} unit={U} color="#f7d3b3" />
      {objects.map(([x, y, c], i) => (
        <IsoBox key={i} x={x} y={y} z={0.12} w={0.6} d={0.6} h={0.6} unit={U} color={c} />
      ))}
      <IsoBox x={6.6} y={3.4} w={2.9} d={2.6} h={1.3} unit={U} color="#d8cdbf" />
      <IsoBox x={7.3} y={4.1} z={1.3} w={1.4} d={1.2} h={0.5} unit={U} color="#e07a3f" />

      <Label x={1.5} y={1.3} z={1.1} text="Class loader" />
      <Label x={4.3} y={1.3} z={0.7} text="Metaspace" />
      <Label x={7.9} y={1} z={2.6} text="Thread stacks" />
      <Label x={3} y={4.85} z={0.8} text="Heap" />
      <Label x={8} y={4.7} z={1.8} text="Execution engine" />
    </svg>
  );
}
