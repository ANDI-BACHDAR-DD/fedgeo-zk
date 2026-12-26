import { eq, inArray, sql } from "drizzle-orm";
import { REGIONS, type RegionCode } from "../city/types";
import { asOwner, type Tx } from "../db/client";
import { federatedRuns, operatorSilos, regions } from "../db/schema";
import { buildLab, DATASET_VERSION, stableId } from "./dataset";

export const regionId = (code: RegionCode) => stableId(`region:${code}`);

export function rowsOf(code: RegionCode) {
  const lab = buildLab(code);
  return {
    region: { id: regionId(code), code, name: lab.name, centerLat: lab.center[1], centerLng: lab.center[0], zoomLevel: lab.zoom, corridor: lab.corridor, crossings: lab.crossings, reference: lab.reference, datasetVersion: DATASET_VERSION } satisfies typeof regions.$inferInsert,
    silos: lab.silos.map((s): typeof operatorSilos.$inferInsert => ({ id: stableId(`silo:${code}:${s.code}`), regionId: regionId(code), siloCode: s.code, name: s.name, modality: s.modality, accentColor: s.color, hubLat: s.hub[1], hubLng: s.hub[0], districts: s.districts, nodes: s.nodes, edges: s.edges })),
    runs: lab.runs.map((r): typeof federatedRuns.$inferInsert => ({ id: r.id, regionId: regionId(code), name: r.name, aggregationMethod: r.method, rounds: r.rounds, dpEpsilon: r.epsilon, attackActive: r.attacked, quarantinedSilo: r.quarantined, finalGlobalRmse: r.rmse, localBaselineRmse: r.localRmse, oracleRmse: r.oracleRmse, bandwidthSavedPct: r.bandwidthSavedPct, history: r.history, isBenchmark: true })),
  };
}

/** Puts both regions into the database when they are missing or older than this build. Returns whether it wrote. */
export async function ensureRegions(): Promise<boolean> {
  return asOwner(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('fedgeo-regions'))`);
    const present = await tx.select({ version: regions.datasetVersion }).from(regions);
    if (present.length === REGIONS.length && present.every((r) => r.version >= DATASET_VERSION)) return false;
    for (const code of REGIONS) await seedRegion(tx, code);
    return true;
  });
}

export async function seedRegion(tx: Tx, code: RegionCode) {
  const { region, silos, runs } = rowsOf(code);
  const { id: _, ...values } = region;
  // Updated in place: deleting a region would take everyone's own runs and proofs in it along.
  await tx.insert(regions).values(region).onConflictDoUpdate({ target: regions.code, set: values });
  await tx.delete(operatorSilos).where(eq(operatorSilos.regionId, region.id));
  await tx.insert(operatorSilos).values(silos);
  await tx.delete(federatedRuns).where(inArray(federatedRuns.id, runs.map((r) => r.id!)));
  await tx.insert(federatedRuns).values(runs);
}
