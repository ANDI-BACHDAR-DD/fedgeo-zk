import { beforeAll, describe, expect, it } from "vitest";
import type { RegionCode } from "@/lib/city/types";
import { corridorOf } from "@/lib/green/corridor";
import { greenEnough, MIN_GREEN_M } from "@/lib/green/rules";
import { tripsOf } from "@/lib/green/trips";
import { commit, Fn, G, H, Point, randomScalar, Transcript } from "@/lib/zk/group";
import { climbs, leafHash, pathOf, rootOf, treeOf } from "@/lib/zk/merkle";
import { NoProof, prove, type Segment } from "@/lib/zk/prove";
import { proveOneOf, proveRange, verifyOneOf, verifyRange } from "@/lib/zk/sigma";
import { corridorHash } from "@/lib/zk/statement";
import { tamper, TAMPERINGS } from "@/lib/zk/tamper";
import { CHECKS, OPENED, type Proof } from "@/lib/zk/types";
import { verify } from "@/lib/zk/verify";

const DAY = "2026-12-27";
const trip = (id: string) => [...tripsOf("ZRH"), ...tripsOf("JOG")].find((t) => t.id === id)!;
const proofOf = (id: string, day = DAY) => { const t = trip(id); return prove({ region: t.region, trip: id, day, segments: t.segments }, corridorOf(t.region), MIN_GREEN_M); };
const check = (p: unknown, region: RegionCode = "ZRH", minMetres = MIN_GREEN_M) => verify(p, { corridor: corridorOf(region), minMetres });
const failedAt = async (p: unknown) => { const v = await check(p); return v.ok ? null : v.checks.at(-1)!.check; };
const start = () => Transcript.begin("test");

let proof: Proof;
beforeAll(async () => { proof = await proofOf("ZRH-402"); });

describe("commitments", () => {
  it("add up, hide equal values, and cannot be opened to another value with the same blind", () => {
    const [a, b] = [randomScalar(), randomScalar()];
    expect(commit(3n, a).add(commit(4n, b)).equals(commit(7n, Fn.add(a, b)))).toBe(true);
    expect(commit(3n, a).equals(commit(3n, b))).toBe(false);
    expect(commit(3n, a).equals(commit(4n, a))).toBe(false);
    expect(commit(0n, 0n).equals(Point.ZERO)).toBe(true);
    expect(H.equals(G)).toBe(false);
  });
});

describe("the proof that a value is on a list", () => {
  const list = [11n, 22n, 33n, 44n];
  it("holds for every place on the list, and for no other commitment, list or context", () => {
    for (const [at, v] of list.entries()) {
      const blind = randomScalar();
      const c = commit(v, blind);
      const p = proveOneOf(start(), c, list, at, blind);
      expect(p).toHaveLength(list.length * 64);
      expect(verifyOneOf(start(), c, list, p)).toBe(true);
      expect(verifyOneOf(start(), c.add(G), list, p)).toBe(false);
      expect(verifyOneOf(start(), c, [11n, 22n, 33n, 45n], p)).toBe(false);
      expect(verifyOneOf(start().add("another", Uint8Array.of(1)), c, list, p)).toBe(false);
      expect(verifyOneOf(start(), c, list, p.subarray(64))).toBe(false);
    }
  });
  it("cannot be made for a value that is not on it", () => {
    const blind = randomScalar();
    expect(() => proveOneOf(start(), commit(55n, blind), list, 0, blind)).toThrow("false");
  });
});

describe("the range proof", () => {
  it("covers both ends, and nothing beyond them", () => {
    for (const v of [0, 1, 200, 255]) {
      const blind = randomScalar();
      expect(verifyRange(start(), commit(BigInt(v), blind), 8, proveRange(start(), v, blind, 8))).toBe(true);
    }
    for (const v of [-1, 256, 1.5]) expect(() => proveRange(start(), v, 1n, 8)).toThrow("false");
  });
  it("does not fit another amount, above all not a negative one", () => {
    const blind = randomScalar();
    const p = proveRange(start(), 5, blind, 8);
    for (const v of [4n, 6n, -5n]) expect(verifyRange(start(), commit(v, blind), 8, p)).toBe(false);
  });
});

describe("the Merkle tree", () => {
  it("leads from every leaf to the root, and from no other leaf, place or path", async () => {
    const leaves = await Promise.all(Array.from({ length: 8 }, (_, i) => leafHash(Uint8Array.of(i), Uint8Array.of(i))));
    const levels = await treeOf(leaves);
    const root = rootOf(levels);
    for (const [i, leaf] of leaves.entries()) {
      expect(await climbs(leaf, i, pathOf(levels, i), root)).toBe(true);
      expect(await climbs(leaf, i ^ 1, pathOf(levels, i), root)).toBe(false);
      expect(await climbs(leaf, i + 8, pathOf(levels, i), root)).toBe(false);
      expect(await climbs(leaves[(i + 1) % 8]!, i, pathOf(levels, i), root)).toBe(false);
    }
    // An inner node is no leaf.
    expect(await climbs(levels[1]![0]!, 0, pathOf(levels, 0).slice(1), root)).toBe(true);
    expect(await leafHash(leaves[0]!, leaves[1]!)).not.toEqual(levels[1]![0]);
  });
});

describe("a trip", () => {
  it("is cut into segments that add up to what the trip says, a metre per cell apart", () => {
    for (const t of [...tripsOf("ZRH"), ...tripsOf("JOG")]) {
      const inside = new Set(corridorOf(t.region));
      const green = t.segments.filter((s) => s.emission === "LOW" && inside.has(s.cell)).reduce((a, s) => a + s.metres, 0);
      expect(t.greenMeters - green).toBeGreaterThanOrEqual(0);
      expect(t.greenMeters - green).toBeLessThan(t.segments.length);
      expect(t.meters - t.segments.reduce((a, s) => a + s.metres, 0)).toBeLessThan(t.segments.length);
    }
  });
  it("is proven when it earned a credit, and only then", async () => {
    for (const t of [...tripsOf("ZRH"), ...tripsOf("JOG")]) {
      if (!greenEnough(t)) { await expect(proofOf(t.id)).rejects.toThrow(NoProof); continue; }
      const p = await proofOf(t.id);
      const verdict = await check(p, t.region);
      expect(verdict.checks.map((c) => [c.check, c.ok])).toEqual(CHECKS.map((c) => [c, true]));
      expect(verdict.ok).toBe(true);
      expect(p.claim.minGrams / 1000).toBeLessThanOrEqual(t.savedKg);
    }
  });
  it("counts at five kilometres to the metre", async () => {
    const [a, b] = corridorOf("ZRH") as [string, string];
    const of = (metres: number): Segment[] => [{ cell: a, emission: "LOW", metres: 2500, grams: 0 }, { cell: b, emission: "LOW", metres, grams: 0 }];
    const make = (metres: number) => prove({ region: "ZRH", trip: "edge", day: DAY, segments: of(metres) }, corridorOf("ZRH"), 5000);
    expect((await check(await make(2500))).ok).toBe(true);
    await expect(make(2499)).rejects.toThrow(NoProof);
  });
  it("does not count what was driven, or what lies outside the corridor", async () => {
    const make = (s: Segment) => prove({ region: "ZRH", trip: "edge", day: DAY, segments: [s] }, corridorOf("ZRH"), 5000);
    await expect(make({ cell: corridorOf("ZRH")[0]!, emission: "HIGH", metres: 9000, grams: 0 })).rejects.toThrow(NoProof);
    await expect(make({ cell: corridorOf("JOG")[0]!, emission: "LOW", metres: 9000, grams: 900 })).rejects.toThrow(NoProof);
  });
});

describe("a proof", () => {
  it("names no place, and looks the same whatever the trip was", async () => {
    const other = await proofOf("ZRH-117");
    const shape = (v: unknown): unknown => (Array.isArray(v) ? v.map(shape) : typeof v === "object" && v ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v === "string" ? v.length : typeof v);
    expect(shape(other)).toEqual(shape(proof));
    const text = JSON.stringify(proof);
    for (const cell of new Set([...corridorOf("ZRH"), ...trip("ZRH-402").cells])) expect(text).not.toContain(cell);
    // The only numbers are the claim and which leaves were opened.
    const numbers: number[] = [];
    JSON.stringify(proof, (_, v: unknown) => { if (typeof v === "number") numbers.push(v); return v; });
    expect(numbers.sort((a, b) => a - b)).toEqual([...proof.opened.map((o) => o.leaf), proof.claim.minMetres, proof.claim.minGrams].sort((a, b) => a - b));
  });
  it("is new every time, except for the serial that stops a second credit", async () => {
    const [again, tomorrow] = [await proofOf("ZRH-402"), await proofOf("ZRH-402", "2026-12-28")];
    expect(again.record.serial).toBe(proof.record.serial);
    expect(tomorrow.record.serial).not.toBe(proof.record.serial);
    const points = new Set(proof.opened.flatMap((o) => [o.tag, o.metres, o.grams, o.salt]));
    expect(again.opened.some((o) => [o.tag, o.metres, o.grams, o.salt].some((p) => points.has(p)))).toBe(false);
  });
  it("fails after each kind of tampering that the studio offers", async () => {
    const at = { distance: "distance", claim: "membership", record: "merkle", member: "membership" } as const;
    for (const how of TAMPERINGS) expect(await failedAt(tamper(proof, how))).toBe(at[how]);
  });
  it("fails when any single character is changed", async () => {
    const text = JSON.stringify(proof);
    // Places spread over the whole proof, and different ones in every run would make a failure hard to repeat.
    for (let k = 0; k < 60; k++) {
      const at = Math.floor(((k + 0.5) * text.length) / 60);
      const now = text[at]!;
      const broken = text.slice(0, at) + (now === "a" ? "b" : now === "1" ? "2" : /[0-9]/.test(now) ? "1" : "a") + text.slice(at + 1);
      let parsed: unknown = null;
      try { parsed = JSON.parse(broken); } catch { /* not even JSON */ }
      expect((await check(parsed)).ok, `character ${at}`).toBe(false);
    }
  }, 90_000);
  it("cannot count a segment twice, leave one out, or borrow one", async () => {
    const [first, second, ...rest] = proof.opened as [Proof["opened"][number], Proof["opened"][number], ...Proof["opened"]];
    expect(await failedAt({ ...proof, opened: [first, first, ...rest] })).toBe("format");
    expect(await failedAt({ ...proof, opened: [first, ...rest] })).toBe("format");
    expect(await failedAt({ ...proof, opened: [second, first, ...rest] })).toBe("format");
    const other = await proofOf("ZRH-117");
    expect(await failedAt({ ...proof, opened: [...proof.opened.slice(0, OPENED - 1), { ...other.opened[OPENED - 1]!, leaf: proof.opened[OPENED - 1]!.leaf }] })).toBe("merkle");
  });
  it("is bound to its record, its city, its corridor and what is asked for", async () => {
    const other = await proofOf("ZRH-117");
    expect(await failedAt({ ...proof, record: { ...proof.record, serial: other.record.serial } })).toBe("attestation");
    expect(await failedAt({ ...proof, record: { ...proof.record, day: "2026-12-28" } })).toBe("attestation");
    expect(await failedAt({ ...proof, record: other.record })).toBe("merkle");
    expect((await check(proof, "JOG")).checks.at(-1)!.check).toBe("format");
    expect(await failedAt({ ...proof, region: "JOG" })).toBe("format");
    expect((await check(proof, "ZRH", 6000)).ok).toBe(false);
    expect(await failedAt({ ...proof, claim: { ...proof.claim, minGrams: proof.claim.minGrams + 250 } })).toBe("membership");
    const less = corridorOf("ZRH").slice(1);
    expect((await verify({ ...proof, corridor: await corridorHash("ZRH", less) }, { corridor: less, minMetres: 5000 })).ok).toBe(false);
  });
  it("gets a verdict and no exception, whatever arrives", async () => {
    for (const junk of [null, undefined, 5, "x", [], {}, { ...proof, extra: 1 }, { ...proof, distance: "!" }, { ...proof, saving: "" }, { ...proof, opened: proof.opened.map((o) => ({ ...o, tag: "f".repeat(64) })) }]) expect(await check(junk)).toMatchObject({ ok: false });
  });
});
