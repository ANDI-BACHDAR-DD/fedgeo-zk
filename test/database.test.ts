import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, db, type Actor } from "@/lib/db/client";
import { federatedRuns, operatorSilos, profiles, regions, zkMobilityProofs } from "@/lib/db/schema";
import { buildLab } from "@/lib/demo/dataset";
import { ensureRegions, regionId } from "@/lib/demo/seed";
import { corridorOf } from "@/lib/green/corridor";
import { MIN_GREEN_M } from "@/lib/green/rules";
import { tripsOf } from "@/lib/green/trips";
import { prove } from "@/lib/zk/prove";
import type { SavedRun } from "@/lib/runs";
import { tamper } from "@/lib/zk/tamper";
import type { Proof } from "@/lib/zk/types";
import { admin, CHECK, DENIED, failsWith, openLab, signUp } from "./support/fixtures";

let anna: string, budi: string, demo: string;
const visit = (session: string): Actor => ({ id: demo, session });
const idOf = (a: Actor) => (typeof a === "string" ? a : a.id);
const sessionOf = (a: Actor) => (typeof a === "string" ? null : a.session);
const hex = () => randomBytes(32).toString("hex");
const history = [0, 1].map((round) => ({ round, localRmse: 1, oracleRmse: 1, fedAvgRmse: 1, fedProxRmse: null, krumRmse: null }));

/** Names only the columns it sets, because that is all a member may do. */
const saveRun = (a: Actor, change: Record<string, unknown> = {}) => {
  const row = { owner_id: idOf(a), session_key: sessionOf(a), region_id: regionId("ZRH"), name: "Mine", aggregation_method: "FED_AVG", rounds: 5, dp_epsilon: 4, byzantine_attack_active: false, final_global_rmse: 0.8, local_baseline_rmse: 0.8, oracle_rmse: 0.7, bandwidth_saved_pct: 90, convergence_history: history, ...change };
  const names = sql.join(Object.keys(row).map((k) => sql.identifier(k)), sql`, `);
  return asUser(a, (tx) => tx.execute<{ id: string }>(sql`insert into fedgeo.federated_runs (${names}) select ${names} from jsonb_populate_record(null::fedgeo.federated_runs, ${JSON.stringify(row)}::jsonb) returning id`));
};
const saveProof = (a: Actor, payload: Record<string, unknown>) => asUser(a, (tx) => tx.insert(zkMobilityProofs).values({
  ownerId: idOf(a), sessionKey: sessionOf(a), regionId: regionId("ZRH"), commuterAlias: "ZRH-402", modalityChain: "E_BIKE,RAIL", claimedDistanceKm: 6.5, co2SavedKg: 1, h3HexCount: 6, merkleRoot: hex(), commitmentHash: hex(), payload, status: "VERIFIED",
}).returning({ id: zkMobilityProofs.id }));

beforeAll(async () => {
  expect(await ensureRegions()).toBe(true);
  [anna, budi, demo] = await Promise.all([signUp(), signUp(), signUp({ demo: true })]);
});
afterAll(async () => { await admin.end(); await db().$client.end(); });

describe("the seeder", () => {
  it("stores what the code builds, once", async () => {
    for (const code of ["ZRH", "JOG"] as const) {
      const { person, ...lab } = (await openLab(anna, code))!;
      const { person: _, ...built } = buildLab(code);
      expect(person).toBe(anna);
      expect(lab).toEqual(JSON.parse(JSON.stringify(built)));
    }
    expect(await ensureRegions()).toBe(false);
  });
  it("keeps people's own runs when it stores a newer build", async () => {
    const id = (await saveRun(anna))[0]!.id;
    await admin`update fedgeo.regions set dataset_version = 1, name = 'Old' where code = 'ZRH'`;
    await admin`delete from fedgeo.regions where code = 'JOG'`;
    expect(await ensureRegions()).toBe(true);
    expect((await openLab(anna, "ZRH"))!.name).toBe("Zurich");
    expect(await admin`select 1 from fedgeo.federated_runs where id = ${id}`).toHaveLength(1);
  });
});

describe("row-level security", () => {
  it("gives nothing to someone who is not signed in", async () => {
    for (const q of ["select public.fedgeo_lab('ZRH')", "select public.fedgeo_proofs('ZRH')", "select public.fedgeo_proof(gen_random_uuid())", "select public.fedgeo_record_proof('{}', 'VERIFIED', '')", "select public.fedgeo_runs('ZRH')", "select public.fedgeo_save_run('ZRH', '{}')", "select public.fedgeo_delete_run(gen_random_uuid())", ...["profiles", "regions", "operator_silos", "federated_runs", "zk_mobility_proofs"].map((t) => `select * from fedgeo.${t}`)]) {
      expect(await failsWith(admin.begin(async (tx) => { await tx.unsafe("set local role anon"); await tx.unsafe(q); }))).toBe(DENIED);
    }
  });
  it("hides runs, proofs and profiles from everyone but their owner", async () => {
    await saveRun(anna);
    await saveProof(anna, { proofs: [hex()] });
    const seen = (a: Actor) => asUser(a, async (tx) => [(await tx.select().from(federatedRuns).where(eq(federatedRuns.isBenchmark, false))).length, (await tx.select().from(zkMobilityProofs)).length, (await tx.select().from(profiles)).length]);
    expect((await seen(anna)).every((n) => n > 0)).toBe(true);
    expect(await seen(budi)).toEqual([0, 0, 1]);
  });
  it("lets nobody write in another person's name, or make, change or delete a benchmark", async () => {
    expect(await failsWith(saveRun(budi, { owner_id: anna }))).toBe(DENIED);
    expect(await failsWith(saveRun(budi, { is_benchmark: true, owner_id: null }))).toBe(DENIED);
    const gone = await asUser(budi, (tx) => tx.delete(federatedRuns).where(eq(federatedRuns.isBenchmark, true)).returning());
    expect(gone).toEqual([]);
    expect(await failsWith(asUser(budi, (tx) => tx.update(federatedRuns).set({ finalGlobalRmse: 0 })))).toBe(DENIED);
    expect(await failsWith(asUser(budi, (tx) => tx.update(operatorSilos).set({ name: "Taken" })))).toBe(DENIED);
    expect(await failsWith(asUser(budi, (tx) => tx.delete(regions)))).toBe(DENIED);
  });
  it("keeps visitors of the shared demo account out of each other's work", async () => {
    const id = (await saveRun(visit("s1")))[0]!.id;
    const find = (s: string) => asUser(visit(s), (tx) => tx.select().from(federatedRuns).where(eq(federatedRuns.id, id)));
    expect(await find("s1")).toHaveLength(1);
    expect(await find("s2")).toHaveLength(0);
    expect(await failsWith(saveRun(visit("s1"), { session_key: "s2" }))).toBe(DENIED);
  });
  it("never lets a proof be altered afterwards", async () => {
    await saveProof(anna, { root: hex() });
    expect(await failsWith(asUser(anna, (tx) => tx.update(zkMobilityProofs).set({ claimedDistanceKm: 99 })))).toBe(DENIED);
  });
});

describe("a proof", () => {
  it("is refused when it names a place, however deep it is hidden", async () => {
    for (const payload of [{ lat: 47.37 }, { trip: [{ start: { Longitude: 8.5 } }] }, { path: { coordinates: [8.5, 47.3] } }, { h3: "x" }, { leaves: [corridorOf("ZRH")[0]!] }, { origin: "Oerlikon" }]) {
      expect(await failsWith(saveProof(anna, payload))).toBe(CHECK);
    }
  });
  it("is accepted with commitments and hashes", async () => {
    expect(await failsWith(saveProof(anna, { version: 1, leaves: [hex(), hex()], latency: 3, distance: { commitment: hex() } }))).toBeUndefined();
  });
});

describe("the audit log", () => {
  const record = (a: Actor, p: Proof, status = "VERIFIED") => asUser(a, (tx) => tx.execute<{ e: { id: string; km: number; kg: number; status: string } }>(sql`select public.fedgeo_record_proof(${JSON.stringify(p)}::jsonb, ${status}, ${hex()}) as e`)).then((r) => r[0]!.e);
  const logOf = (a: Actor) => asUser(a, (tx) => tx.execute<{ l: { id: string; status: string }[] }>(sql`select public.fedgeo_proofs('ZRH') as l`)).then((r) => r[0]!.l);
  const make = (day: string) => prove({ region: "ZRH", trip: "ZRH-402", day, segments: tripsOf("ZRH")[0]!.segments }, corridorOf("ZRH"), MIN_GREEN_M);

  it("takes a real proof, gives it back unchanged, and credits a trip once", async () => {
    const eva = await signUp();
    const [first, again] = [await make("2026-12-01"), await make("2026-12-01")];
    const entry = await record(eva, first);
    expect(entry).toMatchObject({ km: 5, kg: 0.75, status: "VERIFIED" });
    expect((await asUser(eva, (tx) => tx.execute<{ p: Proof }>(sql`select public.fedgeo_proof(${entry.id}::uuid) as p`)))[0]!.p).toEqual(first);
    expect(await failsWith(record(eva, again))).toBe("23505");
    expect((await record(eva, tamper(again, "distance"), "TAMPERED_REJECTED")).status).toBe("TAMPERED_REJECTED");
    await record(eva, await make("2026-12-02"));
    expect((await logOf(eva)).map((e) => e.status)).toEqual(["VERIFIED", "TAMPERED_REJECTED", "VERIFIED"]);
  });
  it("shows nobody else's entries, and keeps visitors of the demo apart", async () => {
    const [eva, p] = [await signUp(), await make("2026-12-03")];
    const { id } = await record(eva, p);
    expect((await asUser(budi, (tx) => tx.execute<{ p: Proof | null }>(sql`select public.fedgeo_proof(${id}::uuid) as p`)))[0]!.p).toBeNull();
    await record(visit("p1"), p);
    await record(visit("p2"), p);
    expect(await logOf(visit("p1"))).toHaveLength(1);
    expect(await logOf(visit("p3"))).toEqual([]);
  });
  it("is limited, and forgets what visitors of the demo did a day ago", async () => {
    const p = await make("2026-12-04");
    await record(visit("old"), p);
    await admin`update fedgeo.zk_mobility_proofs set created_at = now() - interval '2 days' where session_key = 'old'`;
    for (let i = 0; i < 40; i++) await record(visit("busy"), p, "TAMPERED_REJECTED");
    expect(await failsWith(record(visit("busy"), p, "TAMPERED_REJECTED"))).toBe("54000");
    expect(await logOf(visit("old"))).toEqual([]);
  });
});

describe("saved trainings", () => {
  const point = (round: number) => ({ round, localRmse: 0.9, oracleRmse: 0.8, method: "MEDIAN", attacked: false, rejected: [], spent: round, medianRmse: 0.85 });
  const run = { name: "Median", method: "MEDIAN", rounds: 5, epsilon: 4, attacked: false, quarantined: null, rmse: 0.85, localRmse: 0.9, oracleRmse: 0.8, bandwidthSavedPct: 98.7, history: [0, 1, 2, 3, 4, 5].map(point), seed: 6 };
  const save = (a: Actor, change = {}) => asUser(a, (tx) => tx.execute<{ r: SavedRun }>(sql`select public.fedgeo_save_run('ZRH', ${JSON.stringify({ ...run, ...change })}::jsonb) as r`)).then((r) => r[0]!.r);
  const list = (a: Actor) => asUser(a, (tx) => tx.execute<{ l: SavedRun[] }>(sql`select public.fedgeo_runs('ZRH') as l`)).then((r) => r[0]!.l);
  const drop = (a: Actor, id: string) => asUser(a, (tx) => tx.execute<{ d: boolean }>(sql`select public.fedgeo_delete_run(${id}::uuid) as d`)).then((r) => r[0]!.d);

  it("come back as they were saved, to their owner alone, who can delete them", async () => {
    const eva = await signUp();
    const { id } = await save(eva);
    expect((await list(eva))[0]).toMatchObject(run);
    expect(await list(budi)).toEqual([]);
    expect(await drop(budi, id)).toBe(false);
    expect(await list(eva)).toHaveLength(1);
    expect(await drop(eva, id)).toBe(true);
    expect(await list(eva)).toEqual([]);
  });
  it("cannot be benchmarks, nor delete one", async () => {
    const eva = await signUp();
    await save(eva, { is_benchmark: true, isBenchmark: true });
    expect((await openLab(eva, "ZRH"))!.runs).toHaveLength(6);
    expect(await drop(eva, (await openLab(eva, "ZRH"))!.runs[0]!.id)).toBe(false);
  });
  it("are limited to 40, and those of the demo to a day", async () => {
    await save(visit("yesterday"));
    await admin`update fedgeo.federated_runs set created_at = now() - interval '2 days' where session_key = 'yesterday'`;
    for (let i = 0; i < 40; i++) await save(visit("keen"));
    expect(await failsWith(save(visit("keen")))).toBe("54000");
    expect(await list(visit("yesterday"))).toEqual([]);
    expect(await failsWith(save(visit("another")))).toBeUndefined();
  });
});

describe("the database itself", () => {
  it("refuses results that cannot be", async () => {
    expect(await failsWith(saveRun(anna, { rounds: 0 }))).toBe(CHECK);
    expect(await failsWith(saveRun(anna, { quarantined_silo: "ZRH_ROAD" }))).toBe(CHECK);
    expect(await failsWith(saveRun(anna, { convergence_history: [] }))).toBe(CHECK);
    expect(await failsWith(asUser(anna, (tx) => tx.execute(sql`select public.fedgeo_lab('ZRH')`)))).toBeUndefined();
  });
  it("protects the login of the demo account, and only that one", async () => {
    for (const change of ["encrypted_password = 'x'", "email = 'x@example.com'", "raw_user_meta_data = '{\"full_name\":\"Taken\"}'"]) expect(await failsWith(admin.unsafe(`update auth.users set ${change} where id = '${demo}'`))).toBe("P0001");
    expect(await failsWith(admin`update auth.users set encrypted_password = 'x' where id = ${anna}`)).toBeUndefined();
  });
});

describe("public/seed.json", () => {
  const root = new URL("..", import.meta.url);
  const body = readFileSync(new URL("public/seed.json", root), "utf8");
  it("is the file that seed.sql expects, and holds what the code builds", async () => {
    expect(readFileSync(new URL("supabase/seed.sql", root), "utf8")).toContain(createHash("md5").update(body).digest("hex"));
    const file = JSON.parse(body) as { regions: { code: string }[]; operator_silos: unknown[]; federated_runs: { id: string }[] };
    const stored = await admin`select to_jsonb(r) as row from fedgeo.regions r order by code desc`;
    expect(file.regions).toEqual(stored.map((s) => s.row));
    expect(file.operator_silos).toEqual(expect.arrayContaining((await admin`select to_jsonb(s) as row from fedgeo.operator_silos s`).map((s) => s.row)));
    expect(file.federated_runs).toHaveLength(12);
  });
});
