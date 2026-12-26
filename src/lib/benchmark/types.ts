import type { Method } from "../fed/aggregate";

/** Test error after a round, in standard deviations of each node. Means over all seeds. Null where a method was not part of a run. */
export type HistoryPoint = { round: number; localRmse: number | null; oracleRmse: number | null; fedAvgRmse: number | null; fedProxRmse: number | null; krumRmse: number | null };
export type Condition = {
  /** Whether one operator, the third, sends poisoned updates. */
  attacked: boolean;
  history: HistoryPoint[];
  /** Test error after the last round, seed by seed. */
  final: Record<Method, number[]>;
  /** In how many of all rounds Multi-Krum left out each client. */
  rejections: number[];
};
export type Horizons = [at15: number, at30: number, at60: number];
/** How a node's forecast depends on a neighbour: the share of its attention, and how much the forecast moves, in standard deviations, when the neighbour ran one below usual for half an hour. */
export type Spillover = { node: number; neighbour: number; attention: Horizons; effect: Horizons };
export type RegionBenchmark = {
  seeds: number;
  rounds: number;
  epsilon: number;
  sigma: number;
  /** The error of always forecasting the usual level of that time of the week. */
  usualRmse: number;
  localFinal: number[];
  oracleFinal: number[];
  clean: Condition;
  attacked: Condition;
  /** Error after the last round against the privacy budget, method FED_AVG. Null is without noise. */
  privacy: { epsilon: number | null; rmse: number }[];
  bandwidth: { parameters: number; federatedBytes: number; rawBytes: number; rawRecords: number; aggregateBytes: number };
  /** What the central reference model learned about each pair of neighbours, at +15, +30 and +60 minutes. */
  spillover: Spillover[];
};
