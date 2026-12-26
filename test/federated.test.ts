import { describe, expect, it } from "vitest";
import { BENCHMARKS, mean } from "@/lib/benchmark";
import { bandwidthOf } from "@/lib/benchmark/run";
import { REGIONS } from "@/lib/city/types";
import { quarantined } from "@/lib/demo/dataset";
import { average, multiKrum, squaredDistance } from "@/lib/fed/aggregate";
import { datasetOf, TRAIN_STEPS } from "@/lib/fed/data";
import { gradient, initialWeights, PARAMETERS, Tape } from "@/lib/fed/model";
import { clip, DELTA, epsilonOf, renyiStep, sigmaFor } from "@/lib/fed/privacy";
import { federated, reference } from "@/lib/fed/train";
import { normals, random } from "@/lib/random";

const noisy = (around: number, seed: number) => { const n = normals(random(seed)); return Float64Array.from({ length: 30 }, () => around + 0.1 * n()); };

describe("Multi-Krum", () => {
  it("scores by the nearest n - f - 2, as in the paper", () => {
    const points = [0, 1, 2, 4, 100].map((x) => Float64Array.of(x));
    // n = 5, f = 1: two nearest each. For 0 they are 1 and 2, so 1 + 4.
    expect(multiKrum(points, 1).scores).toEqual([5, 2, 5, 13, 96 ** 2 + 98 ** 2]);
  });
  it("leaves out three poisoned clients of nine, even when they agree with each other, where the plain mean is dragged along", () => {
    const honest = Array.from({ length: 6 }, (_, i) => noisy(1, i));
    const all = [...honest, noisy(-40, 90), noisy(-40, 91), noisy(-40, 92)];
    const { update, rejected } = multiKrum(all, 3);
    expect(rejected).toEqual([6, 7, 8]);
    expect(squaredDistance(update, average(honest))).toBeLessThan(1e-24);
    expect(average(all)[0]).toBeLessThan(-10);
  });
  it("leaves out a client that sends no numbers", () => {
    expect(multiKrum([...Array.from({ length: 6 }, (_, i) => noisy(1, i)), noisy(1, 7).fill(NaN), noisy(1, 8).fill(Infinity), noisy(-9, 9)], 3).rejected).toEqual([6, 7, 8]);
  });
  it("refuses to promise what it cannot hold: three operators as three clients stand no attacker", () => {
    expect(() => multiKrum([noisy(1, 1), noisy(1, 2), noisy(1, 3)], 1)).toThrow("cannot stand");
    expect(() => multiKrum(Array.from({ length: 8 }, (_, i) => noisy(1, i)), 3)).toThrow();
  });
});

describe("differential privacy", () => {
  it("clips to the bound and leaves shorter gradients alone", () => {
    const long = Float64Array.of(3, 4);
    expect(clip(long, 1)).toBe(5);
    expect(Math.hypot(...long)).toBeCloseTo(1, 12);
    const short = Float64Array.of(0.3, 0.4);
    clip(short, 1);
    expect([...short]).toEqual([0.3, 0.4]);
  });
  it("agrees with the closed form of the plain Gaussian mechanism", () => {
    // Without sampling the divergence is a / (2 sigma^2). With a sample of nearly everyone it comes close.
    expect(renyiStep(1, 2, 8)).toBe(1);
    expect(renyiStep(0.999999, 2, 8)).toBeCloseTo(1, 4);
  });
  it("matches a published value of the accountant", () => {
    // The MNIST example of TensorFlow Privacy: 60,000 records, batches of 250, noise 1.3, 15 epochs, delta 1e-5: epsilon 1.19 with the older, looser conversion.
    const epsilon = epsilonOf(250 / 60_000, 1.3, (15 * 60_000) / 250);
    expect(epsilon).toBeGreaterThan(0.8);
    expect(epsilon).toBeLessThan(1.19);
  });
  it("spends more with more steps and less with more noise, and finds the noise for a budget", () => {
    expect(epsilonOf(0.1, 2, 200)).toBeGreaterThan(epsilonOf(0.1, 2, 100));
    expect(epsilonOf(0.1, 3, 100)).toBeLessThan(epsilonOf(0.1, 2, 100));
    for (const e of [0.5, 4, 8]) expect(epsilonOf(0.25, sigmaFor(e, 0.25, 240), 240, DELTA)).toBeCloseTo(e, 3);
  });
});

describe("the graph network", () => {
  it("has the gradient that finite differences give, for every weight", () => {
    const data = datasetOf("ZRH");
    const [tape, w, g, scrap] = [new Tape(27), initialWeights(normals(random(3))), new Float64Array(PARAMETERS), new Float64Array(PARAMETERS)];
    const loss = () => gradient(w, data, data.graph, [0, 9, 10, 20], 700, tape, scrap);
    gradient(w, data, data.graph, [0, 9, 10, 20], 700, tape, g);
    for (let k = 0; k < PARAMETERS; k++) {
      const was = w[k]!;
      w[k] = was + 1e-5; const up = loss();
      w[k] = was - 1e-5; const down = loss();
      w[k] = was;
      expect(Math.abs((up - down) / 2e-5 - g[k]!)).toBeLessThan(1e-7);
    }
  });
  it("learns from the time before the test week only", () => {
    const { train, test } = datasetOf("ZRH");
    expect(Math.max(...train) + 4).toBeLessThan(TRAIN_STEPS);
    expect(Math.min(...test)).toBeGreaterThanOrEqual(TRAIN_STEPS);
  });
  it("never lets a client look at another operator's nodes", () => {
    // Break all numbers outside one operator: what its clients learn must not change.
    const data = datasetOf("JOG");
    const inside = data.graph.map((near) => near.filter((x) => !x.crossing));
    const [tape, w] = [new Tape(27), initialWeights(normals(random(5)))];
    const learn = () => { const g = new Float64Array(PARAMETERS); for (const t of [1900, 1950]) gradient(w, data, inside, data.clients[4]!.nodes, t, tape, g); return g; };
    const before = learn();
    const kept = data.features.slice();
    for (let i = 0; i < data.features.length; i++) { const node = Math.floor(i / 12) % 27; if (node < 9 || node >= 18) data.features[i] = NaN; }
    const after = learn();
    data.features.set(kept);
    expect(after).toEqual(before);
  });
});

describe("the stored benchmarks", () => {
  it("are what the code gives today", () => {
    const b = BENCHMARKS.ZRH;
    const last = (method: "FED_AVG" | "MULTI_KRUM", attacker: number | null) => [...federated({ region: "ZRH", method, rounds: 20, epsilon: 4, attacker, seed: 1 })].at(-1)!.rmse;
    expect(last("FED_AVG", null)).toBeCloseTo(b.clean.final.FED_AVG[0]!, 4);
    expect(last("MULTI_KRUM", 2)).toBeCloseTo(b.attacked.final.MULTI_KRUM[0]!, 4);
    expect(reference("ZRH", "LOCAL", 20, 1).rmse.at(-1)).toBeCloseTo(b.localFinal[0]!, 4);
    for (const code of REGIONS) expect(bandwidthOf(code, 20)).toEqual(BENCHMARKS[code].bandwidth);
  }, 60_000);
  it.each(REGIONS)("say what the site says about %s", (code) => {
    const b = BENCHMARKS[code];
    // A poisoned operator ruins the plain mean, while Multi-Krum stays below the error of knowing only the usual week.
    expect(mean(b.attacked.final.FED_AVG)).toBeGreaterThan(10 * b.usualRmse);
    expect(mean(b.attacked.final.MULTI_KRUM)).toBeLessThan(0.85 * b.usualRmse);
    expect(quarantined(code, b.attacked.rejections)).toMatch(/ROAD/);
    expect(quarantined(code, b.clean.rejections)).toBeNull();
    expect(mean(b.oracleFinal)).toBeLessThan(mean(b.clean.final.FED_AVG));
  });
});
