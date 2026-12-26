import type { LngLat } from "../geo";

export const REGIONS = ["ZRH", "JOG"] as const;
export type RegionCode = (typeof REGIONS)[number];

export const MODALITIES = ["RAIL", "MICROMOBILITY", "ROAD_SENSOR"] as const;
export type Modality = (typeof MODALITIES)[number];

/** A station, dock or sensor of one operator. The same place can have a node of each operator. */
export type FlowNode = {
  /** Position in the region's list: the operators one after the other, each with its three districts one after the other. */
  index: number;
  id: string;
  place: string;
  name: string;
  at: LngLat;
  silo: number;
  /** Which of the nine federated clients holds it. */
  client: number;
  uses: readonly (readonly [use: string, weight: number])[];
};

export type FlowEdge = {
  from: number;
  to: number;
  meters: number;
  /** Between two operators. No operator can see both ends of it. */
  crossing: boolean;
  line: LngLat[];
};

export type Silo = { index: number; code: string; name: string; modality: Modality; districts: readonly string[]; hub: LngLat };

export type Region = {
  code: RegionCode;
  name: string;
  lab: string;
  center: LngLat;
  zoom: number;
  silos: Silo[];
  nodes: FlowNode[];
  edges: FlowEdge[];
};
