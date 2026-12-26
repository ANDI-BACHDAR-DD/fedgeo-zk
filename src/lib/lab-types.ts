import type { HistoryPoint, Horizons, RegionBenchmark } from "./benchmark/types";
import type { Modality, RegionCode } from "./city/types";
import type { Method } from "./fed/aggregate";
import type { LngLat } from "./geo";

type Reading = { attention: Horizons; effect: Horizons };
/** What the central reference model learned about a link: how `from` bears on the forecast of `to`, and the other way round. */
type Learned = { forward: Reading; back: Reading };
export type LabNode = {
  index: number; place: string; name: string; at: LngLat; client: number;
  /** Passages in each hour of the test week, Monday first: 168 numbers. Synthetic. */
  week: number[];
  /** What was usual in the same hours. */
  usual: number[];
};
export type LabEdge = { from: number; to: number; meters: number; line: LngLat[] } & Learned;
export type LabCrossing = { from: number; to: number; meters: number } & Learned;
export type LabSilo = { code: string; name: string; modality: Modality; color: string; hub: LngLat; districts: readonly string[]; nodes: LabNode[]; edges: LabEdge[] };
export type LabReference = Pick<RegionBenchmark, "seeds" | "rounds" | "epsilon" | "sigma" | "usualRmse" | "privacy" | "bandwidth"> & { rejections: { clean: number[]; attacked: number[] } };
export type LabRun = {
  id: string; name: string; method: Method; rounds: number; epsilon: number | null; attacked: boolean; quarantined: string | null;
  rmse: number; localRmse: number; oracleRmse: number; bandwidthSavedPct: number; history: HistoryPoint[];
};
/** One region as public.fedgeo_lab returns it. */
export type Lab = {
  person: string; code: RegionCode; name: string; center: LngLat; zoom: number; corridor: readonly string[]; crossings: LabCrossing[]; reference: LabReference; silos: LabSilo[]; runs: LabRun[];
  /** The database did not answer, and this is the copy that ships with the app. */
  builtIn?: boolean;
};
