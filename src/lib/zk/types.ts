import { z } from "zod";

/** A record always has as many leaves, and a proof always opens as many of them, so that neither gives away how long a trip was. */
export const LEAVES = 32;
export const DEPTH = 5;
export const OPENED = 16;
/** Up to 65 km above the least distance, and up to 65 kg above the least saving. */
export const RANGE_BITS = 16;
/** Grams of CO2 that can be claimed. A verifier learns the step that was reached, not the amount. */
export const TIERS = [0, 250, 500, 750, 1000, 1250, 1500, 2000, 3000] as const;

const hex = (bytes: number) => z.string().regex(new RegExp(`^[0-9a-f]{${2 * bytes}}$`));
const base64 = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/).max(20_000);

/** What leaves the wallet. No coordinate, no cell, no distance, no mode: commitments, hashes and proofs. */
export const proofSchema = z.strictObject({
  version: z.literal("fedgeo-zk/1"),
  region: z.enum(["ZRH", "JOG"]),
  /** What is claimed: at least so many metres by low-emission modes inside the corridor, and at least so many grams saved against a car. */
  claim: z.strictObject({ minMetres: z.int().min(1000).max(60_000), minGrams: z.int().min(0).max(60_000) }),
  /** Which list of corridor cells is meant, as its hash. */
  corridor: hex(32),
  /** The trip as the attestor signed it. The serial is the same for the same trip, so it cannot be credited twice. */
  record: z.strictObject({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), serial: hex(16), root: hex(32), signature: hex(64) }),
  opened: z.array(z.strictObject({
    leaf: z.int().min(0).max(LEAVES - 1), salt: hex(16),
    /** Commitments to the cell and emission class, the metres and the grams saved. */
    tag: hex(32), metres: hex(32), grams: hex(32),
    path: z.array(hex(32)).length(DEPTH),
    member: base64,
  })).length(OPENED),
  /** Range proofs for what is above the claim. */
  distance: base64,
  saving: base64,
});
export type Proof = z.infer<typeof proofSchema>;

export const CHECKS = ["format", "attestation", "merkle", "membership", "distance", "saving"] as const;
export type Check = (typeof CHECKS)[number];
export type CheckResult = { check: Check; ok: boolean; ms: number };
export type Verdict = { ok: boolean; checks: CheckResult[]; ms: number };

/** One line of the audit log, as public.fedgeo_proofs returns it. */
export type Entry = { id: string; alias: string; /** What was claimed. */ km: number; kg: number; root: string; status: "VERIFIED" | "TAMPERED_REJECTED"; at: string };
