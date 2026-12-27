import { describe, expect, it } from "vitest";
import { BENCHMARKS, mean } from "@/lib/benchmark";
import { SIMPLE_RMSE } from "@/lib/benchmark/simple";
import { spilloverOf } from "@/lib/benchmark/run";
import { flowsOf } from "@/lib/city/flows";
import { REGION } from "@/lib/city/regions";
import { REGIONS } from "@/lib/city/types";
import { datasetOf, TRAIN_STEPS } from "@/lib/fed/data";
import { HORIZONS, predict } from "@/lib/fed/model";
import { simpleError } from "@/lib/fed/simple";
import { referenceWeights, testWeekOf } from "@/lib/spillover";
import { AHEAD, DAY as BINS, WEEK } from "@/lib/spillover-types";

describe("the plain moving average", () => {
  it.each(REGIONS)("is stored as it comes out in %s, and only the model with all data beats it", (code) => {
    expect(simpleError(datasetOf(code))).toBeCloseTo(SIMPLE_RMSE[code], 5);
    expect(mean(BENCHMARKS[code].oracleFinal)).toBeLessThan(SIMPLE_RMSE[code]);
    expect(mean(BENCHMARKS[code].clean.final.FED_AVG)).toBeGreaterThan(SIMPLE_RMSE[code]);
  });
});

describe.each(REGIONS)("the spillover explorer in %s", (code) => {
  const week = testWeekOf(code);
  const n = week.nodes;
  it("uses the models behind the benchmarks", () => {
    const data = datasetOf(code);
    const errors = referenceWeights(code).map((w) => {
      const y = predict(w, data, data.graph, data.test);
      let sum = 0;
      data.test.forEach((t, s) => { for (let i = 0; i < n; i++) HORIZONS.forEach((h, q) => { sum += (y[(s * n + i) * 3 + q]! - data.deviation[(t + h) * n + i]!) ** 2; }); });
      return Math.sqrt(sum / (data.test.length * n * 3));
    });
    expect(mean(errors)).toBeCloseTo(mean(BENCHMARKS[code].oracleFinal), 3);
    const stored = BENCHMARKS[code].spillover;
    spilloverOf(code, referenceWeights(code)).forEach((x, k) => x.effect.forEach((e, q) => expect(Math.abs(e - stored[k]!.effect[q]!)).toBeLessThan(0.0021)));
  });
  it("puts each forecast at the step it speaks of, and makes none from the future", () => {
    expect(AHEAD).toEqual(HORIZONS.map((h) => h * 15));
    HORIZONS.forEach((h, q) => {
      expect(Number.isNaN(week.forecast[q]![(h - 1) * n]!)).toBe(true);
      expect(week.forecast[q]![h * n]).toBeGreaterThanOrEqual(0);
      expect([...week.forecast[q]!.subarray(h * n)].every(Number.isFinite)).toBe(true);
    });
  });
  it("beats the usual week on average, more so the nearer the moment", () => {
    const gain = week.miss.map((m) => mean(m.map((x) => 1 - x.model / x.usual)));
    expect(gain[0]).toBeGreaterThan(gain[2]!);
    expect(gain[2]).toBeGreaterThan(0);
  });
  it("lists five incidents by day that show in the counts, next to another operator", () => {
    expect(week.troubles.map((t) => t.kind).sort()).toEqual(["MICROMOBILITY", "RAIL", "RAIL", "RAIL", "ROAD_SENSOR"]);
    for (const t of week.troubles) {
      expect(t.from).toBeLessThan(WEEK);
      expect((t.from % BINS) / 4).toBeGreaterThanOrEqual(6.5);
      expect(REGION[code].edges.some((e) => e.crossing && (e.from === t.node || e.to === t.node))).toBe(true);
      expect(flowsOf(code).incidents.some((x) => x.node === t.node && x.from === t.from + TRAIN_STEPS)).toBe(true);
    }
  });
});
