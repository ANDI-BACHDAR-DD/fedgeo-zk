import { describe, expect, it } from "vitest";
import { quarantinedSilo, resultOf, verdictOf, type Choice } from "@/components/lab/result";
import type { Live } from "@/components/lab/use-training";
import { BENCHMARKS } from "@/lib/benchmark";
import { buildLab } from "@/lib/demo/dataset";
import { coordinateMedian } from "@/lib/fed/aggregate";
import { LiveTraining, type LiveRound, type LiveSettings } from "@/lib/fed/live";

const settings: LiveSettings = { region: "ZRH", method: "FED_AVG", rounds: 20, epsilon: 4, attacked: false, seed: 1 };
const run = (change: Partial<LiveSettings> = {}, after: (round: number, training: LiveTraining) => void = () => {}, clients: number[] = []) => {
  const training = new LiveTraining({ ...settings, ...change }, (c) => clients.push(c));
  const rounds: LiveRound[] = [];
  for (let r = training.next(); r; r = training.next()) { rounds.push(r); after(r.round, training); }
  return rounds;
};

describe("the coordinate-wise median", () => {
  it("takes the middle of every weight on its own", () => {
    expect([...coordinateMedian([[1, 30], [2, 10], [900, 20]].map((x) => Float64Array.from(x)))]).toEqual([2, 20]);
    expect([...coordinateMedian([[1], [2], [4], [9]].map((x) => Float64Array.from(x)))]).toEqual([3]);
  });
  it("does not follow a minority that sends rubbish", () => {
    expect([...coordinateMedian([[1], [2], [3], [NaN], [Infinity]].map((x) => Float64Array.from(x)))]).toEqual([3]);
  });
});

describe("a live training", () => {
  it("gives the stored benchmark for the same seed, with both references beside it", () => {
    const clients: number[] = [];
    const rounds = run({}, undefined, clients);
    const b = BENCHMARKS.ZRH;
    expect(rounds.map((r) => r.round)).toEqual(Array.from({ length: 21 }, (_, i) => i));
    expect(rounds.at(-1)!.rmse).toBeCloseTo(b.clean.final.FED_AVG[0]!, 4);
    expect(rounds.at(-1)!.local).toBeCloseTo(b.localFinal[0]!, 4);
    expect(rounds.at(-1)!.oracle).toBeCloseTo(b.oracleFinal[0]!, 4);
    expect(clients).toEqual(Array.from({ length: 180 }, (_, i) => i % 9));
  }, 60_000);

  it("spends its privacy budget round by round, and never more than was granted", () => {
    const spent = run({ rounds: 5, epsilon: 2 }).map((r) => r.spent);
    expect(spent[0]).toBe(0);
    for (let i = 1; i < spent.length; i++) expect(spent[i]).toBeGreaterThan(spent[i - 1]!);
    expect(spent.at(-1)).toBeCloseTo(2, 3);
    expect(Math.max(...spent)).toBeLessThanOrEqual(2);
  }, 60_000);

  it("breaks when an operator is poisoned half-way, and recovers once Multi-Krum takes over", () => {
    const rounds = run({ rounds: 15 }, (round, t) => {
      if (round === 5) t.steer({ method: "FED_AVG", attacked: true });
      if (round === 9) t.steer({ method: "MULTI_KRUM", attacked: true });
    });
    const at = (r: number) => rounds[r]!.rmse;
    expect(at(9)).toBeGreaterThan(1.1 * at(5));
    expect(at(15)).toBeLessThan(0.95 * at(9));
    expect(rounds.slice(10).every((r) => String(r.rejected) === "6,7,8")).toBe(true);
    expect(rounds[6]!.lengths[7]).toBeGreaterThan(2 * rounds[6]!.lengths[1]!);
    expect(quarantinedSilo(rounds.slice(1))).toBe(2);
    expect(rounds.map((r) => r.attacked).indexOf(true)).toBe(6);
  }, 60_000);
});

describe("quarantine", () => {
  const krum = (rejected: number[]) => ({ method: "MULTI_KRUM" as const, rejected });
  it("needs more than one round, and all three districts of one operator", () => {
    expect(quarantinedSilo([krum([6, 7, 8])])).toBeNull();
    expect(quarantinedSilo([krum([6, 7, 8]), krum([6, 7, 8])])).toBe(2);
    expect(quarantinedSilo([krum([1, 7, 8]), krum([6, 2, 8]), krum([6, 7, 0])])).toBeNull();
  });
  it("is lifted when the operator is let in again, or the defence is switched off", () => {
    expect(quarantinedSilo([krum([6, 7, 8]), krum([6, 7, 8]), krum([0, 4, 5]), krum([0, 4, 5]), krum([1, 4, 5])])).toBeNull();
    expect(quarantinedSilo([krum([6, 7, 8]), krum([6, 7, 8]), { method: "FED_AVG", rejected: [] }])).toBeNull();
  });
});

describe("what the panel says", () => {
  const lab = buildLab("ZRH");
  const choice: Choice = { method: "FED_AVG", attacked: false, rounds: 20, epsilon: 4 };
  it("shows the stored benchmark for its settings, and nothing for others", () => {
    const stored = resultOf(lab, choice, null);
    expect(stored).toMatchObject({ source: "stored", rmse: lab.runs[0]!.rmse, spent: 4 });
    expect(stored.savedPct).toBeCloseTo(lab.runs[0]!.bandwidthSavedPct, 1);
    for (const other of [{ epsilon: 1 }, { rounds: 10 }, { method: "MEDIAN" as const }]) {
      const r = resultOf(lab, { ...choice, ...other }, null);
      expect(r).toMatchObject({ source: "none", rmse: null });
      expect(verdictOf(r, choice)).toContain("Run a training");
    }
    expect(resultOf(lab, { ...choice, method: "MULTI_KRUM", attacked: true }, null).quarantined).toBe(2);
  });
  it("marks the round in which the poison came, and names the outcome only when it is over", () => {
    const one = (round: number, rmse: number, attacked: boolean): LiveRound => ({ round, rmse, attacked, method: "FED_AVG", local: 0.8, oracle: 0.7, rejected: [], scores: [], lengths: [], spent: 1 });
    const live: Live = { settings, status: "running", ms: null, rounds: [one(0, 1, false), one(1, 0.9, false), one(2, 0.85, false), one(3, 0.84, true)] };
    const r = resultOf(lab, { ...choice, attacked: true }, live);
    expect(r.marks).toEqual([{ round: 3, attacked: true }]);
    expect(verdictOf(r, choice)).toBe("Round 3 of 20.");
    const done = (rmse: number) => verdictOf(resultOf(lab, choice, { ...live, status: "done", rounds: [one(20, rmse, false)] }), choice);
    expect(done(0.76)).toContain("lowered the error by 5.0%");
    expect(done(0.84)).toContain("5.0% higher");
    expect(done(0.801)).toContain("about even");
    expect(done(30)).toContain("useless");
  });
});
