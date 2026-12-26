import { cellToLatLng, isValidCell, getResolution } from "h3-js";
import { describe, expect, it } from "vitest";
import { BINS, flowsOf, isWeekend, STEPS } from "@/lib/city/flows";
import { REGION } from "@/lib/city/regions";
import { REGIONS } from "@/lib/city/types";
import { haversine } from "@/lib/geo";
import { corridorOf, RESOLUTION } from "@/lib/green/corridor";
import { greenEnough, MIN_GREEN_M } from "@/lib/green/rules";
import { tripsOf } from "@/lib/green/trips";

describe.each(REGIONS)("the operators of %s", (code) => {
  const { nodes, edges, silos } = REGION[code];

  it("are three, with three districts of three places each", () => {
    expect(silos.map((s) => s.modality)).toEqual(["RAIL", "MICROMOBILITY", "ROAD_SENSOR"]);
    for (let c = 0; c < 9; c++) expect(nodes.filter((n) => n.client === c)).toHaveLength(3);
    expect(nodes.map((n) => n.index)).toEqual(nodes.map((_, i) => i));
  });
  it("each have a network in one piece, and lines that start and end at their places", () => {
    for (const s of silos) {
      const reached = new Set([nodes.find((n) => n.silo === s.index)!.index]);
      for (const _ of nodes) for (const e of edges) if (!e.crossing && (reached.has(e.from) || reached.has(e.to)) && nodes[e.from]!.silo === s.index) { reached.add(e.from); reached.add(e.to); }
      expect(reached.size).toBe(9);
    }
    for (const e of edges) {
      expect(haversine(e.line[0]!, nodes[e.from]!.at)).toBeLessThan(150);
      expect(haversine(e.line.at(-1)!, nodes[e.to]!.at)).toBeLessThan(150);
    }
  });
  it("touch only where a link says so", () => {
    expect(edges.some((e) => e.crossing)).toBe(true);
    for (const e of edges) expect(nodes[e.from]!.silo !== nodes[e.to]!.silo).toBe(e.crossing);
  });
  it("have four weeks of counts with quiet nights, and the same ones every time", () => {
    const { counts } = flowsOf(code);
    expect(counts).toHaveLength(STEPS * 27);
    const at = (bin: number, i: number) => { let s = 0; for (let t = bin; t < STEPS; t += BINS) if (!isWeekend(t)) s += counts[t * 27 + i]!; return s; };
    for (let i = 0; i < 27; i++) expect(at(12, i)).toBeLessThan(at(70, i));
    expect(counts.every((c) => Number.isInteger(c) && c >= 0)).toBe(true);
    expect(counts.slice(0, 27 * BINS * 7).reduce((a, b) => a + b, 0)).toMatchSnapshot();
  });
  it("show the planted effect: after a train fails, bikes nearby are taken more often", () => {
    const { counts, usual } = flowsOf(code);
    const off = (t: number, i: number) => counts[t * 27 + i]! / usual[t * 27 + i]!;
    const [bad, good]: [number[], number[]] = [[], []];
    for (const e of edges) {
      if (!e.crossing || silos[nodes[e.from]!.silo]!.modality !== "RAIL" || silos[nodes[e.to]!.silo]!.modality !== "MICROMOBILITY") continue;
      for (let t = 0; t < STEPS - 1; t++) if (t % BINS >= 28 && t % BINS < 80) (off(t, e.from) < 0.6 ? bad : good).push(off(t + 1, e.to));
    }
    const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
    expect(bad.length).toBeGreaterThan(50);
    expect(mean(bad)).toBeGreaterThan(1.2 * mean(good));
  });
});

describe.each(REGIONS)("the green corridor of %s", (code) => {
  it("is a set of hexagons of resolution 8 in the city", () => {
    const cells = corridorOf(code);
    expect(new Set(cells).size).toBe(cells.length);
    expect([...cells]).toEqual([...cells].sort());
    for (const c of cells) {
      expect(isValidCell(c) && getResolution(c)).toBe(RESOLUTION);
      const [lat, lng] = cellToLatLng(c);
      expect(haversine([lng, lat], REGION[code].center)).toBeLessThan(25_000);
    }
  });
  it("gives a credit to three of the four commuters, and not to the one by motor", () => {
    const trips = tripsOf(code);
    expect(trips.map(greenEnough)).toEqual([true, true, true, false]);
    for (const t of trips) {
      expect(t.greenMeters).toBeLessThanOrEqual(t.meters + 1);
      expect(t.meters).toBeGreaterThan(MIN_GREEN_M * 0.99);
      // Never more than leaving the car at home altogether.
      expect(t.savedKg).toBeLessThanOrEqual((t.meters / 1000) * 0.164);
      expect(t.fixes.every((f, i) => i === 0 || f.at >= t.fixes[i - 1]!.at)).toBe(true);
      // Neighbouring fixes are as far apart as the fastest mode gets in a quarter of a minute, plus the error of the receiver.
      expect(Math.max(...t.fixes.slice(1).map((f, i) => haversine(f.position, t.fixes[i]!.position)))).toBeLessThan(260);
    }
  });
});
