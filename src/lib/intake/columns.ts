import { LABS_CENTER, REACH_KM } from "./places";
import { REGIONS, type RegionCode } from "../city/types";
import { haversine } from "../geo";
import { numberOf, type Cell, type Row } from "./table";
import { orderOf, timeReader, type DateOrder } from "./time";

/** What a file holds. Points come from phones (MPD), calls from masts (CDR), counts from stations and sensors. A mast list says where the masts stand. */
export const KINDS = ["MPD", "CDR", "COUNTS"] as const;
export type Kind = (typeof KINDS)[number];
export const ROLES = ["device", "time", "clock", "lat", "lng", "mast", "place", "operator", "count"] as const;
export type Role = (typeof ROLES)[number];
/** The column of each role, by its position. */
export type Mapping = Partial<Record<Role, number>>;
export type Layout = { kind: Kind; mapping: Mapping; /** Whether the first row holds names. */ header: boolean; order: DateOrder };
export type Sheet = { file: string; names: string[]; header: boolean; sample: Row[] };

export const NEEDS: Record<Kind, readonly (readonly Role[])[]> = {
  MPD: [["device"], ["time"], ["lat"], ["lng"]],
  CDR: [["device"], ["time"], ["mast", "lat"]],
  COUNTS: [["time"], ["count"], ["place", "lat"]],
};
/** Roles that a kind can use. */
export const USES: Record<Kind, readonly Role[]> = {
  MPD: ["device", "time", "clock", "lat", "lng"], CDR: ["device", "time", "clock", "mast", "lat", "lng"], COUNTS: ["time", "clock", "place", "operator", "lat", "lng", "count"],
};

/** Names in the wild, English and Indonesian, without spaces and signs. The first that is found wins. */
const NAMES: Record<Role, readonly string[]> = {
  device: ["maid", "adid", "aaid", "gaid", "idfa", "advertisingid", "advertiserid", "deviceid", "device", "msisdn", "imsi", "imei", "subscriberid", "subscriber", "caller", "callerid", "callingnumber", "callingparty", "callingpartynumber", "anumber", "aparty", "hashedid", "userid", "user", "uid", "phoneid", "customerid", "nomor", "idperangkat", "pid", "id"],
  time: ["timestamp", "datetime", "eventtime", "starttime", "startdatetime", "calltime", "callstart", "calldate", "begintime", "utctimestamp", "locationat", "recordedat", "createdat", "time", "waktu", "date", "tanggal", "ts", "epoch", "t"],
  clock: ["clock", "timeofday", "hour", "jam", "time", "waktu"],
  lat: ["latitude", "lat", "lintang", "celllat", "sitelat", "btslat", "towerlat", "y"],
  lng: ["longitude", "lng", "lon", "long", "bujur", "celllon", "celllng", "celllong", "sitelon", "sitelng", "sitelong", "btslon", "btslng", "btslong", "towerlon", "towerlng", "towerlong", "x"],
  mast: ["cellid", "cgi", "ecgi", "eci", "firstcell", "startcell", "cell", "siteid", "site", "btsid", "bts", "towerid", "tower", "antennaid", "antenna", "enodebid", "enodeb", "ci"],
  place: ["place", "placename", "station", "stationname", "stop", "stopname", "sensor", "sensorid", "sensorname", "location", "locationname", "node", "halte", "stasiun", "lokasi", "tempat", "name", "nama"],
  operator: ["operator", "silo", "modality", "mode", "moda", "transport"],
  count: ["count", "counts", "passengers", "rides", "vehicles", "volume", "flow", "ridership", "entries", "total", "jumlah", "penumpang", "kendaraan", "value", "n"],
};
const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** A first row without a number or a moment in it is taken for names. */
export function headed(rows: readonly Row[]): boolean {
  const first = rows[0];
  if (!first) return false;
  const read = timeReader("JOG", "DMY");
  return first.every((c) => typeof c === "string" && Number.isNaN(numberOf(c)) && Number.isNaN(read(c))) || (first.some((c) => typeof c === "string" && Object.values(NAMES).flat().includes(plain(c)) && plain(c).length > 1) && first.every((c) => c === null || typeof c === "string"));
}

export function sheetOf(file: string, rows: readonly Row[]): Sheet {
  const header = headed(rows);
  const width = Math.max(0, ...rows.slice(0, 20).map((r) => r.length));
  return { file, header, names: Array.from({ length: width }, (_, i) => (header && rows[0]![i] ? String(rows[0]![i]).replace(/^\uFEFF/, "").trim() : `Column ${i + 1}`)), sample: rows.slice(header ? 1 : 0, 200) };
}

const column = (rows: readonly Row[], i: number): Cell[] => rows.map((r) => r[i] ?? null).filter((c) => c !== null && c !== "");
const most = (cells: readonly Cell[], fits: (c: Cell) => boolean) => cells.length > 0 && cells.filter(fits).length / cells.length >= 0.8;
const between = (low: number, high: number) => (c: Cell) => { const n = numberOf(c); return n >= low && n <= high; };

/** A guess at the columns: by name first, and where names say nothing, by what is in them. */
export function layoutOf(sheet: Sheet): Layout {
  const { names, sample } = sheet;
  const mapping: Mapping = {};
  const taken = new Set<number>();
  const take = (role: Role, i: number) => { if (i >= 0 && !taken.has(i)) { mapping[role] = i; taken.add(i); } };
  const find = (role: Role, fits: (c: Cell) => boolean = () => true) => {
    for (const n of NAMES[role]) {
      const i = names.findIndex((x, k) => plain(x) === n && !taken.has(k) && most(column(sample, k), fits));
      if (i >= 0) return i;
    }
    return -1;
  };
  const order = orderOf(sample.flat());
  const read = timeReader("JOG", order);
  const isTime = (c: Cell) => !Number.isNaN(read(c));

  // Up to 180 for both, because the two are swapped now and then.
  take("lat", find("lat", between(-180, 180)));
  take("lng", find("lng", between(-180, 180)));
  // "date" and "time" side by side: the day in the one, the time of day in the other.
  const day = names.findIndex((n, k) => ["date", "tanggal", "calldate", "day"].includes(plain(n)) && most(column(sample, k), isTime));
  const ofDay = names.findIndex((n, k) => k !== day && NAMES.clock.includes(plain(n)) && most(column(sample, k), (c) => (typeof c === "string" && /^\s*\d{1,2}[:.]\d{2}/.test(c)) || (c instanceof Date && c.getTime() < 86_400_000)));
  if (day >= 0 && ofDay >= 0) { take("time", day); take("clock", ofDay); } else take("time", find("time", isTime));
  if (mapping.time === undefined) take("time", names.findIndex((_, k) => !taken.has(k) && most(column(sample, k), isTime)));
  take("mast", find("mast"));
  take("count", find("count", (c) => numberOf(c) >= 0));
  take("operator", find("operator"));
  take("device", find("device"));
  take("place", find("place"));

  if (mapping.lat === undefined || mapping.lng === undefined) {
    // Two neighbouring columns of fractions that make a point near one of the cities.
    for (let i = 0; i + 1 < names.length; i++) {
      if (taken.has(i) || taken.has(i + 1)) continue;
      const pairs = sample.map((r) => [numberOf(r[i]), numberOf(r[i + 1])] as const).filter(([a, b]) => a % 1 !== 0 && b % 1 !== 0 && !Number.isNaN(a + b));
      if (pairs.length < sample.length * 0.8 || !pairs.length) continue;
      if (pairs.filter(([a, b]) => cityOf(b, a)).length > pairs.length / 2) { take("lat", i); take("lng", i + 1); break; }
      if (pairs.filter(([a, b]) => cityOf(a, b)).length > pairs.length / 2) { take("lng", i); take("lat", i + 1); break; }
    }
  } else {
    // Swapped by mistake, which happens a lot.
    const points = sample.map((r) => [numberOf(r[mapping.lat!]), numberOf(r[mapping.lng!])] as const);
    const right = points.filter(([a, b]) => cityOf(b, a)).length;
    if (points.filter(([a, b]) => cityOf(a, b)).length > right) [mapping.lat, mapping.lng] = [mapping.lng, mapping.lat];
  }
  if (mapping.device === undefined && mapping.count === undefined) {
    // Something that comes back now and then, and is neither a point nor a moment.
    take("device", names.findIndex((_, k) => { const c = column(sample, k); return !taken.has(k) && c.length > sample.length * 0.8 && new Set(c.map(String)).size > Math.min(4, c.length / 3) && !most(c, (x) => typeof x === "string" && x.includes(" ")); }));
  }

  const calls = names.some((n) => /duration|callee|called|bparty|bnumber|calltype|durasi/.test(plain(n))) || mapping.mast !== undefined;
  const counted = mapping.count !== undefined && (mapping.device === undefined || mapping.place !== undefined);
  const kind: Kind = counted ? "COUNTS" : calls ? "CDR" : "MPD";
  return { kind, mapping: Object.fromEntries(Object.entries(mapping).filter(([r]) => USES[kind].includes(r as Role))), header: sheet.header, order };
}

/** Masts and where they stand, without a time: the second file that often comes with a CDR. */
export const isMastList = (sheet: Sheet, layout: Layout) => {
  const m = layoutOfMasts(sheet);
  return m !== null && layout.mapping.time === undefined;
};
export function layoutOfMasts(sheet: Sheet): Required<Pick<Mapping, "mast" | "lat" | "lng">> | null {
  const by = (role: Role) => { for (const n of NAMES[role]) { const i = sheet.names.findIndex((x) => plain(x) === n); if (i >= 0) return i; } return -1; };
  const [lat, lng] = [by("lat"), by("lng")];
  let mast = by("mast");
  if (mast < 0) mast = sheet.names.findIndex((x) => ["id", "name", "code"].includes(plain(x)));
  return mast >= 0 && lat >= 0 && lng >= 0 ? { mast, lat, lng } : null;
}

export const missing = ({ kind, mapping }: Pick<Layout, "kind" | "mapping">): Role[] =>
  NEEDS[kind].flatMap((any) => (any.some((r) => mapping[r] !== undefined) ? [] : [any[0]!])).concat(mapping.lat !== undefined && mapping.lng === undefined ? ["lng"] : []);

/** Which of the two cities a point belongs to, if any. */
export function cityOf(lng: number, lat: number): RegionCode | null {
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
  return REGIONS.find((r) => haversine(LABS_CENTER[r], [lng, lat]) <= REACH_KM * 1000) ?? null;
}
