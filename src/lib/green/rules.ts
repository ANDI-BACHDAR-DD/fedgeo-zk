import type { RegionCode } from "../city/types";
import type { LngLat } from "../geo";
import type { Segment } from "../zk/prove";

export const MODES = ["WALK", "E_BIKE", "BIKE", "RAIL", "BUS", "CAR", "MOTORCYCLE"] as const;
export type Mode = (typeof MODES)[number];
export const MODE_NAMES: Record<Mode, string> = { WALK: "On foot", E_BIKE: "E-bike", BIKE: "Bicycle", RAIL: "Train", BUS: "Bus", CAR: "Car", MOTORCYCLE: "Motorcycle" };

/**
 * Grams of CO2 equivalent for one person and kilometre.
 * Car: Germany 2024, TREMOD, Umweltbundesamt. Swiss trains: mobitool 2.1. Bus: Umweltbundesamt Austria. E-bike: one kilogram per 41 km.
 * Assumed, because no figure was found: trains in Yogyakarta and motorcycles.
 */
export const GRAMS: Record<RegionCode, Record<Mode, number>> = {
  ZRH: { WALK: 0, BIKE: 0, E_BIKE: 24, RAIL: 7.1, BUS: 40, CAR: 164, MOTORCYCLE: 95 },
  JOG: { WALK: 0, BIKE: 0, E_BIKE: 24, RAIL: 45, BUS: 40, CAR: 164, MOTORCYCLE: 95 },
};
export const LOW_EMISSION: ReadonlySet<Mode> = new Set(["WALK", "BIKE", "E_BIKE", "RAIL", "BUS"]);
/** What a trip needs for a credit: this far, by low-emission modes, inside the corridor. */
export const MIN_GREEN_M = 5000;

export type Leg = { mode: Mode; line: LngLat[]; meters: number };
export type Fix = { /** Seconds since the start. */ at: number; position: LngLat; mode: Mode };
/** Everything a commuter's own phone knows. It is made in the browser and never stored on a server. */
export type Trip = { id: string; region: RegionCode; from: string; to: string; leaves: string; legs: Leg[]; fixes: Fix[]; meters: number; /** By low-emission modes and inside the corridor. */ greenMeters: number; cells: string[]; savedKg: number; /** What goes into a proof: whole metres and grams by cell and class of modes. */ segments: Segment[] };

export const greenEnough = (t: Pick<Trip, "greenMeters">) => t.greenMeters >= MIN_GREEN_M;
