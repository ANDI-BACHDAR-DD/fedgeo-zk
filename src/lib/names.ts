import type { RegionCode } from "./city/types";
import type { LiveMethod } from "./fed/aggregate";

export const METHOD_NAMES: Record<LiveMethod, string> = { FED_AVG: "FedAvg", FED_PROX: "FedProx", MULTI_KRUM: "Multi-Krum", MEDIAN: "Median" };
export const REGION_NAMES: Record<RegionCode, string> = { ZRH: "Zurich", JOG: "Yogyakarta" };
export const SLUGS: Record<RegionCode, string> = { ZRH: "zurich", JOG: "yogyakarta" };
export const regionOf = (slug: string | undefined): RegionCode => (slug === SLUGS.JOG ? "JOG" : "ZRH");
