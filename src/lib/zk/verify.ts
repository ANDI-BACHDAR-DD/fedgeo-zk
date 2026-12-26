import { base64 } from "@scure/base";
import { commit, Point } from "./group";
import { climbs, leafHash, sha256 } from "./merkle";
import { verifyOneOf, verifyRange } from "./sigma";
import { attested, bytesToHex, corridorHash, corridorTags, hexToBytes, transcriptOf } from "./statement";
import { CHECKS, proofSchema, RANGE_BITS, type Check, type CheckResult, type Proof, type Verdict } from "./types";

export type Terms = { corridor: readonly string[]; minMetres: number };

/**
 * Checks a proof with nothing but the proof and the public corridor. Stops at the first check that fails, because nothing after it could be
 * trusted. Never throws: whatever arrives gets a verdict.
 */
export async function verify(input: unknown, terms: Terms, tell: (result: CheckResult) => void = () => {}): Promise<Verdict> {
  const begun = performance.now();
  let proof!: Proof;
  let points!: { tag: Point; metres: Point; grams: Point }[];
  const total = (of: "metres" | "grams", least: number) => points.reduce((s, p) => s.add(p[of]), Point.ZERO).subtract(commit(BigInt(least), 0n));

  const steps: Record<Check, () => boolean | Promise<boolean>> = {
    format: async () => {
      proof = proofSchema.parse(input);
      points = proof.opened.map((o) => ({ tag: Point.fromHex(o.tag), metres: Point.fromHex(o.metres), grams: Point.fromHex(o.grams) }));
      // Each leaf once. A stretch that is opened twice would count twice.
      return proof.claim.minMetres >= terms.minMetres && proof.opened.every((o, k) => k === 0 || o.leaf > proof.opened[k - 1]!.leaf) && proof.corridor === (await corridorHash(proof.region, terms.corridor));
    },
    attestation: () => attested(proof.region, proof.record),
    merkle: async () => {
      const root = hexToBytes(proof.record.root);
      const fits = await Promise.all(proof.opened.map(async (o) => climbs(await leafHash(hexToBytes(o.salt), hexToBytes(o.tag), hexToBytes(o.metres), hexToBytes(o.grams)), o.leaf, o.path.map(hexToBytes), root)));
      return fits.every(Boolean);
    },
    membership: () => {
      const tags = corridorTags(proof.region, terms.corridor);
      const transcript = transcriptOf(proof);
      return proof.opened.every((o, k) => verifyOneOf(transcript.fork(`member ${k}`), points[k]!.tag, tags, base64.decode(o.member)));
    },
    distance: () => verifyRange(transcriptOf(proof).fork("distance"), total("metres", proof.claim.minMetres), RANGE_BITS, base64.decode(proof.distance)),
    saving: () => verifyRange(transcriptOf(proof).fork("saving"), total("grams", proof.claim.minGrams), RANGE_BITS, base64.decode(proof.saving)),
  };

  const checks: CheckResult[] = [];
  for (const check of CHECKS) {
    const from = performance.now();
    const ok = await (async () => steps[check]())().catch(() => false);
    const result = { check, ok, ms: performance.now() - from };
    checks.push(result);
    tell(result);
    if (!ok) break;
  }
  return { ok: checks.length === CHECKS.length && checks.every((c) => c.ok), checks, ms: performance.now() - begun };
}

/** The hash of the commitment to the whole distance. It names a proof in the log. Points that do not decode are hashed as they are written. */
export async function distanceCommitment(proof: Proof): Promise<string> {
  let text = proof.opened.map((o) => o.metres).join("");
  try { text = proof.opened.reduce((s, o) => s.add(Point.fromHex(o.metres)), Point.ZERO).toHex(); } catch { /* a forged point */ }
  return bytesToHex(await sha256(hexToBytes(text)));
}
