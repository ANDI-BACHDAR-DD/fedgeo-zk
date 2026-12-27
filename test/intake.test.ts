import { gzipSync, strToU8, zipSync } from "fflate";
import readXlsx from "read-excel-file/node";
import { beforeAll, describe, expect, it } from "vitest";
import { flowsOf } from "@/lib/city/flows";
import { REGION } from "@/lib/city/regions";
import { REGIONS } from "@/lib/city/types";
import { datasetFrom, datasetOf } from "@/lib/fed/data";
import { againstVolume, type Finished } from "@/lib/intake/collect";
import { exampleOf } from "@/lib/intake/examples";
import type { ReadXlsx } from "@/lib/intake/files";
import { Session } from "@/lib/intake/session";
import { CsvReader, delimiterOf, numberOf } from "@/lib/intake/table";
import { clockOf, timeReader } from "@/lib/intake/time";

const read = readXlsx as unknown as ReadXlsx;
const file = (name: string, ...lines: string[]) => new File([lines.join("\n")], name);
const open = async (...files: File[]) => { const session = new Session(read); return { session, found: await session.open(files) }; };
const load = async (...files: File[]) => { const { session, found } = await open(...files); return { found, done: await session.read(found.city!, found.layout, () => {}) }; };
const wall = (local: number) => new Date(local * 1000).toISOString().slice(0, 16);
/** Tugu, Yogyakarta. */
const HERE = "-7.7829,110.3671";

describe("reading a table", () => {
  const rows = (text: string, size: number, d = ",") => { const out: string[][] = []; const r = new CsvReader(d, (x) => out.push(x)); for (let i = 0; i < text.length; i += size) r.push(text.slice(i, i + size)); r.push("", true); return out; };
  it("gives the same rows however the text is cut into pieces", () => {
    const text = 'a,b,c\r\n1,"x, ""y""\nz",3\r\n\r\n4,,6';
    const right = [["a", "b", "c"], ["1", 'x, "y"\nz', "3"], ["4", "", "6"]];
    for (const size of [1, 2, 3, 7, 100]) expect(rows(text, size)).toEqual(right);
  });
  it("does not slow down with the size of a piece, with a quote at the very end", () => {
    let n = 0;
    const text = `${"abcdefgh-1234,-7.78,110.37,1634951335\n".repeat(400_000)}"last",1,2,3\n`;
    const from = performance.now();
    new CsvReader(",", () => { n++; }).push(text, true);
    expect(n).toBe(400_001);
    expect(performance.now() - from).toBeLessThan(5000);
  });
  it("finds the delimiter, also beside decimal commas", () => {
    expect(delimiterOf("a;b;c\n1,5;2,5;3\n")).toBe(";");
    expect(delimiterOf("a\tb\n1\t2")).toBe("\t");
    expect(delimiterOf('a,b\n"x;y;z",2')).toBe(",");
  });
  it("reads numbers as people write them", () => {
    expect(["1.5", "1,5", "-7,6937", "1,234.5", "12,345,678", " 7 ", "1e3"].map(numberOf)).toEqual([1.5, 1.5, -7.6937, 1234.5, 12345678, 7, 1000]);
    expect(["", "x", "1.2.3", "12:30"].map(numberOf).every(Number.isNaN)).toBe(true);
  });
});

describe("reading a moment", () => {
  const jog = timeReader("JOG", "DMY");
  it("turns world time into the clock of the city, with summer time in Zurich", () => {
    for (const n of [1634951335, 1634951335000, 1634951335000000, "1634951335"]) expect(wall(jog(n))).toBe("2021-10-23T08:08");
    const zrh = clockOf("ZRH");
    const at = (iso: string) => wall(zrh(Date.parse(iso) / 1000));
    expect([at("2026-03-29T00:59:00Z"), at("2026-03-29T01:00:00Z"), at("2026-10-25T00:59:00Z"), at("2026-10-25T01:00:00Z")]).toEqual(["2026-03-29T01:59", "2026-03-29T03:00", "2026-10-25T02:59", "2026-10-25T02:00"]);
  });
  it("takes text without a zone as local time, and minds one that is there", () => {
    expect(["2021-10-23 08:08:55", "2021-10-23T08:08", "23/10/2021 08:08", "23.10.2021 8.08", "20211023080855", "2021/10/23 8:08 AM", "2021-10-23T01:08:55Z", "2021-10-23T03:08:55+02:00"].map((t) => wall(jog(t)))).toEqual(Array(8).fill("2021-10-23T08:08"));
    expect(wall(timeReader("JOG", "MDY")("10/23/2021 1:05 PM"))).toBe("2021-10-23T13:05");
    expect(wall(jog("23/10/2021", "17:45"))).toBe("2021-10-23T17:45");
  });
  it("refuses what is no moment", () => { for (const t of ["", "yesterday", "32/13/2021 10:00", 5, null]) expect(jog(t)).toBeNaN(); });
});

describe("recognising a file", () => {
  it("knows MPD by its names, and without any, and with latitude and longitude the wrong way round", async () => {
    const rows = Array.from({ length: 12 }, (_, i) => [`dev-${i % 7}`, "-7.7829", "110.3671", String(1634951335 + i * 60)]);
    const ways = {
      named: ["maid,latitude,longitude,timestamp", ...rows.map((r) => r.join(","))], bare: rows.map((r) => r.join(",")), swapped: ["id;lon;lat;ts", ...rows.map((r) => r.join(";"))],
      comma: ["imei;lintang;bujur;waktu", ...rows.map((r) => r.join(";").replaceAll(".", ","))],
    };
    for (const [way, lines] of Object.entries(ways)) {
      const { found, done } = await load(file("x.csv", ...lines));
      expect([way, found.layout.kind, found.missing, found.city]).toEqual([way, "MPD", [], "JOG"]);
      expect([way, done.facts().kept, done.facts().devices]).toEqual([way, 12, 7]);
    }
  });
  it("joins calls with the list of masts, and says which masts are missing", async () => {
    const { found, done } = await load(file("calls.txt", "caller,callee,call_start,duration,cell_id", "a,b,2026-03-02 08:00:00,30,M1", "c,d,2026-03-02 08:05:00,30,M2", "e,f,2026-03-02 09:05:00,30,M9"), file("masts.csv", "cell_id,lat,lon", `M1,${HERE}`, "M2,-7.79,110.37"));
    expect([found.layout.kind, found.masts, found.files]).toEqual(["CDR", 2, ["calls.txt"]]);
    expect(done.facts()).toMatchObject({ rows: 3, kept: 2, left: { mast: 1 }, devices: 2 });
  });
  it("tells counts from points, and one operator's place from another's", async () => {
    const { found, done } = await load(file("c.csv", "date,time,place,mode,passengers", "02/03/2026,08:00,Zürich HB,Rail,120", "02/03/2026,08:00,Zurich HB,bike,7", "02/03/2026,08:00,Nowhere,bike,7", "02/03/2026,08:00,Zürich HB,,3", "02/03/2026,08:15,SBB_RAIL:hb,,4"));
    expect([found.layout.kind, found.city, found.missing]).toEqual(["COUNTS", "ZRH", []]);
    const f = done.facts();
    expect(f).toMatchObject({ kept: 3, devices: null, left: { place: 2 } });
    expect(wall(f.first)).toBe("2026-03-02T08:00");
    expect(done.density(8, 5).total).toEqual([131]);
  });
  it("says what it cannot find, and what is no table", async () => {
    expect((await open(file("x.csv", "device,latitude,longitude", ...Array.from({ length: 9 }, (_, i) => `d${i},${HERE}`)))).found.missing).toEqual(["time"]);
    for (const [bytes, name, text] of [[new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 1, 1, 1]), "old.xls", /old Excel/], [new Uint8Array([1, 0, 2, 0, 3, 0, 4, 0, 5]), "x.bin", /no text/], [new TextEncoder().encode("hello"), "x.txt", /several columns/]] as const) await expect(open(new File([bytes], name))).rejects.toThrow(text);
  });
  it("never shows a whole device id", async () => {
    const id = "0a1b2c3d-1111-4222-8333-444455556666";
    const { found } = await open(file("x.csv", "maid,latitude,longitude,timestamp,other_id", ...Array.from({ length: 5 }, () => `${id},${HERE},1634951335,6281234567890`)));
    expect(JSON.stringify(found)).not.toContain(id);
    expect(JSON.stringify(found)).not.toContain("6281234567890");
  });
});

describe("files", () => {
  const lines = ["maid,latitude,longitude,timestamp", `a,${HERE},1634951335`, `b,${HERE},1634951395`].join("\n");
  it("come out the same plain, gzipped, and as many in an archive with what macOS adds", async () => {
    const kept = async (...f: File[]) => (await load(...f)).done.facts().kept;
    expect(await kept(new File([lines], "a.mpd"))).toBe(2);
    expect(await kept(new File([gzipSync(strToU8(lines)) as Uint8Array<ArrayBuffer>], "a.csv.gz"))).toBe(2);
    const zip = zipSync({ "Test/one.csv": strToU8(lines), "Test/two.csv": strToU8(lines.replaceAll("a,", "c,")), "__MACOSX/Test/._one.csv": strToU8("junk"), "Test/.DS_Store": strToU8("junk") });
    const { found, done } = await load(new File([zip as Uint8Array<ArrayBuffer>], "Test.zip"));
    expect(found.files).toEqual(["one.csv", "two.csv"]);
    expect(done.facts()).toMatchObject({ rows: 4, kept: 3, left: { repeated: 1 } });
  });
  it("can be a workbook", async () => {
    const cell = (v: string | number, ref: string) => (typeof v === "number" ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`);
    const table = [["maid", "latitude", "longitude", "timestamp"], ["a", -7.7829, 110.3671, 1634951335], ["b", -7.79, 110.37, 1634951395]];
    const sheet = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${table.map((r, i) => `<row r="${i + 1}">${r.map((v, k) => cell(v, `${"ABCD"[k]}${i + 1}`)).join("")}</row>`).join("")}</sheetData></worksheet>`;
    const zip = zipSync({
      "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>'),
      "_rels/.rels": strToU8('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
      "xl/workbook.xml": strToU8('<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Points" sheetId="1" r:id="rId1"/></sheets></workbook>'),
      "xl/_rels/workbook.xml.rels": strToU8('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
      "xl/worksheets/sheet1.xml": strToU8(sheet),
    });
    const { done } = await load(new File([zip as Uint8Array<ArrayBuffer>], "points.xlsx"));
    expect(done.facts()).toMatchObject({ kept: 2, devices: 2 });
    expect(wall(done.facts().first)).toBe("2021-10-23T08:08");
  });
});

describe("the hexagons", () => {
  it("count each device once, and tell none with fewer than the least", async () => {
    // Three devices at Tugu, one of them five times, and one alone elsewhere.
    const { done } = await load(file("x.csv", "maid,latitude,longitude,timestamp", ...[0, 1, 2, 3, 4].map((i) => `a,${HERE},${1634951335 + i * 60}`), `b,${HERE},1634951335`, `c,${HERE},1634954935`, "d,-7.60,110.45,1634951335"));
    const all = done.density(8, 1);
    expect([all.total, all.hidden]).toEqual([[3, 1], 0]);
    const some = done.density(8, 2);
    expect([some.total, some.hidden, some.near]).toEqual([[3], 1, ["Tugu Pal Putih"]]);
    expect(some.byHour.map((h) => h.value)).toEqual([[2], []]);
    expect(some.perHour).toEqual([{ devices: 3, records: 7 }, { devices: 1, records: 1 }]);
  });
});

describe.each(REGIONS)("the examples for %s", (region) => {
  it("are read as what they are, for the right city", async () => {
    for (const kind of ["MPD", "CDR"] as const) {
      const { found, done } = await load(...exampleOf(region, kind));
      expect([found.layout.kind, found.city, found.missing]).toEqual([kind, region, []]);
      const f = done.facts();
      expect(f.kept + f.left.repeated).toBe(f.rows);
      expect(f.training).toMatchObject({ ok: false, why: "DAYS" });
    }
  });
  describe("with counts", () => {
    let done: Finished;
    beforeAll(async () => { done = (await load(...exampleOf(region, "COUNTS"))).done; }, 60_000);
    it("make the very dataset that the lab trains on", () => {
      const f = done.facts();
      expect(f.training).toMatchObject({ ok: true, days: 28, places: 27 });
      const counts = done.counts(f.first, f.last);
      expect(counts.firstWeekday).toBe(0);
      expect(counts.counts).toEqual(flowsOf(region).counts);
      expect(datasetFrom(region, counts).deviation).toEqual(datasetOf(region).deviation);
    });
  });
});

describe("points that many devices share", () => {
  // Twelve devices at the very same spot, one of them also elsewhere, and three on their own.
  const crowd = ["maid,latitude,longitude,timestamp", ...Array.from({ length: 12 }, (_, i) => `d${i},-7.75000,110.40000,${1634951335 + i}`), `d0,${HERE},1634951999`, ...[0, 1, 2].map((i) => `e${i},-7.7829${i},110.36${i}1,1634951335`)];
  it("are found, named and left out, unless they are wanted", async () => {
    const { done } = await load(file("x.csv", ...crowd));
    expect(done.facts().shared).toEqual({ least: 10, points: 1, records: 12, of: 16, only: 11, most: 12 });
    expect([done.facts().kept, done.facts().devices, done.facts(true).kept, done.facts(true).devices]).toEqual([4, 4, 16, 15]);
    const sum = (keep: boolean) => done.density(8, 1, keep).total.reduce((a, b) => a + b, 0);
    expect([sum(false), sum(true)]).toEqual([4, 16]);
  });
  it("are no matter for masts, which are shared by their nature", async () => {
    const { done } = await load(file("x.csv", "caller,latitude,longitude,timestamp,duration", ...crowd.slice(1).map((r) => `${r},5`)));
    expect([done.kind, done.facts().shared]).toEqual(["CDR", null]);
  });
});

describe("a volume that changes", () => {
  it("is taken out, without a look into the future", () => {
    const [n, days] = [3, 4];
    // The same pattern every day, with ten times as many phones from the third day on.
    const counts = Float64Array.from({ length: days * 96 * n }, (_, k) => (1 + (k % n)) * (Math.floor(k / n / 96) >= 2 ? 100 : 10));
    const out = againstVolume(counts, n);
    const at = (t: number, i: number) => out[t * n + i]!;
    expect(at(95, 1)).toBeCloseTo(at(3 * 96 + 95, 1), 6);
    expect(at(50, 2) / at(50, 0)).toBeCloseTo(3, 6);
    const later = counts.map((c, k) => (k >= 200 * n ? c * 7 : c));
    // Only the common scale of all numbers may differ, never the pattern before the change.
    const other = againstVolume(later, n);
    expect(other[199 * n]! / other[120 * n]!).toBeCloseTo(out[199 * n]! / out[120 * n]!, 9);
  });
});

describe("a dataset with gaps", () => {
  it("leaves out places without records instead of calling them well forecast", () => {
    const { counts } = flowsOf("ZRH");
    const n = REGION.ZRH.nodes.length;
    const gone = counts.map((c, k) => (k % n === 4 ? 0 : c));
    const data = datasetFrom("ZRH", { counts: gone, days: 28, firstWeekday: 0 });
    expect(data.clients.flatMap((c) => c.nodes)).toEqual(Array.from({ length: n }, (_, i) => i).filter((i) => i !== 4));
    expect(data.deviation.every(Number.isFinite)).toBe(true);
  });
});
