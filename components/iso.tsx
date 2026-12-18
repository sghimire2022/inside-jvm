// Isometric drawing helpers shared by every scene on the site.
import type { ReactNode, SVGProps } from "react";

const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;

/** Project a point in grid space (x right-back, y left-back, z up) to screen space. */
export function iso(x: number, y: number, z: number, unit: number): [number, number] {
  return [(x - y) * COS * unit, (x + y) * SIN * unit - z * unit];
}

function pts(points: [number, number][]) {
  return points.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");
}

/** Darken (amt < 0) or lighten (amt > 0) a #rrggbb colour. */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) =>
    Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt),
  );
  return `#${ch.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

export interface BoxProps {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  unit: number;
  color: string;
  stroke?: string;
  strokeWidth?: number;
  /** Content drawn on the top face, centred (e.g. a number). */
  label?: ReactNode;
  labelSize?: number;
  labelColor?: string;
  opacity?: number;
  /** Paint the label flat onto the top face instead of upright. */
  flatLabel?: boolean;
}

/** A solid isometric box with three shaded faces. */
export function IsoBox({ x, y, z = 0, w, d, h, unit, color, stroke = "#2b2420", strokeWidth = 1.2, label, labelSize, labelColor = "#2b2420", opacity, flatLabel = false }: BoxProps) {
  const P = (a: number, b: number, c: number) => iso(a, b, c, unit);
  const top = [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)];
  const left = [P(x, y + d, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x, y + d, z)];
  const right = [P(x + w, y, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x + w, y, z)];
  const common: SVGProps<SVGPolygonElement> = { stroke, strokeWidth, strokeLinejoin: "round" };
  const [cx, cy] = P(x + w / 2, y + d / 2, z + h);
  return (
    <g opacity={opacity}>
      {h > 0 && <polygon points={pts(left)} fill={shade(color, -0.12)} {...common} />}
      {h > 0 && <polygon points={pts(right)} fill={shade(color, -0.26)} {...common} />}
      <polygon points={pts(top)} fill={color} {...common} />
      {label !== undefined && (
        <text
          x={cx}
          y={cy}
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily="var(--mono)"
          fontWeight={700}
          fontSize={labelSize ?? unit * 0.42}
          fill={labelColor}
          transform={flatLabel ? `matrix(${COS} ${SIN} ${-COS} ${SIN} ${cx - COS * cx + COS * cy} ${cy - SIN * cx - SIN * cy})` : undefined}
        >
          {label}
        </text>
      )}
    </g>
  );
}

/** Text lying flat on the ground plane, like a label painted on the floor. */
export function FloorText({ x, y, z = 0, unit, children, size = 12, color = "#4a3f37", anchor = "middle", weight = 600 }: {
  x: number; y: number; z?: number; unit: number; children: ReactNode; size?: number; color?: string; anchor?: "start" | "middle" | "end"; weight?: number;
}) {
  const [px, py] = iso(x, y, z, unit);
  // Shear text onto the x axis of the floor.
  return (
    <text
      x={0}
      y={0}
      textAnchor={anchor}
      dominantBaseline="central"
      fontFamily="var(--sans)"
      fontWeight={weight}
      fontSize={size}
      fill={color}
      transform={`translate(${px} ${py}) matrix(${COS} ${SIN} ${-COS} ${SIN} 0 0)`}
    >
      {children}
    </text>
  );
}

/** Text lying on the front-left wall direction (along the x axis, upright). */
export function WallText({ x, y, z = 0, unit, children, size = 12, color = "#4a3f37", anchor = "middle", weight = 600 }: {
  x: number; y: number; z?: number; unit: number; children: ReactNode; size?: number; color?: string; anchor?: "start" | "middle" | "end"; weight?: number;
}) {
  const [px, py] = iso(x, y, z, unit);
  return (
    <text
      x={0}
      y={0}
      textAnchor={anchor}
      dominantBaseline="central"
      fontFamily="var(--sans)"
      fontWeight={weight}
      fontSize={size}
      fill={color}
      transform={`translate(${px} ${py}) matrix(${COS} ${SIN} 0 1 0 0)`}
    >
      {children}
    </text>
  );
}
