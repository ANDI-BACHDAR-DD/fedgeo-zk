import type { RegionCode } from "../city/types";
import type { LngLat } from "../geo";

/** The same centres as in city/regions.ts, without the network that comes with it. */
export const LABS_CENTER: Record<RegionCode, LngLat> = { ZRH: [8.525, 47.38], JOG: [110.385, -7.778] };
/** Points further out than this belong to another city. */
export const REACH_KM = 60;
