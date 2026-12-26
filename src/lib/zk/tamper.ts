import { base64 } from "@scure/base";
import { bytesToHex, hexToBytes } from "./statement";
import type { Proof } from "./types";

export const TAMPERINGS = ["distance", "claim", "record", "member"] as const;
export type Tampering = (typeof TAMPERINGS)[number];

const flip = (bytes: Uint8Array, at: number) => { const out = bytes.slice(); out[at]! ^= 1; return out; };

/** The same proof with one bit of one byte turned round, or with a claim that is one kilometre longer. */
export function tamper(proof: Proof, how: Tampering): Proof {
  const [first, ...rest] = proof.opened as [Proof["opened"][number], ...Proof["opened"]];
  switch (how) {
    case "distance": return { ...proof, distance: base64.encode(flip(base64.decode(proof.distance), 40)) };
    case "claim": return { ...proof, claim: { ...proof.claim, minMetres: proof.claim.minMetres + 1000 } };
    case "record": return { ...proof, opened: [{ ...first, path: [bytesToHex(flip(hexToBytes(first.path[0]!), 7)), ...first.path.slice(1)] }, ...rest] };
    case "member": return { ...proof, opened: [{ ...first, member: base64.encode(flip(base64.decode(first.member), 100)) }, ...rest] };
  }
}
