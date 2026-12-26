import { sql } from "drizzle-orm";
import { boolean, doublePrecision, integer, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { HistoryPoint } from "../benchmark/types";
import type { Modality, RegionCode } from "../city/types";
import type { LiveMethod } from "../fed/aggregate";
import type { LabCrossing, LabEdge, LabNode, LabReference } from "../lab-types";

// Mirrors supabase/migrations, which is the source of truth.
export const fedgeo = pgSchema("fedgeo");
const at = (name: string) => timestamp(name, { withTimezone: true });

export const profiles = fedgeo.table("profiles", {
  id: uuid("id").primaryKey(), email: text("email").notNull(), fullName: text("full_name").notNull(), createdAt: at("created_at").notNull().defaultNow(),
});

export const regions = fedgeo.table("regions", {
  id: uuid("id").primaryKey().defaultRandom(), code: text("code").$type<RegionCode>().notNull(), name: text("name").notNull(),
  centerLat: doublePrecision("center_lat").notNull(), centerLng: doublePrecision("center_lng").notNull(), zoomLevel: doublePrecision("zoom_level").notNull(),
  corridor: jsonb("corridor_json").$type<readonly string[]>().notNull(), crossings: jsonb("crossings_json").$type<LabCrossing[]>().notNull(), reference: jsonb("reference_json").$type<LabReference>().notNull(),
  datasetVersion: integer("dataset_version").notNull(),
});

export const operatorSilos = fedgeo.table("operator_silos", {
  id: uuid("id").primaryKey().defaultRandom(), regionId: uuid("region_id").notNull(), siloCode: text("silo_code").notNull(), name: text("name").notNull(), modality: text("modality").$type<Modality>().notNull(),
  accentColor: text("accent_color").notNull(), hubLat: doublePrecision("hub_lat").notNull(), hubLng: doublePrecision("hub_lng").notNull(), districts: jsonb("districts").$type<readonly string[]>().notNull(),
  nodes: jsonb("nodes_json").$type<LabNode[]>().notNull(), edges: jsonb("edges_json").$type<LabEdge[]>().notNull(),
});

export const federatedRuns = fedgeo.table("federated_runs", {
  id: uuid("id").primaryKey().defaultRandom(), ownerId: uuid("owner_id"), regionId: uuid("region_id").notNull(), name: text("name").notNull(), aggregationMethod: text("aggregation_method").$type<LiveMethod>().notNull(),
  rounds: integer("rounds").notNull(), dpEpsilon: doublePrecision("dp_epsilon"), attackActive: boolean("byzantine_attack_active").notNull(), quarantinedSilo: text("quarantined_silo"),
  finalGlobalRmse: doublePrecision("final_global_rmse").notNull(), localBaselineRmse: doublePrecision("local_baseline_rmse").notNull(), oracleRmse: doublePrecision("oracle_rmse").notNull(),
  bandwidthSavedPct: doublePrecision("bandwidth_saved_pct").notNull(), history: jsonb("convergence_history").$type<HistoryPoint[]>().notNull(),
  isBenchmark: boolean("is_benchmark").notNull().default(false), /** Null for benchmarks, which are means over several. */ seed: integer("seed"), sessionKey: text("session_key"), createdAt: at("created_at").notNull().defaultNow(),
});

export const zkMobilityProofs = fedgeo.table("zk_mobility_proofs", {
  id: uuid("id").primaryKey().defaultRandom(), ownerId: uuid("owner_id").notNull(), regionId: uuid("region_id").notNull(), commuterAlias: text("commuter_alias").notNull(), modalityChain: text("modality_chain").notNull(),
  claimedDistanceKm: doublePrecision("claimed_distance_km").notNull(), co2SavedKg: doublePrecision("co2_saved_kg").notNull(), h3HexCount: integer("h3_hex_count").notNull(),
  merkleRoot: text("merkle_root").notNull(), commitmentHash: text("commitment_hash").notNull(), payload: jsonb("proof_payload").$type<Record<string, unknown>>().notNull(),
  status: text("verification_status").$type<"VERIFIED" | "TAMPERED_REJECTED">().notNull(), sessionKey: text("session_key"), createdAt: at("created_at").notNull().defaultNow(),
  /** The database reads it out of the proof. */
  tripSerial: text("trip_serial").generatedAlwaysAs(sql`(proof_payload #>> '{record,serial}')`),
});
