import type { RegionCode } from "../city/types";
import source from "./benchmarks.json";
import type { RegionBenchmark } from "./types";

/** What `npm run benchmarks` measured. */
export const BENCHMARKS = source as unknown as Record<RegionCode, RegionBenchmark>;
export const mean = (x: readonly number[]) => x.reduce((a, b) => a + b, 0) / x.length;
