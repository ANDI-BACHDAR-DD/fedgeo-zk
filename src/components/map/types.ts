import type { Trip } from "@/lib/green/rules";
import type { Lab } from "@/lib/lab-types";
import type { Signals } from "../lab/use-training";

export type Mode = "lab" | "flows" | "trips";
/** Whose eyes the map shows a trip through, and what the auditor found: true, false or nothing yet. */
export type ProofScene = { side: "wallet" | "auditor"; verdict: boolean | null };
export type LabMapProps = { lab: Lab; mode: Mode; node: number | null; onNode: (index: number) => void; trip: Trip; proof: ProofScene; /** The operator that sends poison. */ hostile: string | null; signals: Signals; /** Whether a training is under way. */ running: boolean };

/** Operators that share a place are drawn side by side, a few pixels apart at every zoom. */
export const ASIDE: readonly [number, number][] = [[0, -7], [-7, 5], [7, 5]];
