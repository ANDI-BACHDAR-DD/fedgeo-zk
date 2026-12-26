// Trains every model behind the numbers on the site and stores what came out. Takes a few minutes: npm run benchmarks
import { readFileSync, writeFileSync } from "node:fs";
import { REGIONS, type RegionCode } from "../src/lib/city/types";
import { benchmark } from "../src/lib/benchmark/run";
import type { RegionBenchmark } from "../src/lib/benchmark/types";

const file = new URL("../src/lib/benchmark/benchmarks.json", import.meta.url);
const only = process.argv[2] as RegionCode | undefined;
const all = (only ? JSON.parse(readFileSync(file, "utf8")) : {}) as Record<RegionCode, RegionBenchmark>;
const mean = (x: readonly number[]) => (x.reduce((a, b) => a + b, 0) / x.length).toFixed(3);
for (const region of only ? [only] : REGIONS) {
  const b = (all[region] = benchmark(region, (what) => console.log(`${region}: ${what} done`)));
  console.log(region, { usual: b.usualRmse, local: mean(b.localFinal), oracle: mean(b.oracleFinal), ...Object.fromEntries(Object.entries(b.clean.final).map(([m, x]) => [m, mean(x)])), attacked: Object.fromEntries(Object.entries(b.attacked.final).map(([m, x]) => [m, mean(x)])), privacy: b.privacy.map((p) => `${p.epsilon ?? "none"}: ${p.rmse}`).join(", "), rejected: b.attacked.rejections, sigma: b.sigma, bandwidth: b.bandwidth });
}
writeFileSync(file, JSON.stringify(Object.fromEntries(REGIONS.filter((r) => all[r]).map((r) => [r, all[r]]))));
