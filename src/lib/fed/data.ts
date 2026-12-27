import { BINS, flowsOf } from "../city/flows";
import { REGION } from "../city/regions";
import type { RegionCode } from "../city/types";
import { FEATURES, HORIZONS, LAGS, type Graph } from "./model";

/** In the synthetic four weeks, the fourth is for testing. */
export const TRAIN_STEPS = 21 * BINS;
/**
 * Operators keep the averages of a week, but delete the records of each quarter of an hour after two days. So that is all a model can
 * learn from, and the reason why learning together pays: with weeks of records, each operator alone does as well.
 */
export const RETENTION_DAYS = 2;
const FIRST = LAGS;
const LAST = HORIZONS.at(-1)!;

export type Dataset = {
  nodes: number;
  /** How far each count is from the node's usual level at that time of the week, in standard deviations of that node. */
  deviation: Float64Array;
  usual: Float64Array;
  spread: Float64Array;
  features: Float64Array;
  /** Steps whose history and future both lie in the part they belong to. */
  train: readonly number[];
  test: readonly number[];
  graph: Graph;
  clients: readonly { client: number; silo: number; nodes: readonly number[] }[];
};

const cache = new Map<RegionCode, Dataset>();
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

/** Counts of every place in steps of 15 minutes, from midnight of a first day. */
export type Counts = { counts: Float64Array; days: number; /** 0 for Monday. */ firstWeekday: number };
/** The last quarter of the days is for testing, at least a day. With four weeks that is the fourth. */
export const testDays = (days: number) => Math.max(1, Math.floor(days / 4));

/** Every node is put on its own scale with its own first weeks, which an operator can do alone. */
export function datasetFrom(code: RegionCode, { counts, days, firstWeekday }: Counts): Dataset {
  const region = REGION[code];
  const n = region.nodes.length;
  const steps = days * BINS;
  const trainSteps = (days - testDays(days)) * BINS;
  const isWeekend = (t: number) => (firstWeekday + Math.floor(t / BINS)) % 7 >= 5;

  const usual = new Float64Array(2 * BINS * n);
  const seen = new Float64Array(2 * BINS);
  const slot = (t: number) => (isWeekend(t) ? BINS : 0) + (t % BINS);
  for (let t = 0; t < trainSteps; t++) {
    seen[slot(t)]!++;
    for (let i = 0; i < n; i++) usual[slot(t) * n + i]! += counts[t * n + i]!;
  }
  for (let s = 0; s < 2 * BINS; s++) for (let i = 0; i < n; i++) usual[s * n + i]! /= Math.max(1, seen[s]!);

  const total = new Float64Array(n);
  const spread = new Float64Array(n);
  for (let t = 0; t < trainSteps; t++) for (let i = 0; i < n; i++) { total[i]! += counts[t * n + i]!; spread[i]! += (counts[t * n + i]! - usual[slot(t) * n + i]!) ** 2; }
  for (let i = 0; i < n; i++) spread[i] = Math.sqrt(spread[i]! / trainSteps);

  // A place without records would count as a perfect forecast, so it takes no part.
  const alive = (i: number) => total[i]! >= LEAST_RECORDS && spread[i]! > 0;
  const deviation = new Float64Array(steps * n);
  for (let t = 0; t < steps; t++) for (let i = 0; i < n; i++) deviation[t * n + i] = alive(i) ? (counts[t * n + i]! - usual[slot(t) * n + i]!) / spread[i]! : 0;

  const features = new Float64Array(steps * n * FEATURES);
  for (let t = FIRST; t < steps; t++) for (let i = 0; i < n; i++) {
    const at = (t * n + i) * FEATURES;
    for (let l = 0; l < LAGS; l++) features[at + l] = deviation[(t - l) * n + i]!;
    const angle = (2 * Math.PI * (t % BINS)) / BINS;
    features[at + LAGS] = Math.sin(angle);
    features[at + LAGS + 1] = Math.cos(angle);
    features[at + LAGS + 2] = isWeekend(t) ? 1 : 0;
    features[at + LAGS + 3 + region.nodes[i]!.silo] = 1;
  }

  const graph: Graph = region.nodes.map(() => []);
  for (const e of region.edges) {
    const near = Math.exp(-e.meters / 2000);
    graph[e.from]!.push({ to: e.to, near, crossing: e.crossing });
    graph[e.to]!.push({ to: e.from, near, crossing: e.crossing });
  }
  const clients = range(0, 9).map((client) => ({ client, silo: Math.floor(client / 3), nodes: region.nodes.filter((x) => x.client === client && alive(x.index)).map((x) => x.index) }));
  return { nodes: n, deviation, usual, spread, features, train: range(Math.max(FIRST, trainSteps - RETENTION_DAYS * BINS), trainSteps - LAST), test: range(trainSteps + FIRST, steps - LAST), graph, clients };
}
const LEAST_RECORDS = 200;

export function datasetOf(code: RegionCode): Dataset {
  const known = cache.get(code);
  if (known) return known;
  const { counts, steps } = flowsOf(code);
  const data = datasetFrom(code, { counts, days: steps / BINS, firstWeekday: 0 });
  cache.set(code, data);
  return data;
}
/** From now on, and in this thread only, trainings for a city use these counts in place of the synthetic ones. */
export const replaceCounts = (code: RegionCode, counts: Counts) => { cache.set(code, datasetFrom(code, counts)); };

/** The error of a forecast that nothing will be out of the usual, on the days for testing. */
export function usualError(data: Dataset): number {
  let [sum, count] = [0, 0];
  for (const { nodes } of data.clients) for (const i of nodes) for (const t of data.test) for (const h of HORIZONS) { sum += data.deviation[(t + h) * data.nodes + i]! ** 2; count++; }
  return Math.sqrt(sum / count);
}
