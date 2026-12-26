import { normals, poisson, random } from "../random";
import { REGION } from "./regions";
import type { Modality, RegionCode } from "./types";

/** Four weeks in steps of 15 minutes, from a Monday at midnight. */
export const DAYS = 28;
export const BINS = 96;
export const STEPS = DAYS * BINS;
export const isWeekend = (step: number) => Math.floor(step / BINS) % 7 >= 5;

/** Trouble that begins at a place of its own accord: a failed train, a crash, a crowd at the docks. What it does to other places is not listed here. */
export type Incident = { node: number; /** First step and how many steps it lasts. */ from: number; steps: number; /** Push on the logarithm of the count in every step. */ size: number };

export type Flows = { steps: number; nodes: number; /** Passages per 15 minutes, step after step, all nodes of a step together. */ counts: Float64Array; /** What a normal day would have had. */ usual: Float64Array; incidents: Incident[] };

const bell = (hour: number, at: number, width: number) => Math.exp(-0.5 * ((hour - at) / width) ** 2);
/** The shape of a day by what a place is used for. Assumptions, in the pattern of commuter cities. */
const DAY: Record<string, { week: (h: number) => number; weekend: number }> = {
  TRANSIT_HUB: { week: (h) => 0.3 * bell(h, 13, 5) + 0.95 * bell(h, 7.7, 1) + bell(h, 17.4, 1.3), weekend: 0.65 },
  WORK_EDU: { week: (h) => 0.25 * bell(h, 13, 4) + bell(h, 8.3, 0.9) + 0.35 * bell(h, 12.3, 0.8) + 0.9 * bell(h, 17.2, 1.2), weekend: 0.3 },
  RESIDENTIAL: { week: (h) => 0.25 * bell(h, 13, 5) + bell(h, 7.3, 1) + 0.95 * bell(h, 18.1, 1.5), weekend: 0.7 },
  COMMERCIAL: { week: (h) => 0.8 * bell(h, 14.5, 3.2) + 0.5 * bell(h, 17.6, 1.2), weekend: 1.1 },
  LEISURE: { week: (h) => 0.6 * bell(h, 15.5, 3) + 0.6 * bell(h, 20, 1.8), weekend: 1.4 },
};
const PASSING: readonly (readonly [string, number])[] = [["TRANSIT_HUB", 1.2], ["RESIDENTIAL", 0.6]];

/** People, rides or vehicles in the busiest 15 minutes at a place of average weight. Assumptions of a plausible order, not counts. */
const PEAK: Record<RegionCode, Record<Modality, number>> = {
  ZRH: { RAIL: 900, MICROMOBILITY: 45, ROAD_SENSOR: 260 },
  JOG: { RAIL: 240, MICROMOBILITY: 45, ROAD_SENSOR: 520 },
};
/** Places that the weights get wrong for one operator. */
const SIZE: Record<string, number> = { "SBB_RAIL:hb": 3, "SBB_RAIL:uetliberg": 0.2 };
const NOISE: Record<Modality, number> = { RAIL: 0.035, MICROMOBILITY: 0.06, ROAD_SENSOR: 0.05 };

/**
 * How trouble moves on, planted on purpose so that a model can be checked against it. A disturbance keeps part of itself from step to
 * step, spreads along an operator's own network after 15 minutes, and crosses to other operators: when trains fail, bikes at the same
 * place are taken 15 minutes later, and the streets fill after 30.
 */
export const SPREAD = { keep: 0.62, along: 0.24, railToBike: -0.5, railToRoad: -0.32, roadToBike: 0.15 } as const;

const cache = new Map<RegionCode, Flows>();

/** Synthetic flows for a region. No operator's data is in here. */
export function flowsOf(code: RegionCode): Flows {
  const known = cache.get(code);
  if (known) return known;
  const { nodes, edges, silos } = REGION[code];
  const n = nodes.length;
  const uniform = random(code === "ZRH" ? 20_260_101 : 20_260_202);
  const normal = normals(uniform);
  const kind = nodes.map((x) => silos[x.silo]!.modality);

  const around = nodes.map((): { j: number; meters: number }[] => []);
  const across = nodes.map((): { j: number; lag: 1 | 2; factor: number }[] => []);
  for (const e of edges) for (const [i, j] of [[e.from, e.to], [e.to, e.from]] as const) {
    if (!e.crossing) { around[i]!.push({ j, meters: e.meters }); continue; }
    const near = 1 - e.meters / 1500;
    if (kind[j] === "RAIL" && kind[i] === "MICROMOBILITY") across[i]!.push({ j, lag: 1, factor: SPREAD.railToBike * near });
    if (kind[j] === "RAIL" && kind[i] === "ROAD_SENSOR") across[i]!.push({ j, lag: 2, factor: SPREAD.railToRoad * near });
    if (kind[j] === "ROAD_SENSOR" && kind[i] === "MICROMOBILITY") across[i]!.push({ j, lag: 1, factor: SPREAD.roadToBike * near });
  }

  const usual = new Float64Array(STEPS * n);
  nodes.forEach((x, i) => {
    const uses = x.uses.length ? x.uses : PASSING;
    const weight = uses.reduce((s, [, w]) => s + w, 0);
    const peak = PEAK[code][kind[i]!] * Math.sqrt(weight / 2) * (SIZE[x.id] ?? 1);
    for (let t = 0; t < STEPS; t++) {
      const h = ((t % BINS) + 0.5) / 4;
      let level = 0;
      for (const [use, w] of uses) {
        const day = DAY[use]!;
        level += (w / weight) * (isWeekend(t) ? day.weekend * (0.75 * bell(h, 14.5, 4)) : day.week(h));
      }
      usual[t * n + i] = peak * (0.025 + level);
    }
  });

  const state = new Float64Array(STEPS * n);
  const counts = new Float64Array(STEPS * n);
  const trouble = new Float64Array(n);
  const left = new Int32Array(n);
  const incidents: Incident[] = [];
  let rain = 0;
  let rainLeft = 0;
  for (let t = 0; t < STEPS; t++) {
    const bin = t % BINS;
    const awake = bin >= 24 && bin < 88;
    if (rainLeft > 0) rainLeft--; else { rain = 0; if (uniform() < 1 / 130) { rain = 0.4 + 0.6 * uniform(); rainLeft = 6 + Math.floor(uniform() * 26); } }
    for (let i = 0; i < n; i++) {
      const k = kind[i]!;
      if (left[i]! > 0) left[i]!--;
      else {
        trouble[i] = 0;
        // A failed train, a crash on the road, or a crowd that nobody expected at the bike docks.
        if (awake && uniform() < (k === "RAIL" ? 1 / 100 : 1 / 120)) {
          trouble[i] = k === "RAIL" ? -0.2 - 0.25 * uniform() : k === "ROAD_SENSOR" ? -0.12 - 0.15 * uniform() : 0.12 + 0.18 * uniform();
          left[i] = 2 + Math.floor(uniform() * 5);
          incidents.push({ node: i, from: t, steps: left[i]! + 1, size: trouble[i]! });
        }
      }
      let z = NOISE[k] * normal() + trouble[i]! + rain * (k === "MICROMOBILITY" ? -0.16 : k === "ROAD_SENSOR" ? 0.04 : 0.02);
      if (t > 1) {
        z += SPREAD.keep * state[(t - 1) * n + i]!;
        for (const { j } of around[i]!) z += (SPREAD.along / around[i]!.length) * state[(t - 1) * n + j]!;
        for (const { j, lag, factor } of across[i]!) z += factor * state[(t - lag) * n + j]!;
      }
      const at = t * n + i;
      state[at] = Math.max(-1.6, Math.min(1.1, z));
      counts[at] = poisson(usual[at]! * Math.exp(state[at]!), uniform, normal);
    }
  }
  const flows = { steps: STEPS, nodes: n, counts, usual, incidents };
  cache.set(code, flows);
  return flows;
}
