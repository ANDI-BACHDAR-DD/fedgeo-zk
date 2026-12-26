import { ed25519, ristretto255, ristretto255_hasher } from "@noble/curves/ed25519.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { concatBytes, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";

/** The group ristretto255: prime order, no small subgroups, one encoding per element. From the audited library noble-curves. */
export const Point = ristretto255.Point;
export type Point = InstanceType<typeof ristretto255.Point>;
export const Fn = Point.Fn;
export { concatBytes, ed25519, randomBytes, utf8ToBytes };

export const G = Point.BASE;
/** The second generator comes out of a hash, so nobody knows its logarithm to base G. Who knew it could open a commitment to any value. */
export const H: Point = ristretto255_hasher.hashToCurve(utf8ToBytes("fedgeo-zk second generator"), { DST: "fedgeo-zk/v1/H" });
H.precompute(8, false);

/** The library refuses to multiply by zero, which is right for keys and wrong for values. */
export const times = (p: Point, s: bigint): Point => (s === 0n ? Point.ZERO : p.multiply(s));

const toInt = (bytes: Uint8Array) => bytes.reduceRight((n, b) => (n << 8n) | BigInt(b), 0n);
/** 64 bytes reduced to a scalar, so that every value is as good as equally likely. */
export const wide = (bytes: Uint8Array): bigint => Fn.create(toInt(bytes));
export const randomScalar = (): bigint => wide(randomBytes(64));

/** Pedersen: value · G + blind · H. Hides the value perfectly, and binds to it as long as discrete logarithms are hard. */
export const commit = (value: bigint, blind: bigint): Point => times(G, Fn.create(value)).add(times(H, blind));

export const scalarBytes = (s: bigint): Uint8Array => Fn.toBytes(s);

/** Hashes everything that was said so far. A challenge drawn from it cannot be known before all of that is fixed (Fiat and Shamir). */
export class Transcript {
  private constructor(private state: Uint8Array) {}
  static begin(label: string) { return new Transcript(sha512(utf8ToBytes(label))); }
  add(label: string, ...parts: readonly Uint8Array[]): this {
    for (const part of parts) {
      const head = utf8ToBytes(`${label}:${part.length}:`);
      this.state = sha512(concatBytes(this.state, head, part));
    }
    return this;
  }
  /** A side branch for one part of the proof, that depends on everything before it. */
  fork(label: string) { return new Transcript(sha512(concatBytes(this.state, utf8ToBytes(`fork:${label}`)))); }
  challenge(): bigint { return wide(sha512(concatBytes(this.state, utf8ToBytes("challenge")))); }
}

export const hashToScalar = (label: string, text: string): bigint => wide(sha512(utf8ToBytes(`${label}:${text.length}:${text}`)));
