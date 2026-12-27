import type { Trip } from "@/lib/green/rules";
import type { Lab } from "@/lib/lab-types";
import type { TestWeek } from "@/lib/spillover";
import type { Direction, Horizon } from "../lab/use-spillover";
import type { Signals } from "../lab/use-training";

export type Mode = "lab" | "flows" | "trips" | "data";
/** Whose eyes the map shows a trip through, and what the auditor found: true, false or nothing yet. */
export type ProofScene = { side: "wallet" | "auditor"; verdict: boolean | null };
/** The moment of the test week that the columns show, and which links the arcs draw. */
export type SpillScene = { week: TestWeek; step: number; horizon: Horizon; direction: Direction };
/** Hexagons of an import: which, how much in each, what the highest column stands for, and the nearest place by name. */
export type DenseScene = { cells: readonly string[]; near: readonly string[]; total: readonly number[]; values: readonly number[]; most: number; unit: string };
/** A wish to see one place from close by. A new object is a new wish, also for the same place. */
export type Visit = { node: number };
export type LabMapProps = { lab: Lab; mode: Mode; node: number | null; onNode: (index: number) => void; trip: Trip; proof: ProofScene; spill: SpillScene | null; visit: Visit | null; dense: DenseScene | null; /** The operator that sends poison. */ hostile: string | null; signals: Signals; /** Whether a training is under way. */ running: boolean };

/** Operators that share a place are drawn side by side, a few pixels apart at every zoom. */
export const ASIDE: readonly [number, number][] = [[0, -7], [-7, 5], [7, 5]];
