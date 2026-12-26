"use server";

import { z } from "zod";
import { currentUser } from "@/lib/auth";
import { corridorOf } from "@/lib/green/corridor";
import { MIN_GREEN_M } from "@/lib/green/rules";
import { log } from "@/lib/log";
import { supabaseForUser } from "@/lib/supabase/server";
import { proofSchema, type Entry, type Proof } from "@/lib/zk/types";
import { distanceCommitment, verify } from "@/lib/zk/verify";

export type Recorded = { ok: true; entry: Entry } | { ok: false; why: "SIGNED_OUT" | "MALFORMED" | "CREDITED" | "FULL" | "FAILED" };

/** Checks the proof here once more, because a verdict that comes from a browser proves nothing, and enters it with that verdict. */
export async function recordProof(input: unknown): Promise<Recorded> {
  if (!(await currentUser())) return { ok: false, why: "SIGNED_OUT" };
  const parsed = proofSchema.safeParse(input);
  if (!parsed.success) return { ok: false, why: "MALFORMED" };
  const proof = parsed.data;
  const { ok, ms } = await verify(proof, { corridor: corridorOf(proof.region), minMetres: MIN_GREEN_M });
  const { data, error } = await (await supabaseForUser()).rpc("fedgeo_record_proof", { p_proof: proof, p_status: ok ? "VERIFIED" : "TAMPERED_REJECTED", p_commitment: await distanceCommitment(proof) });
  if (!error) { log("info", "audit.recorded", { ok, ms: Math.round(ms) }); return { ok: true, entry: data as Entry }; }
  if (error.code === "23505") return { ok: false, why: "CREDITED" };
  if (error.code === "54000") return { ok: false, why: "FULL" };
  log("error", "audit.record_failed", { code: error.code, message: error.message });
  return { ok: false, why: "FAILED" };
}

/** A proof out of the log, so that anyone who doubts the entry can check it again. */
export async function openProof(id: string): Promise<Proof | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const { data, error } = await (await supabaseForUser()).rpc("fedgeo_proof", { p_id: id });
  if (error) log("error", "audit.open_failed", { code: error.code, message: error.message });
  return (data as Proof | null) ?? null;
}
