import { PolygonLayer } from "@deck.gl/layers";
import { cellToBoundary, cellToLatLng } from "h3-js";
import type { Trip } from "@/lib/green/rules";
import type { DenseScene, ProofScene } from "./types";

type Rgb = [number, number, number];
type Column = { cell: string; meters: number; color: Rgb };
const VIOLET: Rgb = [129, 140, 248];
const MINT: Rgb = [52, 211, 153];
const ROSE: Rgb = [251, 113, 133];
const GREY: Rgb = [154, 166, 189];
/** All cells look the same to the auditor, so they are all drawn the same. */
export const SAME_M = 260;

/** The wallet knows how far the trip went in each cell. Violet counts, grey lies outside the corridor, rose was driven. */
export function columnsOf(trip: Trip, corridor: readonly string[]): Column[] {
  const inside = new Set(corridor);
  const by = new Map<string, Column>();
  for (const s of trip.segments) {
    const counts = s.emission === "LOW" && inside.has(s.cell);
    const c = by.get(s.cell) ?? { cell: s.cell, meters: 0, color: GREY };
    c.meters += s.metres;
    if (counts) c.color = VIOLET; else if (s.emission === "HIGH" && c.color !== VIOLET) c.color = ROSE;
    by.set(s.cell, c);
  }
  return [...by.values()];
}
export const toneOf = (verdict: ProofScene["verdict"]): Rgb => (verdict === null ? VIOLET : verdict ? MINT : ROSE);

/** A little smaller than the cell. Walls of neighbours in the same place would flicker. */
function outline(cell: string): [number, number][] {
  const [lat, lng] = cellToLatLng(cell);
  return cellToBoundary(cell, true).map(([x, y]) => [lng + (x! - lng) * 0.95, lat + (y! - lat) * 0.95]);
}

/** Hexagons as glass columns: in the wallet as high as the metres covered there, for the auditor every cell of the corridor alike. */
export function hexagonLayer(trip: Trip, corridor: readonly string[], { side, verdict }: ProofScene, calm: boolean) {
  const auditor = side === "auditor";
  const tone = toneOf(verdict);
  return new PolygonLayer<Column>({
    id: `hexagons-${side}`,
    data: auditor ? corridor.map((cell) => ({ cell, meters: SAME_M, color: tone })) : columnsOf(trip, corridor),
    getPolygon: (c) => outline(c.cell),
    extruded: true, wireframe: true,
    getElevation: (c) => (auditor ? c.meters : 60 + c.meters * 0.4),
    getFillColor: (c) => [...c.color, auditor ? 70 : 105],
    getLineColor: (c) => [...c.color, 235],
    material: { ambient: 0.75, diffuse: 0.45, shininess: 40 },
    updateTriggers: { getFillColor: [verdict], getLineColor: [verdict] },
    transitions: calm ? {} : { getElevation: { duration: 700, enter: () => [0] }, getFillColor: 400 },
    parameters: { depthCompare: "less-equal", depthWriteEnabled: true },
  });
}

/** One hue, from dark to light with the value. */
export const shade = (share: number): Rgb => [52 + 120 * share, 50 + 145 * share, 150 + 105 * share].map(Math.round) as Rgb;
export type Heap = { cell: string; value: number; near: string };
/** An import as columns on hexagons. Every column is as high as its number, measured against the largest. */
export function densityLayer({ cells, near, values, most }: DenseScene, height: number, calm: boolean) {
  const share = (h: Heap) => h.value / (most || 1);
  return new PolygonLayer<Heap>({
    id: "density", data: cells.map((cell, i) => ({ cell, value: values[i]!, near: near[i]! })), getPolygon: (h) => outline(h.cell), extruded: true, wireframe: true, pickable: true,
    getElevation: (h) => (h.value ? 40 + height * share(h) : 0),
    // The eye tells small numbers apart by their shade, which height alone would hide.
    getFillColor: (h) => [...shade(Math.sqrt(share(h))), h.value ? 205 : 0], getLineColor: (h) => [199, 210, 254, h.value ? 120 : 0],
    material: { ambient: 0.7, diffuse: 0.55, shininess: 60, specularColor: [40, 45, 80] }, updateTriggers: { getElevation: [values], getFillColor: [values], getLineColor: [values] },
    transitions: calm ? {} : { getElevation: { duration: 500, enter: () => [0] } }, parameters: { depthCompare: "less-equal", depthWriteEnabled: true },
  });
}
export const captionOfHeap = (h: Heap, unit: string) => `${h.value.toLocaleString("en-US")} ${unit}\n${h.near}`;
