import { BINS, flowsOf } from "../city/flows";
import type { RegionCode } from "../city/types";
import { METHODS, type Method } from "../fed/aggregate";
import { datasetOf, RETENTION_DAYS, TRAIN_STEPS } from "../fed/data";
import { HORIZONS, meanAttention, meanEffect, PARAMETERS } from "../fed/model";
import { sigmaFor } from "../fed/privacy";
import { BATCH, federated, LOCAL_STEPS, reference, ROUNDS, type Round } from "../fed/train";
import type { Condition, RegionBenchmark } from "./types";

export const SEEDS = [1, 2, 3, 4, 5];
export const EPSILON = 4;
export const ATTACKER = 2;
const BUDGETS = [0.5, 1, 2, 4, 8, null];

const mean = (x: readonly number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const round = (x: number, digits = 4) => Number(x.toFixed(digits));
const curve = (runs: readonly (readonly number[])[], at: number) => round(mean(runs.map((r) => r[at]!)));

/** One raw record: time, pseudonym, longitude, latitude, station, speed. */
export const RECORD_BYTES = 32;
/** Weights travel as 32-bit numbers, from the server to every client and back, in every round. */
export const federatedBytes = (rounds: number, clients: number) => 2 * 4 * PARAMETERS * rounds * clients;

export function bandwidthOf(region: RegionCode, rounds: number): RegionBenchmark["bandwidth"] {
  const { counts, nodes } = flowsOf(region);
  const from = (TRAIN_STEPS - RETENTION_DAYS * BINS) * nodes;
  const rawRecords = counts.slice(from, TRAIN_STEPS * nodes).reduce((a, b) => a + b, 0);
  return { parameters: PARAMETERS, federatedBytes: federatedBytes(rounds, 9), rawBytes: rawRecords * RECORD_BYTES, rawRecords, aggregateBytes: 2 * RETENTION_DAYS * BINS * nodes };
}

/** What the central reference model learned about each pair of neighbours, averaged over the seeds, so that it does not hang on one random start. */
export function spilloverOf(region: RegionCode, models: readonly Float64Array[]): RegionBenchmark["spillover"] {
  const data = datasetOf(region);
  const looks = models.map((w) => meanAttention(w, data, data.graph, data.test));
  // Every second hour of the test week, between six and ten.
  const awake = data.test.filter((t) => t % 8 === 0 && t % BINS >= 24 && t % BINS < 88);
  const effects = models.map((w) => meanEffect(w, data, data.graph, awake));
  const at = (from: readonly number[][][][], i: number, k: number): [number, number, number] => [0, 1, 2].map((q) => round(mean(from.map((l) => l[i]![k]![q]!)), 3)) as [number, number, number];
  return data.graph.flatMap((near, i) => near.map((x, k) => ({ node: i, neighbour: x.to, attention: at(looks, i, k), effect: at(effects, i, k) })));
}

export function benchmark(region: RegionCode, say: (what: string) => void = () => {}): RegionBenchmark {
  const data = datasetOf(region);
  const local = SEEDS.map((s) => reference(region, "LOCAL", ROUNDS, s).rmse);
  const central = SEEDS.map((s) => reference(region, "CENTRAL", ROUNDS, s));
  const oracle = central.map((c) => c.rmse);
  say("references");
  const trained = (method: Method, attacker: number | null, epsilon: number | null = EPSILON) => SEEDS.map((seed): Round[] => [...federated({ region, method, rounds: ROUNDS, epsilon, attacker, seed })]);

  const condition = (attacker: number | null): Condition => {
    const runs = Object.fromEntries(METHODS.map((m) => [m, trained(m, attacker)])) as Record<Method, Round[][]>;
    say(attacker === null ? "clean" : "attacked");
    const by = (m: Method) => runs[m].map((r) => r.map((x) => x.rmse));
    const rejections = Array.from({ length: 9 }, (_, c) => round(mean(runs.MULTI_KRUM.flatMap((r) => r.slice(1).map((x) => (x.rejected.includes(c) ? 1 : 0)))), 3));
    return {
      attacked: attacker !== null, rejections,
      history: Array.from({ length: ROUNDS + 1 }, (_, i) => ({ round: i, localRmse: curve(local, i), oracleRmse: curve(oracle, i), fedAvgRmse: curve(by("FED_AVG"), i), fedProxRmse: curve(by("FED_PROX"), i), krumRmse: curve(by("MULTI_KRUM"), i) })),
      final: Object.fromEntries(METHODS.map((m) => [m, by(m).map((r) => round(r.at(-1)!))])) as Record<Method, number[]>,
    };
  };
  const clean = condition(null);
  const attacked = condition(ATTACKER);
  const privacy = BUDGETS.map((epsilon) => ({ epsilon, rmse: epsilon === EPSILON ? round(mean(clean.final.FED_AVG)) : round(mean(trained("FED_AVG", null, epsilon).map((r) => r.at(-1)!.rmse))) }));
  say("privacy");

  let [sum, count] = [0, 0];
  for (const t of data.test) for (const h of HORIZONS) for (let i = 0; i < data.nodes; i++) { sum += data.deviation[(t + h) * data.nodes + i]! ** 2; count++; }
  return {
    seeds: SEEDS.length, rounds: ROUNDS, epsilon: EPSILON, sigma: round(sigmaFor(EPSILON, BATCH / data.train.length, ROUNDS * LOCAL_STEPS), 3), usualRmse: round(Math.sqrt(sum / count)),
    localFinal: local.map((r) => round(r.at(-1)!)), oracleFinal: oracle.map((r) => round(r.at(-1)!)), clean, attacked, privacy, bandwidth: bandwidthOf(region, ROUNDS), spillover: spilloverOf(region, central.map((c) => c.weights[0]!)),
  };
}
