import { ArcLayer, ColumnLayer, PathLayer, ScatterplotLayer } from "@deck.gl/layers";
import type { Layer } from "@deck.gl/core";
import { shift, type LngLat } from "@/lib/geo";
import type { RegionCode } from "@/lib/city/types";
import type { Lab } from "@/lib/lab-types";

type Rgb = [number, number, number];
type Point = [number, number, number];
export const VIOLET: Rgb = [129, 140, 248];
export const CRIMSON: Rgb = [251, 113, 133];
const SILO: readonly Rgb[] = [[34, 211, 238], [52, 211, 153], [251, 191, 36]];

/** Where the server hovers: metres east and north of the city's centre, and above the ground. It has no real place. A phone has no room beside the city, so there it floats lower and closer. */
const SERVER: Record<"wide" | "narrow", Record<RegionCode, readonly [number, number, number]>> = { wide: { ZRH: [4600, 2300, 2300], JOG: [6400, 3000, 3200] }, narrow: { ZRH: [-2300, 1900, 1100], JOG: [4200, 2600, 1500] } };
const BEND = 28;
const TAIL = 11;

export const FLIGHT_MS = 800;
/** Weights on their way: up from a district, down to it, or turned away at the server. */
export type Packet = { client: number; way: "up" | "down" | "refused"; from: number; hostile: boolean };
export type Stage = { server: Point; ways: Point[][]; doors: LngLat[]; /** Everything that is measured in pixels is smaller on a phone. */ size: number };

/** A path through the air from each of the nine districts to the server. */
export function stageOf(lab: Lab, room: keyof typeof SERVER): Stage {
  const [east, north, up] = SERVER[room][lab.code];
  const over = shift(lab.center, east, north);
  const server: Point = [over[0], over[1], up];
  const doors = Array.from({ length: 9 }, (_, c) => lab.silos.flatMap((s) => s.nodes).find((n) => n.client === c)!.at);
  const ways = doors.map((d) => Array.from({ length: BEND + 1 }, (_, i): Point => {
    const t = i / BEND;
    // Steep at first, then level, like something that is thrown up to a balcony.
    const height = 1 - (1 - t) ** 2;
    return [d[0] + (over[0] - d[0]) * t ** 1.35, d[1] + (over[1] - d[1]) * t ** 1.35, up * height];
  }));
  return { server, ways, doors, size: room === "wide" ? 1 : 0.6 };
}

function along(way: readonly Point[], t: number): Point {
  const at = Math.max(0, Math.min(1, t)) * BEND;
  const i = Math.min(BEND - 1, Math.floor(at));
  const f = at - i;
  const [a, b] = [way[i]!, way[i + 1]!];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
const ease = (t: number) => t * t * (3 - 2 * t);

type Scene = { stage: Stage; now: number; packets: readonly Packet[]; rings: readonly { at: Point; from: number; color: Rgb; meters: number }[]; hostile: number | null; running: boolean };
export const RING_MS = 900;
/** Many faint discs on top of each other look like light. */
const GLOW = Array.from({ length: 12 }, (_, i) => 26 + i * 5);

/** Everything that hangs in the air above the city while operators learn together. */
export function airLayers({ stage, now, packets, rings, hostile, running }: Scene): Layer[] {
  const { server, ways, size } = stage;
  const colorOf = (client: number): Rgb => (Math.floor(client / 3) === hostile ? CRIMSON : SILO[Math.floor(client / 3)]!);
  // Each packet has a short tail: the same dot, a little earlier, smaller and fainter.
  const dots = packets.flatMap((p) => {
    const t = (now - p.from) / FLIGHT_MS;
    if (t < 0 || t > 1) return [];
    const color = p.way === "down" ? VIOLET : p.hostile || p.way === "refused" ? CRIMSON : SILO[Math.floor(p.client / 3)]!;
    return Array.from({ length: TAIL }, (_, k) => {
      const s = ease(Math.max(0, t - k * 0.016));
      const place = p.way === "up" ? s : p.way === "down" ? 1 - s : 1 - 0.45 * s;
      const fade = (1 - k / TAIL) * (p.way === "refused" ? 1 - t : Math.min(1, 6 * t, 6 * (1 - t) + 0.25));
      return { position: along(ways[p.client]!, place), color: [...color, 255 * fade] as [number, number, number, number], radius: 5.5 - k * 0.42 };
    });
  });
  const waves = rings.flatMap((r) => { const t = (now - r.from) / RING_MS; return t < 0 || t > 1 ? [] : [{ at: r.at, radius: r.meters * (0.25 + 0.75 * ease(t)), color: [...r.color, 200 * (1 - t)] as [number, number, number, number] }]; });
  return [
    new PathLayer<Point[]>({ id: "air-ways", data: ways, getPath: (w) => w, getColor: (_, { index }) => [...colorOf(index), running ? 110 : 62], getWidth: 1.6, widthUnits: "pixels", updateTriggers: { getColor: [hostile, running] } }),
    new ScatterplotLayer({ id: "air-glow", data: GLOW, getPosition: () => server, getRadius: (r: number) => r * size, radiusUnits: "pixels", billboard: true, getFillColor: [...VIOLET, running ? 13 : 8], updateTriggers: { getFillColor: running } }),
    new ScatterplotLayer({ id: "air-rings", data: waves, getPosition: (w) => w.at, getRadius: (w) => w.radius, stroked: true, filled: false, getLineColor: (w) => w.color, getLineWidth: 2.5, lineWidthUnits: "pixels" }),
    new ColumnLayer({ id: "air-server", data: [server], diskResolution: 6, radius: 330, extruded: true, getPosition: (p: Point) => p, getElevation: 240, getFillColor: VIOLET, material: { ambient: 0.75, diffuse: 0.5, shininess: 40, specularColor: [200, 205, 255] } }),
    new ScatterplotLayer({ id: "air-packets", data: dots, getPosition: (d) => d.position, getFillColor: (d) => d.color, getRadius: (d) => d.radius * size, radiusUnits: "pixels", billboard: true }),
  ];
}

/** What the reference model looks at when it forecasts one place: an arc from each neighbour, as wide as its share of attention. */
export function attentionLayer(lab: Lab, node: number): Layer {
  const nodes = lab.silos.flatMap((s, silo) => s.nodes.map((n) => ({ at: n.at, silo })));
  const arcs = [...lab.silos.flatMap((s) => s.edges), ...lab.crossings.filter((c) => c.meters > 0)].flatMap((e) =>
    e.to === node ? [{ from: e.from, share: e.forward.attention[0] }] : e.from === node ? [{ from: e.to, share: e.back.attention[0] }] : []);
  return new ArcLayer<(typeof arcs)[number]>({
    id: "attention", data: arcs, getSourcePosition: (a) => nodes[a.from]!.at as [number, number], getTargetPosition: () => nodes[node]!.at as [number, number],
    getSourceColor: (a) => SILO[nodes[a.from]!.silo]!, getTargetColor: [238, 241, 248], getWidth: (a) => 1 + 9 * a.share, getHeight: 0.55, widthUnits: "pixels", updateTriggers: { getTargetPosition: node },
  });
}
