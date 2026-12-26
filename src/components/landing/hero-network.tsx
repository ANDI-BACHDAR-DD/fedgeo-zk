import { cellToBoundary } from "h3-js";
import { REGION } from "@/lib/city/regions";
import { SILO_COLOR } from "@/lib/demo/dataset";
import { chainage, pointAlong, type LngLat } from "@/lib/geo";
import { corridorOf } from "@/lib/green/corridor";

const [W, H] = [1200, 900];
const TILT = 0.72;

/** Zurich with its three operators, drawn from the same data as the lab. Weights travel from each of them to the shared model. */
export function HeroNetwork() {
  const { nodes, edges, silos } = REGION.ZRH;
  const center: LngLat = [8.527, 47.382];
  const k = 1 / Math.cos((center[1] * Math.PI) / 180);
  const at = ([lng, lat]: LngLat): [number, number] => [W / 2 + (lng - center[0] - 0.004) * 9200, H * 0.6 - (lat - center[1]) * 9200 * k * TILT];
  const path = (line: readonly LngLat[]) => { const along = chainage(line); const n = Math.max(2, Math.min(24, Math.ceil(along.at(-1)! / 220))); return "M" + Array.from({ length: n }, (_, i) => at(pointAlong(line, along, (along.at(-1)! * i) / (n - 1))).map((v) => v.toFixed(1)).join(" ")).join("L"); };
  const hub: [number, number] = [W / 2 + 60, 118];
  const anchors = silos.map((s) => { const own = nodes.filter((n) => n.silo === s.index); return at(own[[3, 1, 5][s.index]!]!.at); });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden>
      <defs>
        <radialGradient id="hub"><stop offset="0" stopColor="#818cf8" stopOpacity="0.55" /><stop offset="1" stopColor="#818cf8" stopOpacity="0" /></radialGradient>
        <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7" /></filter>
      </defs>
      {corridorOf("ZRH").map((c) => <polygon key={c} points={cellToBoundary(c, true).map((p) => at(p as unknown as LngLat).map((v) => v.toFixed(1)).join(",")).join(" ")} fill="#818cf8" fillOpacity="0.035" stroke="#818cf8" strokeOpacity="0.16" />)}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g filter="url(#soft)" opacity="0.6">{edges.filter((e) => !e.crossing).map((e, i) => <path key={i} d={path(e.line)} stroke={SILO_COLOR[silos[nodes[e.from]!.silo]!.modality]} strokeWidth="5" />)}</g>
        {edges.filter((e) => !e.crossing).map((e, i) => <path key={i} d={path(e.line)} stroke={SILO_COLOR[silos[nodes[e.from]!.silo]!.modality]} strokeWidth="1.8" strokeOpacity="0.85" />)}
      </g>
      {nodes.map((n) => { const [x, y] = at(n.at); return <circle key={n.id} cx={x + [0, -6, 6][n.silo]!} cy={y + [-6, 4, 4][n.silo]!} r="4.5" fill={SILO_COLOR[silos[n.silo]!.modality]} stroke="#05070c" strokeWidth="1.5" />; })}
      <circle cx={hub[0]} cy={hub[1]} r="120" fill="url(#hub)" />
      {anchors.map(([x, y], i) => {
        const d = `M${x.toFixed(0)} ${y.toFixed(0)}Q${((x + hub[0]) / 2 + (x < hub[0] ? -40 : 90)).toFixed(0)} ${(hub[1] + 20).toFixed(0)} ${hub[0]} ${hub[1]}`;
        const color = SILO_COLOR[silos[i]!.modality];
        return (
          <g key={i}>
            <path d={d} fill="none" stroke={color} strokeOpacity="0.4" strokeWidth="1.5" strokeDasharray="2 6" />
            {[0, 1].map((n) => <circle key={n} r="5" fill={color} className="packet" style={{ offsetPath: `path("${d}")`, animationDelay: `${i * 0.5 + n * 1.8}s`, opacity: 0 }} />)}
          </g>
        );
      })}
      <polygon points={[0, 1, 2, 3, 4, 5].map((i) => `${(hub[0] + 24 * Math.sin((i * Math.PI) / 3)).toFixed(1)},${(hub[1] - 24 * Math.cos((i * Math.PI) / 3)).toFixed(1)}`).join(" ")} fill="#818cf8" />
    </svg>
  );
}
