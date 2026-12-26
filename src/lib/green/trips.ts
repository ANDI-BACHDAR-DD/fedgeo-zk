import { NETWORK } from "../city/regions";
import type { RegionCode } from "../city/types";
import { chainage, pointAlong, shift, type LngLat } from "../geo";
import { normals, random } from "../random";
import { cellOf, corridorOf } from "./corridor";
import type { Segment } from "../zk/prove";
import { GRAMS, LOW_EMISSION, type Leg, type Mode, type Trip, type Fix } from "./rules";

const SPEED: Record<Mode, number> = { WALK: 4.8, E_BIKE: 19, BIKE: 15, RAIL: 46, BUS: 20, CAR: 27, MOTORCYCLE: 26 };

type LegDef = readonly [mode: Mode, links: readonly string[]];
type TripDef = { id: string; from: string; to: string; /** Metres east and north from the first and the last station to the two doors. */ home: readonly [number, number]; door: readonly [number, number]; first: Mode; last: Mode; legs: readonly LegDef[]; start: string; leaves: string };

/** Invented commuters on real streets and rails. */
const TRIPS: Record<RegionCode, readonly TripDef[]> = {
  ZRH: [
    { id: "ZRH-402", from: "Oerlikon", to: "ETH Zentrum", home: [640, 420], door: [60, 90], first: "E_BIKE", last: "WALK", start: "oerlikon", leaves: "07:42", legs: [["RAIL", ["weinberg-tunnel"]], ["E_BIKE", ["bahnhofbruecke", "central-eth"]]] },
    { id: "ZRH-117", from: "Altstetten", to: "Stadelhofen", home: [-310, 260], door: [150, -120], first: "WALK", last: "WALK", start: "altstetten", leaves: "08:05", legs: [["RAIL", ["hardbruecke-altstetten-rail", "hb-hardbruecke-rail", "hirschengraben-tunnel"]]] },
    { id: "ZRH-233", from: "Triemli", to: "ETH Zentrum", home: [-180, -240], door: [40, -70], first: "E_BIKE", last: "WALK", start: "triemli", leaves: "08:20", legs: [["E_BIKE", ["eth-triemli-bike"]]] },
    { id: "ZRH-518", from: "Höngg", to: "Oerlikon", home: [-220, 180], door: [210, 60], first: "CAR", last: "WALK", start: "hoengg", leaves: "07:55", legs: [["CAR", ["hoengg-bucheggplatz", "bucheggplatz-oerlikon"]]] },
  ],
  JOG: [
    { id: "JOG-118", from: "Maguwo", to: "Malioboro", home: [260, -190], door: [70, 40], first: "WALK", last: "WALK", start: "maguwo", leaves: "06:50", legs: [["RAIL", ["krl-maguwo", "krl-lempuyangan"]], ["WALK", ["station-malioboro"]]] },
    { id: "JOG-204", from: "UGM, north campus", to: "Kraton", home: [140, 230], door: [-60, -80], first: "E_BIKE", last: "WALK", start: "ugm-north", leaves: "16:35", legs: [["E_BIKE", ["ugm-campus", "ugm-kilometre-zero-bike", "kilometre-zero-kraton"]]] },
    { id: "JOG-307", from: "Giwangan", to: "UGM, central campus", home: [-230, 150], door: [90, 110], first: "WALK", last: "WALK", start: "giwangan", leaves: "06:40", legs: [["BUS", ["umbulharjo-giwangan", "pakualaman-umbulharjo", "pakualaman-lempuyangan", "lempuyangan-kotabaru", "kotabaru-ugm"]]] },
    { id: "JOG-412", from: "Condongcatur", to: "Janti", home: [-160, 310], door: [120, -50], first: "MOTORCYCLE", last: "WALK", start: "condongcatur", leaves: "07:10", legs: [["MOTORCYCLE", ["condongcatur-janti"]]] },
  ],
};

const FIX_SECONDS = 15;
const lengthOf = (line: readonly LngLat[]) => chainage(line).at(-1)!;

export const tripIds = (region: RegionCode) => TRIPS[region].map((t) => t.id);

function build(region: RegionCode, trip: TripDef, seed: number): Trip {
  const { nodes, links } = NETWORK[region];
  let at = trip.start;
  const middle = trip.legs.map(([mode, codes]): Leg => {
    const line: LngLat[] = [];
    for (const code of codes) {
      const l = links.find((x) => x.code === code)!;
      const forward = l.from === at;
      if (!forward && l.to !== at) throw new Error(`${trip.id}: ${code} does not touch ${at}`);
      line.push(...(forward ? l.line : l.line.toReversed()));
      at = forward ? l.to : l.from;
    }
    return { mode, line, meters: lengthOf(line) };
  });
  const short = (mode: Mode, line: LngLat[]): Leg => ({ mode, line, meters: lengthOf(line) });
  const [first, last] = [nodes[trip.start]!.at, nodes[at]!.at];
  // From the door along two sides of a block, not straight through the houses.
  const legs = [short(trip.first, [shift(first, ...trip.home), shift(first, trip.home[0], 0), first]), ...middle, short(trip.last, [last, shift(last, 0, trip.door[1]), shift(last, ...trip.door)])]
    .reduce<Leg[]>((all, leg) => { const before = all.at(-1); if (before?.mode === leg.mode) all[all.length - 1] = short(leg.mode, [...before.line, ...leg.line]); else all.push(leg); return all; }, []);

  const uniform = random(seed);
  const normal = normals(uniform);
  const corridor = new Set(corridorOf(region));
  const fixes: Fix[] = [];
  const cells: string[] = [];
  const stretches = new Map<string, Segment>();
  let [clock, greenMeters, grams, meters] = [0, 0, 0, 0];
  for (const { mode, line, meters: length } of legs) {
    const along = chainage(line);
    const step = (SPEED[mode] / 3.6) * FIX_SECONDS;
    for (let m = 0; m < length; m += step) {
      const exact = pointAlong(line, along, m);
      fixes.push({ at: Math.round(clock + (m / step) * FIX_SECONDS), position: shift(exact, 5 * normal(), 5 * normal()), mode });
      const cell = cellOf(pointAlong(line, along, Math.min(length, m + step / 2)));
      if (cell !== cells.at(-1)) cells.push(cell);
      const covered = Math.min(step, length - m);
      const low = LOW_EMISSION.has(mode);
      if (low && corridor.has(cell)) greenMeters += covered;
      const key = `${cell} ${low}`;
      const stretch = stretches.get(key) ?? { cell, emission: low ? "LOW" as const : "HIGH" as const, metres: 0, grams: 0 };
      stretch.metres += covered;
      if (low) stretch.grams += (covered / 1000) * (GRAMS[region].CAR - GRAMS[region][mode]);
      stretches.set(key, stretch);
    }
    clock += (length / step) * FIX_SECONDS;
    meters += length;
    grams += (length / 1000) * (GRAMS[region].CAR - GRAMS[region][mode]);
  }
  return { id: trip.id, region, from: trip.from, to: trip.to, leaves: trip.leaves, legs, fixes, meters, greenMeters, cells: [...new Set(cells)], savedKg: grams / 1000, segments: [...stretches.values()].map((s) => ({ ...s, metres: Math.floor(s.metres), grams: Math.floor(s.grams) })) };
}

export const tripsOf = (region: RegionCode): Trip[] => TRIPS[region].map((t, i) => build(region, t, (region === "ZRH" ? 9000 : 9500) + i));
