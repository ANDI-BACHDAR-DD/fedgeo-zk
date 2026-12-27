import { cellToLatLng, latLngToCell } from "h3-js";
import { REGION } from "../city/regions";
import type { RegionCode } from "../city/types";
import { datasetFrom, usualError, type Counts } from "../fed/data";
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
  training: Training;
};
export type Training = { ok: true; days: number; places: number; usual: number } | { ok: false; days: number; why: "DAYS" | "DISTRICTS"; districts: number; places: number };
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

type Columns = { rows: number; left: LeftOut; device: Int32Array; time: Int32Array; lat: Float32Array; lng: Float32Array; weight: Float32Array | null; node: Int32Array | null; devices: number };

/** The numbers of one import. They stay in the worker, and only sums come out. */
export class Finished {
  private counted: Counts | null = null;
  constructor(readonly region: RegionCode, readonly kind: Layout["kind"], private readonly c: Columns, private readonly nearest: (p: LngLat, device: number) => number) {}
  get size() { return this.c.time.length; }

  facts(): Facts {
    const { c, kind } = this;
    let [first, last] = [Infinity, -Infinity];
    for (const t of c.time) { if (t < first) first = t; if (t > last) last = t; }
    const seen = new Int32Array(kind === "COUNTS" ? 0 : c.devices);
    if (seen.length) for (const d of c.device) seen[d]!++;
    const active = seen.filter((x) => x > 0).sort();
    return {
      region: this.region, kind, rows: c.rows, kept: this.size, left: c.left, devices: kind === "COUNTS" ? null : active.length, first, last,
      once: active.length ? active.filter((x) => x === 1).length / active.length : 0, median: active[Math.floor(active.length / 2)] ?? 0, training: this.training(first, last),
    };
  }

  /** Records of every place in steps of 15 minutes. A device counts once for each place and step. Only whole days, but an almost whole one at either end is taken too. */
  counts(first: number, last: number): Counts {
    if (this.counted) return this.counted;
    const { c } = this;
    const start = Math.floor(first / DAY) + (first % DAY > DAY / 4 ? 1 : 0);
    const end = Math.floor(last / DAY) + (last % DAY >= (DAY * 3) / 4 ? 1 : 0);
    const days = Math.max(0, end - start);
    const n = REGION[this.region].nodes.length;
    const counts = new Float64Array(days * (DAY / BIN) * n);
    const near = new Map<string, number>();
    const seen = new Set<number>();
    let before = -1;
    for (let i = 0; i < c.time.length; i++) {
      const step = Math.floor((c.time[i]! - start * DAY) / BIN);
      if (step < 0 || step >= days * (DAY / BIN)) continue;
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
    return (this.counted = { counts, days, firstWeekday: (((start + 3) % 7) + 7) % 7 });
  }

  private training(first: number, last: number): Training {
    if (!this.size) return { ok: false, why: "DAYS", days: 0, districts: 0, places: 0 };
    const counts = this.counts(first, last);
    if (counts.days < MIN_DAYS) return { ok: false, why: "DAYS", days: counts.days, districts: 0, places: 0 };
    const data = datasetFrom(this.region, counts);
    const districts = data.clients.filter((x) => x.nodes.length).length;
    const places = data.clients.reduce((s, x) => s + x.nodes.length, 0);
    return districts === 9 ? { ok: true, days: counts.days, places, usual: usualError(data) } : { ok: false, why: "DISTRICTS", days: counts.days, districts, places };
  }

  /** How many different devices were in each hexagon, in all and hour by hour. Fewer than `least` are not told. */
  density(resolution: number, least: number): Density {
    const { c } = this;
    const n = this.size;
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
