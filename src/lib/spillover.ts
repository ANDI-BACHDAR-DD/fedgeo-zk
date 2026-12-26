import WEIGHTS from "./benchmark/reference-weights.json";
import { BINS, flowsOf } from "./city/flows";
import { REGION } from "./city/regions";
import type { Modality, RegionCode } from "./city/types";
import { datasetOf, TRAIN_STEPS } from "./fed/data";
import { HORIZONS, predict } from "./fed/model";
import { WEEK } from "./spillover-types";


/** Trouble in the test week that is worth a look, with the step of the week in which it begins. */
export type Trouble = { node: number; from: number; steps: number; kind: Modality };
/** The test week as it was counted, as it usually is, and as the reference model saw it coming. All lists run step after step, all places of a step together. */
export type TestWeek = {
  nodes: number; counts: Float32Array; usual: Float32Array;
  /** For each horizon the forecast *of* a step, made that long before it. NaN where nothing was forecast. */
  forecast: Float32Array[];
  /** Mean miss of the model and of the usual week, for each horizon and place, in passengers, rides or vehicles. */
  miss: { model: number; usual: number }[][];
  troubles: Trouble[];
};

export function referenceWeights(code: RegionCode): Float64Array[] {
  return WEIGHTS[code].map((text) => {
    const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    return Float64Array.from(new Float32Array(bytes.buffer));
  });
}

/** Runs the five stored reference models over the week they never saw, and averages them. */
export function testWeekOf(code: RegionCode): TestWeek {
  const data = datasetOf(code);
  const n = data.nodes;
  const flows = flowsOf(code);
  const counts = Float32Array.from(flows.counts.subarray(TRAIN_STEPS * n, (TRAIN_STEPS + WEEK) * n));
  const slot = (t: number) => (Math.floor(t / BINS) % 7 >= 5 ? BINS : 0) + (t % BINS);
  const usual = new Float32Array(WEEK * n);
  for (let t = 0; t < WEEK; t++) for (let i = 0; i < n; i++) usual[t * n + i] = data.usual[slot(t) * n + i]!;

  const steps = Array.from({ length: WEEK }, (_, t) => TRAIN_STEPS + t).filter((t) => t + HORIZONS[0]! < TRAIN_STEPS + WEEK);
  const models = referenceWeights(code);
  const all = models.map((w) => predict(w, data, data.graph, steps));
  const forecast = HORIZONS.map(() => new Float32Array(WEEK * n).fill(NaN));
  const miss = HORIZONS.map(() => Array.from({ length: n }, () => ({ model: 0, usual: 0 })));
  HORIZONS.forEach((ahead, q) => {
    let seen = 0;
    steps.forEach((t, s) => {
      const at = t - TRAIN_STEPS + ahead;
      if (at >= WEEK) return;
      seen++;
      for (let i = 0; i < n; i++) {
        const deviation = all.reduce((sum, y) => sum + y[(s * n + i) * HORIZONS.length + q]!, 0) / all.length;
        const k = at * n + i;
        const value = Math.max(0, usual[k]! + deviation * data.spread[i]!);
        forecast[q]![k] = value;
        miss[q]![i]!.model += Math.abs(value - counts[k]!);
        miss[q]![i]!.usual += Math.abs(usual[k]! - counts[k]!);
      }
    });
    for (const m of miss[q]!) { m.model /= seen; m.usual /= seen; }
  });
  return { nodes: n, counts, usual, forecast, miss, troubles: troublesOf(code, counts, usual) };
}

const SHOWN: readonly (readonly [Modality, number])[] = [["RAIL", 3], ["ROAD_SENSOR", 1], ["MICROMOBILITY", 1]];
/** The gravest incidents by day at places where another operator is near: three of trains, one on the road, one at the docks. */
function troublesOf(code: RegionCode, counts: Float32Array, usual: Float32Array): Trouble[] {
  const { nodes, silos, edges } = REGION[code];
  const n = nodes.length;
  const near = new Set(edges.filter((e) => e.crossing).flatMap((e) => [e.from, e.to]));
  const found = flowsOf(code).incidents.flatMap((x) => {
    const from = x.from - TRAIN_STEPS;
    const hour = (from % BINS) / 4;
    if (from < 0 || !near.has(x.node) || hour < 6.5 || hour > 20) return [];
    let [off, normal] = [0, 0];
    for (let t = from; t < Math.min(WEEK, from + 8); t++) { off += counts[t * n + x.node]! - usual[t * n + x.node]!; normal += usual[t * n + x.node]!; }
    // It has to show: people missing where trains fail and cars are stuck, and too many where a crowd comes.
    return Math.sign(off) === Math.sign(x.size) ? [{ node: x.node, from, steps: x.steps, kind: silos[nodes[x.node]!.silo]!.modality, grave: off ** 2 / normal }] : [];
  });
  return SHOWN.flatMap(([kind, many]) => {
    const places = new Set<number>();
    return found.filter((x) => x.kind === kind).sort((a, b) => b.grave - a.grave).filter((x) => !places.has(x.node) && places.add(x.node)).slice(0, many);
  }).sort((a, b) => a.from - b.from).map(({ grave: _, ...x }) => x);
}
