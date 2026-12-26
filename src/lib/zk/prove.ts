import { base64 } from "@scure/base";
import type { RegionCode } from "../city/types";
import { commit, Fn, randomBytes, randomScalar } from "./group";
import { leafHash, pathOf, rootOf, treeOf } from "./merkle";
import { proveOneOf, proveRange } from "./sigma";
import { attest, bytesToHex, corridorHash, corridorTags, tagOf, transcriptOf, type Emission } from "./statement";
import { LEAVES, OPENED, RANGE_BITS, TIERS, type Proof } from "./types";

/** One stretch of a trip: everything that was covered in one cell by one class of modes. Whole metres and grams, rounded down. */
export type Segment = { cell: string; emission: Emission; metres: number; grams: number };
export type Journey = { region: RegionCode; trip: string; day: string; segments: readonly Segment[] };

/** Why a trip cannot be proven. The prover finds out before a verifier ever could. */
export class NoProof extends Error {}

type Leaf = Segment & { salt: Uint8Array; blinds: { tag: bigint; metres: bigint; grams: bigint } };

function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Number(randomScalar() % BigInt(i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** The highest step that a saving reaches. */
export const tierOf = (grams: number): number => TIERS.findLast((t) => t <= grams)!;

/**
 * Makes the proof on the commuter's own device. The record is filled up with empty stretches in corridor cells and shuffled. The proof opens
 * sixteen leaves: every green stretch and as many empty ones as are missing. What happened outside the corridor or by car stays closed.
 */
export async function prove(journey: Journey, corridor: readonly string[], minMetres: number): Promise<Proof> {
  const { region, segments } = journey;
  const inside = new Set(corridor);
  const green = (s: Segment) => s.emission === "LOW" && inside.has(s.cell);
  const useful = segments.filter(green);
  const metres = useful.reduce((a, s) => a + s.metres, 0);
  const grams = useful.reduce((a, s) => a + s.grams, 0);
  if (metres < minMetres) throw new NoProof(`Only ${(metres / 1000).toFixed(1)} km of this trip count, and ${minMetres / 1000} km are claimed. The statement is false, so there is no proof of it.`);
  if (useful.length > OPENED || segments.length > LEAVES - OPENED) throw new NoProof("This trip runs through more cells than a record can hold.");

  const pick = () => corridor[Number(randomScalar() % BigInt(corridor.length))]!;
  const empty = Array.from({ length: LEAVES - segments.length }, (): Segment => ({ cell: pick(), emission: "LOW", metres: 0, grams: 0 }));
  const leaves = shuffled([...segments, ...empty]).map((s): Leaf => ({ ...s, salt: randomBytes(16), blinds: { tag: randomScalar(), metres: randomScalar(), grams: randomScalar() } }));
  const points = leaves.map((l) => ({
    tag: commit(tagOf(region, l.cell, l.emission), l.blinds.tag), metres: commit(BigInt(l.metres), l.blinds.metres), grams: commit(BigInt(l.grams), l.blinds.grams),
  }));
  const levels = await treeOf(await Promise.all(leaves.map((l, i) => leafHash(l.salt, points[i]!.tag.toBytes(), points[i]!.metres.toBytes(), points[i]!.grams.toBytes()))));
  const record = await attest(region, journey.trip, journey.day, bytesToHex(rootOf(levels)));

  const all = leaves.map((_, i) => i);
  const spare = shuffled(all.filter((i) => leaves[i]!.metres === 0 && green(leaves[i]!)));
  const needed = all.filter((i) => leaves[i]!.metres > 0 && green(leaves[i]!));
  const chosen = [...needed, ...spare.slice(0, OPENED - needed.length)].sort((a, b) => a - b);
  const claim = { minMetres, minGrams: tierOf(grams) };
  const opened = chosen.map((leaf) => ({ leaf, salt: bytesToHex(leaves[leaf]!.salt), tag: points[leaf]!.tag.toHex(), metres: points[leaf]!.metres.toHex(), grams: points[leaf]!.grams.toHex(), path: pathOf(levels, leaf).map(bytesToHex) }));
  const head = { version: "fedgeo-zk/1" as const, region, claim, corridor: await corridorHash(region, corridor), record };

  const transcript = transcriptOf({ ...head, opened });
  const tags = corridorTags(region, corridor);
  const sum = (of: "metres" | "grams") => chosen.reduce((s, i) => Fn.add(s, leaves[i]!.blinds[of]), 0n);
  return {
    ...head,
    opened: opened.map((o, k) => {
      const l = leaves[o.leaf]!;
      return { ...o, member: base64.encode(proveOneOf(transcript.fork(`member ${k}`), points[o.leaf]!.tag, tags, corridor.indexOf(l.cell), l.blinds.tag)) };
    }),
    distance: base64.encode(proveRange(transcript.fork("distance"), metres - minMetres, sum("metres"), RANGE_BITS)),
    saving: base64.encode(proveRange(transcript.fork("saving"), grams - claim.minGrams, sum("grams"), RANGE_BITS)),
  };
}
