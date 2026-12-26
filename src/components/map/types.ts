import type { Trip } from "@/lib/green/rules";
import type { Lab } from "@/lib/lab-types";

export type Mode = "lab" | "flows" | "trips";
export type LabMapProps = { lab: Lab; mode: Mode; node: number | null; onNode: (index: number) => void; trip: Trip | null; /** The operator that sends poison. */ hostile: string | null };

/** Operators that share a place are drawn side by side, a few pixels apart at every zoom. */
export const ASIDE: readonly [number, number][] = [[0, -7], [-7, 5], [7, 5]];
