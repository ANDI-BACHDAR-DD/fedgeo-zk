import { commit, concatBytes, Fn, G, H, Point, randomScalar, scalarBytes, times, type Transcript } from "./group";

const SIZE = 32;

/**
 * Proves that a commitment holds one of the listed values, without saying which (Cramer, Damgård and Schoenmakers, 1994).
 * If C holds v_j, then C - v_j G is a multiple of H, and the prover knows the factor. For every other value it makes the answer first and the
 * question to it afterwards. All questions together must add up to the hash, which leaves the prover free to choose all but one.
 * The proof is a list of pairs (question, answer), 64 bytes for each value on the list.
 */
export function proveOneOf(transcript: Transcript, commitment: Point, values: readonly bigint[], at: number, blind: bigint): Uint8Array {
  const secret = values[at];
  if (secret === undefined || !commit(secret, blind).equals(commitment)) throw new Error("The statement is false, so there is no proof of it");
  const nonce = randomScalar();
  const pairs = values.map((v, j) => {
    if (j === at) return { c: 0n, z: 0n, a: times(H, nonce) };
    const [c, z] = [randomScalar(), randomScalar()];
    // z H - c (C - v G), written with what the prover knows, so that both products have a fixed base.
    return { c, z, a: times(H, Fn.sub(z, Fn.mul(c, blind))).add(times(G, Fn.mul(c, Fn.create(v - secret)))) };
  });
  const whole = transcript.add("commitment", commitment.toBytes()).add("a", ...pairs.map((p) => p.a.toBytes())).challenge();
  const c = Fn.sub(whole, pairs.reduce((s, p) => Fn.add(s, p.c), 0n));
  pairs[at] = { c, z: Fn.add(nonce, Fn.mul(c, blind)), a: pairs[at]!.a };
  return concatBytes(...pairs.flatMap((p) => [scalarBytes(p.c), scalarBytes(p.z)]));
}

export function verifyOneOf(transcript: Transcript, commitment: Point, values: readonly bigint[], proof: Uint8Array): boolean {
  if (proof.length !== values.length * 2 * SIZE) return false;
  const read = (i: number) => Fn.fromBytes(proof.subarray(i * SIZE, (i + 1) * SIZE));
  let sum = 0n;
  const a = values.map((v, j) => {
    const [c, z] = [read(2 * j), read(2 * j + 1)];
    sum = Fn.add(sum, c);
    return times(H, z).add(times(G, Fn.mul(c, Fn.create(v)))).subtract(c === 0n ? Point.ZERO : commitment.multiplyUnsafe(c)).toBytes();
  });
  return transcript.add("commitment", commitment.toBytes()).add("a", ...a).challenge() === sum;
}

const BIT = [0n, 1n];
const BIT_PROOF = 4 * SIZE;
const BIT_SIZE = SIZE + BIT_PROOF;

/**
 * Proves that a commitment holds a number from 0 to 2^bits - 1: it is taken apart into commitments to its binary digits, each with a proof
 * that it holds 0 or 1. The blinds of the digits are chosen to add up to the blind of the whole, so everyone can check the sum.
 */
export function proveRange(transcript: Transcript, value: number, blind: bigint, bits: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0 || value >= 2 ** bits) throw new Error("The statement is false, so there is no proof of it");
  const blinds = Array.from({ length: bits }, (_, k) => (k === 0 ? 0n : randomScalar()));
  blinds[0] = Fn.sub(blind, blinds.reduce((s, r, k) => Fn.add(s, Fn.mul(Fn.create(1n << BigInt(k)), r)), 0n));
  const digit = (k: number) => Math.floor(value / 2 ** k) % 2;
  const digits = blinds.map((r, k) => commit(BigInt(digit(k)), r));
  transcript.add("digits", ...digits.map((d) => d.toBytes()));
  return concatBytes(...digits.flatMap((d, k) => [d.toBytes(), proveOneOf(transcript.fork(`digit ${k}`), d, BIT, digit(k), blinds[k]!)]));
}

export function verifyRange(transcript: Transcript, commitment: Point, bits: number, proof: Uint8Array): boolean {
  if (proof.length !== bits * BIT_SIZE) return false;
  const part = (k: number) => proof.subarray(k * BIT_SIZE, (k + 1) * BIT_SIZE);
  const digits = Array.from({ length: bits }, (_, k) => Point.fromBytes(part(k).subarray(0, SIZE)));
  let sum = Point.ZERO;
  for (const d of digits.toReversed()) sum = sum.double().add(d);
  if (!sum.equals(commitment)) return false;
  transcript.add("digits", ...digits.map((d) => d.toBytes()));
  return digits.every((d, k) => verifyOneOf(transcript.fork(`digit ${k}`), d, BIT, part(k).subarray(SIZE)));
}
