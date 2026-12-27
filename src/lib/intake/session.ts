import { REGION } from "../city/regions";
import { REGIONS, type RegionCode } from "../city/types";
import type { LngLat } from "../geo";
import { Collector, type Finished } from "./collect";
import { cityOf, isMastList, layoutOf, layoutOfMasts, missing, sheetOf, type Layout, type Role, type Sheet } from "./columns";
import { IntakeError, sourcesOf, type ReadXlsx, type Source } from "./files";
import { numberOf } from "./table";

/** What was found in the files, before all of it is read. */
export type Found = {
  files: string[]; ignored: string[]; /** Rows of the mast list, when one came along. */ masts: number;
  names: string[]; /** One value of each column. Those that could name a person are cut. */ examples: string[];
  layout: Layout; missing: Role[]; /** The city that the first rows lie in. */ city: RegionCode | null;
};

const signature = (s: Sheet) => `${s.names.length}:${s.header ? s.names.join("|").toLowerCase() : ""}`;
const cut = (text: string) => (text.length > 12 ? `${text.slice(0, 4)}…${text.slice(-4)}` : text.length > 4 ? `${text.slice(0, 2)}…` : text);

/** One import from the choice of files to the numbers. It knows nothing about workers or pages. */
export class Session {
  private main: { source: Source; sheet: Sheet }[] = [];
  private masts = new Map<string, LngLat>();
  found: Found | null = null;

  constructor(private readonly readXlsx: ReadXlsx) {}

  async open(files: readonly File[]): Promise<Found> {
    const sources = await sourcesOf(files, this.readXlsx);
    if (!sources.length) throw new IntakeError("No table was found in there. CSV, TSV, XLSX, ZIP and GZ can be read.");
    const all = await Promise.all(sources.map(async (source) => ({ source, sheet: sheetOf(source.name, await source.head()) })));
    const read = all.filter((x) => x.sheet.names.length > 1 && x.sheet.sample.length).map((x) => ({ ...x, layout: layoutOf(x.sheet) }));
    if (!read.length) throw new IntakeError("These files hold no rows with several columns.");

    const lists = read.length > 1 ? read.filter((x) => isMastList(x.sheet, x.layout)) : [];
    this.masts = new Map();
    for (const { source, sheet } of lists) {
      const at = layoutOfMasts(sheet)!;
      let first = sheet.header;
      await source.each((row) => {
        if (first) { first = false; return; }
        const [lat, lng] = [numberOf(row[at.lat]), numberOf(row[at.lng])];
        if (!Number.isNaN(lat + lng)) this.masts.set(String(row[at.mast] ?? "").trim(), [lng, lat]);
      }, () => {});
    }
    // Files with the same columns belong together. The group with the most in it is the one that is meant.
    const groups = new Map<string, typeof read>();
    for (const x of read) if (!lists.includes(x)) groups.set(signature(x.sheet), [...(groups.get(signature(x.sheet)) ?? []), x]);
    const ranked = [...groups.values()].sort((a, b) => Number(missing(a[0]!.layout).length > 0) - Number(missing(b[0]!.layout).length > 0) || b.reduce((s, x) => s + x.source.bytes, 0) - a.reduce((s, x) => s + x.source.bytes, 0));
    if (!ranked.length) throw new IntakeError("Only a list of masts was found. Add the file with the calls.");
    this.main = ranked[0]!;
    const { sheet, layout } = ranked[0]![0]!;
    const device = layout.mapping.device;
    return (this.found = {
      files: this.main.map((x) => x.source.name), ignored: read.filter((x) => !lists.includes(x) && !this.main.includes(x)).map((x) => x.source.name), masts: this.masts.size,
      names: sheet.names, examples: sheet.names.map((_, i) => { const v = sheet.sample.find((r) => r[i] !== null && r[i] !== "")?.[i]; const text = v instanceof Date ? v.toISOString().slice(0, 16).replace("T", " ") : String(v ?? ""); return i === device || /^[0-9a-f-]{16,}$|^\+?\d{9,}$/i.test(text) && i !== layout.mapping.time ? cut(text) : text.slice(0, 28); }),
      layout, missing: missing(layout), city: this.cityFor(layout),
    });
  }

  cityFor({ mapping }: Layout): RegionCode | null {
    const rows = this.main.flatMap((x) => x.sheet.sample);
    const votes = new Map<RegionCode, number>();
    for (const row of rows) {
      const get = (r: Role) => (mapping[r] === undefined ? undefined : row[mapping[r]]);
      const mast = this.masts.get(String(get("mast") ?? "").trim());
      const point = mapping.lat !== undefined ? [numberOf(get("lng")), numberOf(get("lat"))] as const : mast;
      const city = point ? cityOf(point[0], point[1]) : null;
      if (city) votes.set(city, (votes.get(city) ?? 0) + 1);
      else if (!point && mapping.place !== undefined) for (const r of REGIONS) if (REGION[r].nodes.some((n) => n.name === get("place") || n.id === get("place"))) votes.set(r, (votes.get(r) ?? 0) + 1);
    }
    return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  async read(region: RegionCode, layout: Layout, progress: (share: number) => void): Promise<Finished> {
    const collector = new Collector(region, layout, this.masts);
    const all = this.main.reduce((s, x) => s + x.source.bytes, 0);
    let done = 0;
    for (const { source } of this.main) {
      // Every file brings its own row of names.
      let first = layout.header;
      await source.each((row) => { if (first) first = false; else collector.add(row); }, (bytes) => progress((done + bytes) / all));
      done += source.bytes;
    }
    const finished = collector.finish();
    if (!finished.size) throw new IntakeError(`No row could be used for ${REGION[region].name}. Check which column holds what.`);
    return finished;
  }
}
