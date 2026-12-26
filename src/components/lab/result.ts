import type { LiveMethod } from "@/lib/fed/aggregate";
import type { LiveRound } from "@/lib/fed/live";
import type { Lab } from "@/lib/lab-types";
import type { Curve } from "./convergence-chart";
import type { Live } from "./use-training";

export type Choice = { method: LiveMethod; attacked: boolean; rounds: number; epsilon: number };
/** What the panel, the chart and the counters show: a training of one's own, the stored benchmark, or nothing yet. */
export type Result = {
  source: "live" | "stored" | "none"; running: boolean; curve: Curve[]; marks: { round: number; attacked: boolean }[]; round: number; rmse: number | null; local: number; oracle: number;
  /** Share of rounds in which Multi-Krum left out each client. Null when it was not at work. */
  leftOut: number[] | null; quarantined: number | null; spent: number; savedPct: number; sentBytes: number;
};

const STORED = { FED_AVG: "fedAvgRmse", FED_PROX: "fedProxRmse", MULTI_KRUM: "krumRmse" } as const;
const RECENT = 5;

/** The operator whose three districts were all left out in most of the latest rounds under Multi-Krum. One round alone proves nothing. */
export function quarantinedSilo(rounds: readonly Pick<LiveRound, "method" | "rejected">[]): number | null {
  const recent: (readonly number[])[] = [];
  for (let i = rounds.length - 1; i >= 0 && recent.length < RECENT && rounds[i]!.method === "MULTI_KRUM"; i--) recent.push(rounds[i]!.rejected);
  if (recent.length < 2) return null;
  const found = [0, 1, 2].find((s) => recent.filter((r) => [0, 1, 2].every((d) => r.includes(s * 3 + d))).length > recent.length / 2);
  return found ?? null;
}

export function resultOf(lab: Lab, choice: Choice, live: Live | null): Result {
  const { parameters, rawBytes } = lab.reference.bandwidth;
  const traffic = (rounds: number) => { const sentBytes = 2 * 4 * parameters * 9 * rounds; return { sentBytes, savedPct: 100 * (1 - sentBytes / rawBytes) }; };
  if (live) {
    const { rounds } = live;
    const last = rounds.at(-1);
    const krum = rounds.filter((r) => r.round > 0 && r.method === "MULTI_KRUM");
    return {
      source: "live", running: live.status === "running", curve: rounds.map((r) => ({ round: r.round, local: r.local, oracle: r.oracle, shared: r.rmse })),
      marks: rounds.flatMap((r, i) => (i > 1 && r.attacked !== rounds[i - 1]!.attacked ? [{ round: r.round, attacked: r.attacked }] : [])),
      round: last?.round ?? 0, rmse: last?.rmse ?? null, local: last?.local ?? 0, oracle: last?.oracle ?? 0,
      leftOut: last?.method === "MULTI_KRUM" && krum.length ? Array.from({ length: 9 }, (_, c) => krum.filter((r) => r.rejected.includes(c)).length / krum.length) : null,
      quarantined: quarantinedSilo(rounds.filter((r) => r.round > 0)), spent: last?.spent ?? 0, ...traffic(last?.round ?? 0),
    };
  }
  const any = lab.runs[0]!;
  const run = choice.rounds === any.rounds && choice.epsilon === any.epsilon ? lab.runs.find((r) => r.method === choice.method && r.attacked === choice.attacked) : undefined;
  const history = (run ?? any).history.slice(0, choice.rounds + 1);
  const left = run?.method === "MULTI_KRUM" ? (run.attacked ? lab.reference.rejections.attacked : lab.reference.rejections.clean) : null;
  const at = run ? lab.silos.findIndex((s) => s.code === run.quarantined) : -1;
  return {
    source: run ? "stored" : "none", running: false, marks: [], round: choice.rounds, rmse: run?.rmse ?? null, local: history.at(-1)!.localRmse!, oracle: history.at(-1)!.oracleRmse!,
    curve: history.map((h) => ({ round: h.round, local: h.localRmse!, oracle: h.oracleRmse!, shared: run ? h[STORED[run.method]] : null })),
    leftOut: left, quarantined: at < 0 ? null : at, spent: choice.epsilon, ...traffic(choice.rounds),
  };
}

const MATCH = 0.01;
/** One sentence about the outcome, that says no more than the numbers do. */
export function verdictOf(result: Result, choice: Choice): string {
  const { rmse, local, running, source, round } = result;
  if (source === "none") return "Nothing is stored for these settings. Run a training to see.";
  if (rmse === null || (running && round < 3)) return "The first rounds are under way.";
  if (rmse > 1.25) return running ? "The poison is taking over the shared model. Switch to Multi-Krum and watch whether it recovers." : "The poisoned updates have made the shared model useless.";
  if (running) return `Round ${round} of ${choice.rounds}.`;
  const change = 1 - rmse / local;
  if (choice.attacked) return `The shared model survived the poison${change < -0.005 ? `, but its error is ${(-100 * change).toFixed(1)}% higher than each operator alone` : ""}.`;
  const one = source === "live" ? "In this training, " : "";
  if (Math.abs(change) < (source === "live" ? MATCH : MATCH / 2)) return `${one || "On average, "}learning together and learning alone came out about even.`;
  const text = change > 0 ? `learning together lowered the error by ${(100 * change).toFixed(1)}%, without any record changing hands.` : `learning together did not pay: the error was ${(-100 * change).toFixed(1)}% higher than each operator alone.`;
  return one ? one + text : text[0]!.toUpperCase() + text.slice(1);
}
