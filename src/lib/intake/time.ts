import type { RegionCode } from "../city/types";
import { numberOf, type Cell } from "./table";

export const ZONE: Record<RegionCode, string> = { ZRH: "Europe/Zurich", JOG: "Asia/Jakarta" };

/** Seconds to add to world time to get the clock on the wall, looked up once for every hour because of summer time. */
export function clockOf(region: RegionCode): (utc: number) => number {
  const format = new Intl.DateTimeFormat("en-US", { timeZone: ZONE[region], hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
  const known = new Map<number, number>();
  return (utc) => {
    const hour = Math.floor(utc / 3600);
    let offset = known.get(hour);
    if (offset === undefined) {
      const p = Object.fromEntries(format.formatToParts(hour * 3_600_000).map((x) => [x.type, Number(x.value)]));
      offset = Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute) / 1000 - hour * 3600;
      known.set(hour, offset);
    }
    return utc + offset;
  };
}

/** Whether the day or the month stands first in dates such as 03/04/2026. */
export type DateOrder = "DMY" | "MDY";
export function orderOf(samples: readonly Cell[]): DateOrder {
  for (const s of samples) {
    const m = typeof s === "string" ? /^\s*(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(s) : null;
    if (m && Number(m[1]) > 12) return "DMY";
    if (m && Number(m[2]) > 12) return "MDY";
  }
  return "DMY";
}

const CLOCK = String.raw`(?:[T\s]+(\d{1,2})[:.](\d{2})(?:[:.](\d{2})(?:[.,]\d+)?)?\s*([AaPp]\.?[Mm]\.?)?)?\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})?\s*$`;
const YMD = new RegExp(String.raw`^\s*(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})` + CLOCK);
const DMY = new RegExp(String.raw`^\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})` + CLOCK);

/**
 * Reads a moment as seconds on the clock of the city, counted as if that clock were world time. Numbers are seconds, milliseconds or
 * microseconds since 1970 and get the city's time zone. Text without a zone is taken as local time already. NaN when it is no moment.
 */
export function timeReader(region: RegionCode, order: DateOrder): (cell: Cell | undefined, clock?: Cell) => number {
  const local = clockOf(region);
  const build = (y: number, mo: number, d: number, h: number, mi: number, s: number, half: string | undefined, zone: string | undefined) => {
    if (half) h = (h % 12) + (/^p/i.test(half) ? 12 : 0);
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 24 || mi > 59 || s > 60) return NaN;
    const at = Date.UTC(y, mo - 1, d, h, mi, s) / 1000;
    if (!zone) return at;
    const z = /([+-])(\d{2}):?(\d{2})/.exec(zone);
    return local(at - (z ? (z[1] === "-" ? -1 : 1) * (Number(z[2]) * 3600 + Number(z[3]) * 60) : 0));
  };
  const read = (cell: Cell | undefined): number => {
    // A spreadsheet has dates without a zone. They come as if they were world time.
    if (cell instanceof Date) return Math.floor(cell.getTime() / 1000);
    if (typeof cell === "string") {
      const packed = /^\s*(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*$/.exec(cell);
      if (packed && Number(packed[1]) > 1990 && Number(packed[1]) < 2100) return build(+packed[1]!, +packed[2]!, +packed[3]!, +packed[4]!, +packed[5]!, +(packed[6] ?? 0), undefined, undefined);
      const a = YMD.exec(cell);
      if (a) return build(+a[1]!, +a[2]!, +a[3]!, +(a[4] ?? 0), +(a[5] ?? 0), +(a[6] ?? 0), a[7], a[8]);
      const b = DMY.exec(cell);
      if (b) {
        const [first, second] = [+b[1]!, +b[2]!];
        return build(b[3]!.length === 2 ? 2000 + +b[3]! : +b[3]!, order === "DMY" ? second : first, order === "DMY" ? first : second, +(b[4] ?? 0), +(b[5] ?? 0), +(b[6] ?? 0), b[7], b[8]);
      }
    }
    const n = numberOf(cell);
    if (n > 1e14 && n < 1e17) return local(Math.floor(n / 1e6));
    if (n > 1e11) return local(Math.floor(n / 1e3));
    if (n > 1e8) return local(Math.floor(n));
    return NaN;
  };
  // Some files keep the date and the time of day in two columns.
  return (cell, clock) => {
    const day = read(cell);
    if (clock === undefined || clock === null || Number.isNaN(day)) return day;
    if (clock instanceof Date) return Math.floor(day / 86_400) * 86_400 + (Math.floor(clock.getTime() / 1000) % 86_400);
    const m = /^\s*(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([AaPp]\.?[Mm]\.?)?/.exec(String(clock));
    if (!m) return NaN;
    const h = m[4] ? (+m[1]! % 12) + (/^p/i.test(m[4]) ? 12 : 0) : +m[1]!;
    return Math.floor(day / 86_400) * 86_400 + h * 3600 + +m[2]! * 60 + +(m[3] ?? 0);
  };
}
