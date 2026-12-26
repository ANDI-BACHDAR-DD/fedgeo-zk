import { z } from "zod";
import { REGIONS } from "./city/types";
import { LIVE_METHODS, type LiveMethod } from "./fed/aggregate";
import type { LiveRound, LiveSettings } from "./fed/live";
import { METHOD_NAMES } from "./names";

const KEY = { FED_AVG: "fedAvgRmse", FED_PROX: "fedProxRmse", MULTI_KRUM: "krumRmse", MEDIAN: "medianRmse" } as const;
const error = z.number().min(0).max(1e9);
const point = z.object({
  round: z.int().min(0).max(50), localRmse: error, oracleRmse: error, method: z.enum(LIVE_METHODS), attacked: z.boolean(), rejected: z.array(z.int().min(0).max(8)).max(9), spent: z.number().min(0).max(100),
  // The error of the shared model stands under the name of the method that was at work in that round.
  fedAvgRmse: error.optional(), fedProxRmse: error.optional(), krumRmse: error.optional(), medianRmse: error.optional(),
}).refine((p) => p[KEY[p.method]] !== undefined, "No error for this round");
export type RunPoint = z.infer<typeof point>;

/** What a browser sends to be kept: only what cannot be worked out from it. */
export const draftSchema = z.object({
  region: z.enum(REGIONS), rounds: z.int().min(1).max(30), epsilon: z.number().min(0.5).max(8), seed: z.int().min(1).max(1_000_000),
  history: z.array(point).min(2).max(31),
}).refine((r) => r.history.length === r.rounds + 1 && r.history.every((p, i) => p.round === i), "Rounds are missing");
export type Draft = z.infer<typeof draftSchema>;

export type SavedRun = {
  id: string; name: string; method: LiveMethod; rounds: number; epsilon: number; attacked: boolean; quarantined: string | null;
  rmse: number; localRmse: number; oracleRmse: number; bandwidthSavedPct: number; history: RunPoint[]; seed: number; at: string;
};

const short = (x: number) => Number(x.toPrecision(6));
export const sharedOf = (p: RunPoint) => p[KEY[p.method]]!;
export const draftOf = ({ region, rounds, epsilon, seed }: LiveSettings, made: readonly LiveRound[]): Draft => ({
  region, rounds, epsilon, seed,
  history: made.map((r) => ({ round: r.round, localRmse: short(r.local), oracleRmse: short(r.oracle), method: r.method, attacked: r.attacked, rejected: [...r.rejected], spent: short(r.spent), [KEY[r.method]]: short(r.rmse) })),
});
/** Back into what the panel and the chart draw. */
export const roundsOf = (run: Pick<SavedRun, "history">): LiveRound[] => run.history.map((p) => ({ round: p.round, rmse: sharedOf(p), local: p.localRmse, oracle: p.oracleRmse, method: p.method, attacked: p.attacked, rejected: p.rejected, spent: p.spent, scores: [], lengths: [] }));

/** "FedAvg, then Multi-Krum, poisoned from round 8". Round 0 is the untrained model and says nothing. */
export function nameOf(history: readonly RunPoint[]): string {
  const rounds = history.slice(1);
  const methods = rounds.filter((p, i) => p.method !== rounds[i - 1]?.method).map((p) => METHOD_NAMES[p.method]);
  const chain = methods.length > 3 ? `${methods[0]}, changed ${methods.length - 1} times, then ${methods.at(-1)}` : methods.join(", then ");
  const first = rounds.find((p) => p.attacked);
  const last = rounds.findLast((p) => p.attacked);
  if (!first || !last) return chain;
  if (first.round === 1 && last.round === rounds.length) return `${chain}, poisoned`;
  if (last.round === rounds.length) return `${chain}, poisoned from round ${first.round}`;
  return `${chain}, poisoned in rounds ${first.round} to ${last.round}`;
}
