import { cellToLatLng, latLngToCell } from "h3-js";
import { REGION } from "../city/regions";
import type { RegionCode } from "../city/types";
import { datasetFrom, testDays, usualError, type Counts } from "../fed/data";
import { simpleError } from "../fed/simple";
import { haversine, type LngLat } from "../geo";
import { cityOf, type Layout, type Role } from "./columns";
import { MIN_DAYS } from "./limits";
import { numberOf, type Cell, type Row } from "./table";
import { timeReader } from "./time";

/** Why rows were left out. */
export type LeftOut = { time: number; point: number; outside: number; mast: number; device: number; place: number; repeated: number };
export type Facts = {
  region: RegionCode; kind: Layout["kind"]; rows: number; kept: number; left: LeftOut;
  /** Null for counts, which know no devices. */
  devices: number | null; once: number; median: number;
  /** First and last moment, on the clock of the city. */
  first: number; last: number;
  shared: Shared | null;
  /** Fewest and most devices on a day with 24 hours, when there are at least two. */
  daily: { least: number; most: number } | null;
  training: Training;
};
/**
 * Spots that many devices share to the last digit, about a metre. Phones do not do that. Such a point stands for a district, a mast or a
 * network address, and it draws a crowd on the map where nobody was.
 */
export type Shared = { /** So many devices make a point suspicious. */ least: number; points: number; records: number; /** All records, these included. */ of: number; /** Devices that were seen nowhere else. */ only: number; /** Devices at the fullest one. */ most: number };
export type Training = { ok: true; days: number; test: number; places: number; usual: number; /** Error of a plain moving average. */ simple: number; /** Whether counts were set against the volume of the day before. */ scaled: boolean } | { ok: false; days: number; why: "DAYS" | "DISTRICTS"; districts: number; places: number };
/** What leaves the worker: hexagons with enough devices, by hour. No device and no single record. */
export type Density = {
  cells: string[]; near: string[]; /** Devices, or counts, over the whole period. */ total: number[];
  /** First full hour, and how many hours. */
  from: number; hours: number;
  /** For each hour the hexagons to show and their values. */
  byHour: { cell: number[]; value: number[] }[];
  /** All devices and records of an hour, also those in hexagons that are not shown. */
  perHour: { devices: number; records: number }[];
  hidden: number;
};

const BIN = 900;
const HOUR = 3600;
const DAY = 86_400;
/** Further than this from every place, a record says nothing about any of them. */
const REACH_M = { MPD: 1000, CDR: 1500, COUNTS: 300 } as const;

class Growing<T extends Int32Array | Float32Array> {
  length = 0;
  constructor(private data: T, private readonly make: (n: number) => T) {}
  push(x: number) {
    if (this.length === this.data.length) { const next = this.make(this.data.length * 2); next.set(this.data); this.data = next; }
    this.data[this.length++] = x;
  }
  get all(): T { return this.data.subarray(0, this.length) as T; }
}
const ints = () => new Growing(new Int32Array(4096), (n) => new Int32Array(n));
const floats = () => new Growing(new Float32Array(4096), (n) => new Float32Array(n));

const plain = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const OPERATOR: readonly RegExp[] = [/rail|train|transit|bus|kai|kereta|sbb|transjogja/, /bike|micro|cycle|sepeda|publibike|scooter/, /road|street|vehicle|car|traffic|sensor|jalan|kendaraan/];

/** Takes rows one by one and keeps numbers only. Device names turn into 0, 1, 2 … and are forgotten with the page. */
export class Collector {
  private readonly device = ints();
  private readonly time = ints();
  private readonly lat = floats();
  private readonly lng = floats();
  private readonly weight = floats();
  /** For counts: the place they belong to. */
  private readonly node = ints();
  private readonly names = new Map<string, number>();
  private readonly left: LeftOut = { time: 0, point: 0, outside: 0, mast: 0, device: 0, place: 0, repeated: 0 };
  private rows = 0;
  private readonly read: ReturnType<typeof timeReader>;
  private readonly nodeByName = new Map<string, number[]>();

  constructor(private readonly region: RegionCode, private readonly layout: Layout, private readonly masts: ReadonlyMap<string, LngLat> = new Map()) {
    this.read = timeReader(region, layout.order);
    for (const n of REGION[region].nodes) for (const key of new Set([plain(n.name), plain(n.place)])) this.nodeByName.set(key, [...(this.nodeByName.get(key) ?? []), n.index]);
    // The full id, such as "SBB_RAIL:hb", names one place of one operator.
    for (const n of REGION[region].nodes) this.nodeByName.set(plain(n.id), [n.index]);
  }

  add(row: Row) {
    this.rows++;
    const { mapping, kind } = this.layout;
    const get = (role: Role): Cell | undefined => (mapping[role] === undefined ? undefined : (row[mapping[role]] ?? null));
    const at = this.read(get("time"), get("clock"));
    if (Number.isNaN(at) || at < 0 || at > 2 ** 31 - 1) return void this.left.time++;

    let lat = numberOf(get("lat"));
    let lng = numberOf(get("lng"));
    if (Number.isNaN(lat + lng) && mapping.mast !== undefined) {
      const mast = this.masts.get(String(get("mast") ?? "").trim());
      if (!mast) return void this.left.mast++;
      [lng, lat] = mast;
    }
    let node = -1;
    if (kind === "COUNTS" && Number.isNaN(lat + lng)) {
      node = this.nodeOf(get("place"), get("operator"));
      if (node < 0) return void this.left.place++;
      [lng, lat] = REGION[this.region].nodes[node]!.at;
    }
    if (Number.isNaN(lat + lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return void this.left.point++;
    if (cityOf(lng, lat) !== this.region) return void this.left.outside++;

    let device = 0;
    let weight = 1;
    if (kind === "COUNTS") {
      weight = numberOf(get("count"));
      if (!(weight >= 0) || !Number.isFinite(weight)) return void this.left.place++;
      if (node < 0) node = this.nearest([lng, lat], REACH_M.COUNTS, this.silo(get("operator")), 0);
    } else {
      const name = String(get("device") ?? "").trim();
      if (!name) return void this.left.device++;
      const known = this.names.get(name);
      if (known === undefined) { device = this.names.size; this.names.set(name, device); } else device = known;
    }
    this.device.push(device); this.time.push(at); this.lat.push(lat); this.lng.push(lng);
    if (kind === "COUNTS") { this.weight.push(weight); this.node.push(node); }
  }

  private silo(operator: Cell | undefined): number {
    if (typeof operator !== "string") return -1;
    const text = plain(operator);
    const exact = REGION[this.region].silos.findIndex((s) => plain(s.code) === text || plain(s.name) === text || plain(s.modality) === text);
    return exact >= 0 ? exact : OPERATOR.findIndex((r) => r.test(text));
  }
  private nodeOf(place: Cell | undefined, operator: Cell | undefined): number {
    if (place === null || place === undefined) return -1;
    const found = this.nodeByName.get(plain(String(place))) ?? [];
    if (found.length < 2) return found[0] ?? -1;
    const silo = this.silo(operator);
    return found.find((i) => REGION[this.region].nodes[i]!.silo === silo) ?? -1;
  }
  /** The nearest place within reach. Where several operators share it, a device always goes to the same one of them. */
  private nearest(p: LngLat, reach: number, silo: number, device: number): number {
    const near = REGION[this.region].nodes.filter((n) => silo < 0 || n.silo === silo).map((n) => ({ index: n.index, meters: haversine(n.at, p) }));
    const best = Math.min(...near.map((n) => n.meters));
    if (best > reach) return -1;
    const found = near.filter((n) => n.meters <= best + 60);
    return found[device % found.length]!.index;
  }

  /** Numbers of rows after the same record of the same device was taken out where it came twice. */
  finish(): Finished {
    const n = this.time.length;
    const [device, time, lat, lng] = [this.device.all, this.time.all, this.lat.all, this.lng.all];
    const counting = this.layout.kind === "COUNTS";
    let order = Uint32Array.from({ length: n }, (_, i) => i);
    if (!counting) {
      order.sort((a, b) => device[a]! - device[b]! || time[a]! - time[b]! || lat[a]! - lat[b]! || lng[a]! - lng[b]!);
      const keep: number[] = [];
      for (let k = 0; k < n; k++) {
        const [i, p] = [order[k]!, order[k - 1]!];
        if (k > 0 && device[i] === device[p] && time[i] === time[p] && lat[i] === lat[p] && lng[i] === lng[p]) this.left.repeated++; else keep.push(i);
      }
      order = Uint32Array.from(keep);
    }
    const pick = <T extends Int32Array | Float32Array>(from: T): T => { const out = from.slice(0, order.length) as T; order.forEach((i, k) => { out[k] = from[i]!; }); return out; };
    return new Finished(this.region, this.layout.kind, { rows: this.rows, left: this.left, device: pick(device), time: pick(time), lat: pick(lat), lng: pick(lng), weight: counting ? pick(this.weight.all) : null, node: counting ? pick(this.node.all) : null, devices: this.names.size }, (p, d) => this.nearest(p, REACH_M[this.layout.kind], -1, d));
  }
}

/** Whole days, but an almost whole one at either end is taken too. */
function wholeDays(first: number, last: number): { start: number; days: number } {
  const start = Math.floor(first / DAY) + (first % DAY > DAY / 4 ? 1 : 0);
  const end = Math.floor(last / DAY) + (last % DAY >= (DAY * 3) / 4 ? 1 : 0);
  return { start, days: Math.max(0, end - start) };
}

/**
 * Sets the counts of phones against the volume of the last 24 hours. A supplier of such data can deliver ten times as many phones from one
 * day to the next, and without this a model would learn the deliveries. Only what is known at a moment is used: a volume that contained
 * the rest of the day would tell the forecast about the future. The first day has nothing before it and takes its own mean.
 */
export function againstVolume(counts: Float64Array, n: number): Float64Array {
  const perDay = DAY / BIN;
  const steps = counts.length / n;
  const total = Array.from({ length: steps }, (_, t) => { let s = 0; for (let i = 0; i < n; i++) s += counts[t * n + i]!; return s; });
  const level = total.reduce((a, b) => a + b, 0) / Math.max(1, steps);
  const first = total.slice(0, perDay).reduce((a, b) => a + b, 0) / perDay;
  const out = new Float64Array(counts.length);
  let window = 0;
  for (let t = 0; t < steps; t++) {
    window += total[t]! - (t >= perDay ? total[t - perDay]! : 0);
    const volume = t < perDay ? first : window / perDay;
    if (volume > 0) for (let i = 0; i < n; i++) out[t * n + i] = (counts[t * n + i]! * level) / volume;
  }
  return out;
}

type Columns = { rows: number; left: LeftOut; device: Int32Array; time: Int32Array; lat: Float32Array; lng: Float32Array; weight: Float32Array | null; node: Int32Array | null; devices: number };

/** The numbers of one import. They stay in the worker, and only sums come out. */
export class Finished {
  private counted = new Map<boolean, Counts>();
  private known = new Map<boolean, Facts>();
  /** Marks the records at shared points. */
  private readonly atShared: Uint8Array;
  readonly shared: Shared | null = null;
  constructor(readonly region: RegionCode, readonly kind: Layout["kind"], private readonly c: Columns, private readonly nearest: (p: LngLat, device: number) => number) {
    this.atShared = new Uint8Array(c.time.length);
    // Masts are shared by their nature, and counts have no devices.
    if (kind === "MPD") this.shared = this.findShared();
  }
  private findShared(): Shared | null {
    const { device, lat, lng, devices } = this.c;
    const least = Math.max(10, Math.min(50, Math.round(devices / 2000)));
    const spot = (i: number) => Math.round((lat[i]! + 90) * 1e5) * 4e7 + Math.round((lng[i]! + 180) * 1e5);
    const seen = new Map<number, { last: number; devices: number }>();
    // The rows of a device stand together, so it is counted once when only the last one is remembered.
    for (let i = 0; i < device.length; i++) {
      const s = seen.get(spot(i));
      if (!s) seen.set(spot(i), { last: device[i]!, devices: 1 }); else if (s.last !== device[i]) { s.last = device[i]!; s.devices++; }
    }
    let [points, records, most] = [0, 0, 0];
    for (const s of seen.values()) if (s.devices >= least) { points++; most = Math.max(most, s.devices); }
    if (!points) return null;
    const elsewhere = new Uint8Array(devices);
    const here = new Uint8Array(devices);
    for (let i = 0; i < device.length; i++) if (seen.get(spot(i))!.devices >= least) { this.atShared[i] = 1; here[device[i]!] = 1; records++; } else elsewhere[device[i]!] = 1;
    return { least, points, records, of: device.length, most, only: here.reduce((s, x, d) => s + (x && !elsewhere[d] ? 1 : 0), 0) };
  }
  /** Whether a record takes part. */
  private takes(i: number, keep: boolean) { return keep || this.atShared[i] === 0; }
  get size() { return this.c.time.length; }

  /** With `keep`, records at shared points take part. */
  facts(keep = false): Facts {
    const ready = this.known.get(keep);
    if (ready) return ready;
    const { c, kind } = this;
    let [first, last] = [Infinity, -Infinity];
    for (const t of c.time) { if (t < first) first = t; if (t > last) last = t; }
    const seen = new Int32Array(kind === "COUNTS" ? 0 : c.devices);
    if (seen.length) for (let i = 0; i < c.device.length; i++) if (this.takes(i, keep)) seen[c.device[i]!]!++;
    const active = seen.filter((x) => x > 0).sort();
    const made: Facts = {
      region: this.region, kind, rows: c.rows, kept: this.size - (keep || !this.shared ? 0 : this.shared.records), left: c.left, devices: kind === "COUNTS" ? null : active.length, first, last,
      once: active.length ? active.filter((x) => x === 1).length / active.length : 0, median: active[Math.floor(active.length / 2)] ?? 0, shared: this.shared, daily: this.daily(first, last, keep), training: this.training(first, last, keep),
    };
    this.known.set(keep, made);
    return made;
  }

  /** Records of every place in steps of 15 minutes. A device counts once for each place and step. Only whole days, but an almost whole one at either end is taken too. */
  counts(first: number, last: number, keep = false): Counts {
    const ready = this.counted.get(keep);
    if (ready) return ready;
    const { c } = this;
    const { start, days } = wholeDays(first, last);
    const n = REGION[this.region].nodes.length;
    const counts = new Float64Array(days * (DAY / BIN) * n);
    const near = new Map<string, number>();
    const seen = new Set<number>();
    let before = -1;
    for (let i = 0; i < c.time.length; i++) {
      const step = Math.floor((c.time[i]! - start * DAY) / BIN);
      if (step < 0 || step >= days * (DAY / BIN) || !this.takes(i, keep)) continue;
      let node: number;
      if (c.node) node = c.node[i]!;
      else {
        // Rows are in order of device and time, so what was seen has to be known for one device only.
        if (c.device[i] !== before) { seen.clear(); before = c.device[i]!; }
        const key = `${c.lat[i]!.toFixed(4)},${c.lng[i]!.toFixed(4)},${c.device[i]! % 6}`;
        const known = near.get(key);
        node = known ?? this.nearest([c.lng[i]!, c.lat[i]!], c.device[i]!);
        if (known === undefined && near.size < 2_000_000) near.set(key, node);
        if (node >= 0) { const once = step * n + node; if (seen.has(once)) continue; seen.add(once); }
      }
      if (node >= 0) counts[step * n + node]! += c.weight ? c.weight[i]! : 1;
    }
    // Day 0 of 1970 was a Thursday.
    const made: Counts = { counts: c.weight ? counts : againstVolume(counts, n), days, firstWeekday: (((start + 3) % 7) + 7) % 7 };
    this.counted.set(keep, made);
    return made;
  }

  private daily(first: number, last: number, keep: boolean): Facts["daily"] {
    const { c } = this;
    const { start, days } = wholeDays(first, last);
    if (c.weight || days < 2) return null;
    const count = new Int32Array(days);
    let [device, day] = [-1, -1];
    for (let i = 0; i < c.time.length; i++) {
      if (!this.takes(i, keep)) continue;
      const d = Math.floor(c.time[i]! / DAY) - start;
      if (c.device[i] === device && d === day) continue;
      [device, day] = [c.device[i]!, d];
      if (d >= 0 && d < days) count[d]!++;
    }
    return { least: Math.min(...count), most: Math.max(...count) };
  }

  private training(first: number, last: number, keep: boolean): Training {
    if (!this.size) return { ok: false, why: "DAYS", days: 0, districts: 0, places: 0 };
    const counts = this.counts(first, last, keep);
    if (counts.days < MIN_DAYS) return { ok: false, why: "DAYS", days: counts.days, districts: 0, places: 0 };
    const { days } = counts;
    const test = testDays(days);
    const data = datasetFrom(this.region, counts);
    const districts = data.clients.filter((x) => x.nodes.length).length;
    const places = data.clients.reduce((s, x) => s + x.nodes.length, 0);
    return districts === 9 ? { ok: true, days, test, places, usual: usualError(data), simple: simpleError(data), scaled: this.c.weight === null } : { ok: false, why: "DISTRICTS", days: counts.days, districts, places };
  }

  /** How many different devices were in each hexagon, in all and hour by hour. Fewer than `least` are not told. */
  density(resolution: number, least: number, keep = false): Density {
    let { c } = this;
    if (!keep && this.shared) {
      const some = Uint32Array.from({ length: this.size }, (_, i) => i).filter((i) => this.takes(i, keep));
      const pick = <T extends Int32Array | Float32Array>(from: T): T => { const out = from.slice(0, some.length) as T; some.forEach((i, k) => { out[k] = from[i]!; }); return out; };
      c = { ...c, device: pick(c.device), time: pick(c.time), lat: pick(c.lat), lng: pick(c.lng) };
    }
    const n = c.time.length;
    const counting = c.weight !== null;
    const enough = counting ? 0 : least;
    let [first, last] = [Infinity, -Infinity];
    for (const t of c.time) { if (t < first) first = t; if (t > last) last = t; }
    const from = n ? Math.floor(first / HOUR) * HOUR : 0;
    const hours = n ? Math.floor((last - from) / HOUR) + 1 : 0;
    const index = new Map<string, number>();
    const cell = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const id = latLngToCell(c.lat[i]!, c.lng[i]!, resolution);
      let k = index.get(id);
      if (k === undefined) { k = index.size; index.set(id, k); }
      cell[i] = k;
    }
    const names = [...index.keys()];
    const total = new Float64Array(names.length);
    const perHour = Array.from({ length: hours }, () => ({ devices: 0, records: 0 }));
    const inHour = new Map<number, number>();
    if (counting) {
      for (let i = 0; i < n; i++) { const h = Math.floor((c.time[i]! - from) / HOUR); const w = c.weight![i]!; total[cell[i]!]! += w; perHour[h]!.records += w; const key = h * names.length + cell[i]!; inHour.set(key, (inHour.get(key) ?? 0) + w); }
    } else {
      // Sorted keys put the same device next to itself, which counts it once.
      const distinct = (key: (i: number) => number, tell: (group: number) => void) => {
        const keys = Float64Array.from({ length: n }, (_, i) => key(i) * c.devices + c.device[i]!).sort();
        keys.forEach((k, j) => { if (j === 0 || k !== keys[j - 1]) tell(Math.floor(k / c.devices)); });
      };
      distinct((i) => cell[i]!, (g) => { total[g]!++; });
      distinct((i) => Math.floor((c.time[i]! - from) / HOUR), (g) => { perHour[g]!.devices++; });
      distinct((i) => Math.floor((c.time[i]! - from) / HOUR) * names.length + cell[i]!, (g) => { inHour.set(g, (inHour.get(g) ?? 0) + 1); });
      for (const t of c.time) perHour[Math.floor((t - from) / HOUR)]!.records++;
    }
    const shown = names.map((_, i) => i).filter((i) => total[i]! >= enough && total[i]! > 0).sort((a, b) => total[b]! - total[a]!);
    const place = new Map(shown.map((i, k) => [i, k]));
    const byHour = Array.from({ length: hours }, () => ({ cell: [] as number[], value: [] as number[] }));
    for (const [key, value] of inHour) {
      const k = place.get(key % names.length);
      if (k === undefined || value < enough || value === 0) continue;
      const h = byHour[Math.floor(key / names.length)]!;
      h.cell.push(k); h.value.push(value);
    }
    const nodes = REGION[this.region].nodes;
    const nearestName = (id: string) => { const [lat, lng] = cellToLatLng(id); return nodes.reduce((a, b) => (haversine(b.at, [lng, lat]) < haversine(a.at, [lng, lat]) ? b : a)); };
    return {
      cells: shown.map((i) => names[i]!), total: shown.map((i) => total[i]!), from, hours, byHour, perHour, hidden: names.length - shown.length,
      near: shown.map((i) => { const node = nearestName(names[i]!); const [lat, lng] = cellToLatLng(names[i]!); const m = haversine(node.at, [lng, lat]); return m < 700 ? node.name : `${(m / 1000).toFixed(m < 9500 ? 1 : 0)} km from ${node.name}`; }),
    };
  }
}
