import type { Horizons } from "@/lib/benchmark/types";
import type { Lab } from "@/lib/lab-types";
import type { Direction } from "./use-spillover";

export type Link = { other: number; meters: number; crossing: boolean; attention: Horizons; effect: Horizons };
/** Every place that is linked to one, and what the reference model learned about the link in the direction asked for. */
export function linksOf(lab: Lab, node: number, direction: Direction): Link[] {
  const all = [...lab.silos.flatMap((s) => s.edges.map((e) => ({ ...e, crossing: false }))), ...lab.crossings.map((e) => ({ ...e, crossing: true }))];
  return all.flatMap(({ from, to, meters, crossing, forward, back }) => {
    if (from !== node && to !== node) return [];
    // "forward" is how `from` bears on the forecast of `to`.
    const reading = (direction === "from") === (from === node) ? forward : back;
    return [{ other: from === node ? to : from, meters, crossing, ...reading }];
  });
}
/** The strongest effect anywhere in the city, so that widths can be compared from place to place. */
export const strongestOf = (lab: Lab) => Math.max(...[...lab.silos.flatMap((s) => s.edges), ...lab.crossings].flatMap((e) => [...e.forward.effect, ...e.back.effect].map(Math.abs)));
