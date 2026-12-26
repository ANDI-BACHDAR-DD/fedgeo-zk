import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import type { RegionCode } from "../city/types";
import { concatBytes, ed25519, hashToScalar, Transcript, utf8ToBytes } from "./group";
import { sha256 } from "./merkle";
import type { Proof } from "./types";

export { bytesToHex, hexToBytes };
export type Emission = "LOW" | "HIGH";

/** The number that stands for "this cell, by this class of modes" inside a commitment. */
export const tagOf = (region: RegionCode, cell: string, emission: Emission): bigint => hashToScalar("fedgeo-zk/tag", `${region}/${cell}/${emission}`);
export const corridorTags = (region: RegionCode, corridor: readonly string[]): bigint[] => corridor.map((c) => tagOf(region, c, "LOW"));
export const corridorHash = async (region: RegionCode, corridor: readonly string[]) => bytesToHex(await sha256(utf8ToBytes(`${region}:${corridor.join(",")}`)));

/**
 * The attestor vouches that a record is what really happened: a rail company that saw the ticket, or a phone with a sealed sensor. No proof can
 * replace it, because mathematics does not know where anybody was. THIS KEY IS PUBLIC. It shows how the parts fit, and vouches for nothing.
 */
const DEMO_SEED = utf8ToBytes("fedgeo-zk demo attestor, public!");
export const ATTESTOR = ed25519.getPublicKey(DEMO_SEED);
const signed = (region: RegionCode, r: Pick<Proof["record"], "day" | "serial" | "root">) => utf8ToBytes(`fedgeo-zk/attest/1|${region}|${r.day}|${r.serial}|${r.root}`);

export async function attest(region: RegionCode, trip: string, day: string, root: string): Promise<Proof["record"]> {
  // Tied to the trip by a key, so that it says nothing to others, and always the same for the same trip.
  const serial = bytesToHex(await sha256(concatBytes(DEMO_SEED, utf8ToBytes(`${region}|${trip}|${day}`)))).slice(0, 32);
  return { day, serial, root, signature: bytesToHex(ed25519.sign(signed(region, { day, serial, root }), DEMO_SEED)) };
}
export const attested = (region: RegionCode, record: Proof["record"]) => ed25519.verify(hexToBytes(record.signature), signed(region, record), ATTESTOR, { zip215: false });

/** Everything that is public goes in before the first challenge: change any of it, and no part of the proof fits any more. */
export function transcriptOf(p: Pick<Proof, "version" | "region" | "claim" | "corridor" | "record"> & { opened: readonly Pick<Proof["opened"][number], "leaf" | "salt" | "tag" | "metres" | "grams">[] }): Transcript {
  const t = Transcript.begin(p.version).add("statement", utf8ToBytes(`${p.region}|${p.claim.minMetres}|${p.claim.minGrams}|${p.corridor}`));
  t.add("record", utf8ToBytes(`${p.record.day}|${p.record.serial}|${p.record.root}|${p.record.signature}`));
  for (const o of p.opened) t.add("opened", utf8ToBytes(`${o.leaf}`), hexToBytes(o.salt + o.tag + o.metres + o.grams));
  return t;
}
