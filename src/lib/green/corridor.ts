import { gridPathCells, latLngToCell } from "h3-js";
import { NETWORK } from "../city/regions";
import type { RegionCode } from "../city/types";
import { chainage, pointAlong, type LngLat } from "../geo";

/** Hexagons with edges of about 0.5 km. One covers 0.7 km², a neighbourhood and not a house. */
export const RESOLUTION = 8;
export const cellOf = ([lng, lat]: LngLat) => latLngToCell(lat, lng, RESOLUTION);

/** Streets with a bus or a bike lane that count besides all rails and bike corridors. */
const STREETS: Record<RegionCode, readonly string[]> = {
  ZRH: ["bahnhofbruecke", "central-eth", "eth-irchel", "limmatquai", "limmatstrasse-west", "limmatstrasse-east", "bahnhofstrasse", "bellevue-seefeld"],
  JOG: ["ugm-campus", "kotabaru-ugm", "lempuyangan-kotabaru", "pakualaman-lempuyangan", "pakualaman-umbulharjo", "umbulharjo-giwangan", "malioboro-street", "station-malioboro", "kilometre-zero-kraton"],
};

export function cellsAlong(line: readonly LngLat[], every = 60): string[] {
  const along = chainage(line);
  const total = along.at(-1)!;
  const cells: string[] = [];
  for (let m = 0; ; m += every) {
    const cell = cellOf(pointAlong(line, along, Math.min(m, total)));
    if (cell !== cells.at(-1)) cells.push(...(cells.length ? gridPathCells(cells.at(-1)!, cell).slice(1) : [cell]));
    if (m >= total) return cells;
  }
}

const cache = new Map<RegionCode, readonly string[]>();
/** The green corridor of a city: every hexagon that a rail line, a bike corridor or one of the streets above runs through. Public, and sorted. */
export function corridorOf(region: RegionCode): readonly string[] {
  const known = cache.get(region);
  if (known) return known;
  const green = NETWORK[region].links.filter((l) => l.type === "RAIL" || l.type === "BIKE_CORRIDOR" || STREETS[region].includes(l.code));
  const cells = [...new Set(green.flatMap((l) => cellsAlong(l.line)))].sort();
  cache.set(region, cells);
  return cells;
}
