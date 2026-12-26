import { BINS, flowsOf, isWeekend, STEPS } from "../city/flows";
import { REGION } from "../city/regions";
import type { RegionCode } from "../city/types";
import { FEATURES, HORIZONS, LAGS, type Graph } from "./model";

/** The fourth week is for testing. */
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

/** Every node is put on its own scale with its own first three weeks, which an operator can do alone. */
export function datasetOf(code: RegionCode): Dataset {
  const known = cache.get(code);
  if (known) return known;
  const { counts, nodes: n } = flowsOf(code);
  const region = REGION[code];

  const usual = new Float64Array(2 * BINS * n);
  const seen = new Float64Array(2 * BINS);
  const slot = (t: number) => (isWeekend(t) ? BINS : 0) + (t % BINS);
  for (let t = 0; t < TRAIN_STEPS; t++) {
    seen[slot(t)]!++;
    for (let i = 0; i < n; i++) usual[slot(t) * n + i]! += counts[t * n + i]!;
  }
  for (let s = 0; s < 2 * BINS; s++) for (let i = 0; i < n; i++) usual[s * n + i]! /= seen[s]!;

  const spread = new Float64Array(n);
  for (let t = 0; t < TRAIN_STEPS; t++) for (let i = 0; i < n; i++) spread[i]! += (counts[t * n + i]! - usual[slot(t) * n + i]!) ** 2;
  for (let i = 0; i < n; i++) spread[i] = Math.sqrt(spread[i]! / TRAIN_STEPS);

  const deviation = new Float64Array(STEPS * n);
  for (let t = 0; t < STEPS; t++) for (let i = 0; i < n; i++) deviation[t * n + i] = (counts[t * n + i]! - usual[slot(t) * n + i]!) / spread[i]!;

  const features = new Float64Array(STEPS * n * FEATURES);
  for (let t = FIRST; t < STEPS; t++) for (let i = 0; i < n; i++) {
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
  const clients = range(0, 9).map((client) => ({ client, silo: Math.floor(client / 3), nodes: region.nodes.filter((x) => x.client === client).map((x) => x.index) }));
  const data = { nodes: n, deviation, usual, spread, features, train: range(Math.max(FIRST, TRAIN_STEPS - RETENTION_DAYS * BINS), TRAIN_STEPS - LAST), test: range(TRAIN_STEPS + FIRST, STEPS - LAST), graph, clients };
  cache.set(code, data);
  return data;
}
