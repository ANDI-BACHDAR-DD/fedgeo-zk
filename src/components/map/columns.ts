import type { Layer } from "@deck.gl/core";
import { ArcLayer, ColumnLayer, TextLayer } from "@deck.gl/layers";
import type { RegionCode } from "@/lib/city/types";
import { shift, type LngLat } from "@/lib/geo";
import type { Lab } from "@/lib/lab-types";
import { linksOf, strongestOf } from "../lab/links";
import type { SpillScene } from "./types";

type Rgb = [number, number, number];
type Point = [number, number, number];
const SILO: readonly Rgb[] = [[34, 211, 238], [52, 211, 153], [251, 191, 36]];
const INK: Rgb = [238, 241, 248];
/** In metres on the ground: how thick a column is, how far operators at one place stand apart, and how high the busiest usual quarter of an hour reaches. Yogyakarta is wider, so the camera is further away. */
type Size = { radius: number; aside: number; height: number };
const SIZE: Record<RegionCode, Size> = { ZRH: { radius: 135, aside: 175, height: 1050 }, JOG: { radius: 180, aside: 230, height: 1500 } };
/** Among the buildings a column is as thick as a house and as high as a tower. */
const CLOSE: Size = { radius: 20, aside: 34, height: 150 };
const sizeOf = (lab: Lab, close: boolean) => (close ? CLOSE : SIZE[lab.code]);
/** A crowd can be three times the usual peak. Such a column would leave the picture. */
const MOST = 2;
const LEAST = 0.03;

export type Pillar = { index: number; name: string; silo: number; at: LngLat; peak: number };
/** Where the column of each place stands. Those of one place form a small triangle with the rails in front, where the eye looks first. */
export function pillarsOf(lab: Lab, scene: Pick<SpillScene, "week">, close = false): Pillar[] {
  const { aside } = sizeOf(lab, close);
  return lab.silos.flatMap((s, silo) => s.nodes.map((n) => {
    const angle = -Math.PI / 2 + (silo * 2 * Math.PI) / 3;
    let peak = 1;
    for (let k = n.index; k < scene.week.usual.length; k += scene.week.nodes) peak = Math.max(peak, scene.week.usual[k]!);
    return { index: n.index, name: n.name, silo, at: shift(n.at, aside * Math.cos(angle), aside * Math.sin(angle)), peak };
  }));
}
/** Now and usual, against the busiest usual quarter of an hour of the place. */
export function levelsOf({ week, step }: SpillScene, p: Pillar): { now: number; usual: number } {
  const k = step * week.nodes + p.index;
  const level = (x: number) => Math.min(MOST, Math.max(LEAST, x / p.peak));
  return { now: level(week.counts[k]!), usual: level(week.usual[k]!) };
}

/** The city as columns: solid is what was counted, the glass around it what is usual at that time, and arcs carry what one place does to the forecast of the next. */
export function columnLayers(lab: Lab, scene: SpillScene, pillars: readonly Pillar[], node: number, { calm, close }: { calm: boolean; close: boolean }): Layer[] {
  const { radius, height } = sizeOf(lab, close);
  const { step, horizon, direction } = scene;
  const levels = pillars.map((p) => levelsOf(scene, p));
  const links = linksOf(lab, node, direction);
  const near = new Set([node, ...links.map((l) => l.other)]);
  const top = (i: number): Point => [pillars[i]!.at[0], pillars[i]!.at[1], height * levels[i]!.now];
  const most = strongestOf(lab);
  const slow = calm ? {} : { getElevation: 380 };
  const color = (p: Pillar, alpha: number): [number, number, number, number] => [...SILO[p.silo]!, alpha];
  const chosen = pillars[node]!;
  const k = step * scene.week.nodes + node;
  const depth = { depthCompare: "less-equal", depthWriteEnabled: true } as const;
  return [
    new ColumnLayer<Pillar>({
      id: "columns-now", data: pillars as Pillar[], diskResolution: 6, radius: radius * 0.72, extruded: true, pickable: true, getPosition: (p) => p.at as [number, number],
      getElevation: (p) => height * levels[p.index]!.now, getFillColor: (p) => color(p, near.has(p.index) ? 255 : 130),
      material: { ambient: 0.55, diffuse: 0.7, shininess: 32 }, transitions: slow, updateTriggers: { getElevation: [step, close], getFillColor: [node, direction] }, parameters: depth,
    }),
    new ColumnLayer<Pillar>({
      id: "columns-usual", data: pillars as Pillar[], diskResolution: 6, radius, extruded: true, wireframe: true, pickable: true, getPosition: (p) => p.at as [number, number],
      getElevation: (p) => height * levels[p.index]!.usual, getFillColor: (p) => color(p, near.has(p.index) ? 34 : 16), getLineColor: (p) => (p.index === node ? [255, 255, 255, 255] : color(p, near.has(p.index) ? 190 : 70)),
      material: false, transitions: slow, updateTriggers: { getElevation: [step, close], getFillColor: [node, direction], getLineColor: [node, direction] }, parameters: { depthCompare: "less-equal", depthWriteEnabled: false },
    }),
    new ArcLayer<(typeof links)[number]>({
      id: "columns-arcs", data: links, getSourcePosition: (l) => top(direction === "from" ? node : l.other), getTargetPosition: (l) => top(direction === "from" ? l.other : node),
      getSourceColor: (l) => SILO[pillars[direction === "from" ? node : l.other]!.silo]!, getTargetColor: INK, getWidth: (l) => 1.5 + (9 * Math.abs(l.effect[horizon])) / most, widthUnits: "pixels", getHeight: 0.7,
      updateTriggers: { getSourcePosition: [step, node, direction, close], getTargetPosition: [step, node, direction, close], getSourceColor: [node, direction], getWidth: [horizon, direction, node] },
      transitions: calm ? {} : { getSourcePosition: 380, getTargetPosition: 380, getWidth: 300 },
    }),
    new TextLayer({
      id: "columns-name", data: [{ text: `${chosen.name}\n${Math.round(scene.week.counts[k]!).toLocaleString("en-US")} of ${Math.round(scene.week.usual[k]!).toLocaleString("en-US")}` }], characterSet: "auto",
      getPosition: () => [chosen.at[0], chosen.at[1], height * Math.max(levels[node]!.now, levels[node]!.usual)] as Point, getText: (d: { text: string }) => d.text, getSize: 14, getColor: INK, getPixelOffset: [0, -26], lineHeight: 1.35,
      fontFamily: "Plus Jakarta Sans Variable, system-ui, sans-serif", fontWeight: 600, background: true, getBackgroundColor: [9, 13, 22, 225], backgroundPadding: [9, 6], backgroundBorderRadius: 8, updateTriggers: { getPosition: [step, node, close] },
    }),
  ];
}

/** What a pointer over a column reads. */
export function captionOf({ week, step }: SpillScene, p: Pillar): string {
  const k = step * week.nodes + p.index;
  return `${p.name}: ${Math.round(week.counts[k]!).toLocaleString("en-US")}, usually ${Math.round(week.usual[k]!).toLocaleString("en-US")}`;
}
