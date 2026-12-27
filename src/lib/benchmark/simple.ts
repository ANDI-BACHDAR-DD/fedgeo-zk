import type { RegionCode } from "../city/types";

/** Test error of fed/simple.ts on the synthetic weeks: each place's own recent mean, pulled towards the usual level. A test works it out again. */
export const SIMPLE_RMSE: Record<RegionCode, number> = { ZRH: 0.76327, JOG: 0.85047 };
