import { BINS, flowsOf } from "../city/flows";
import { REGION } from "../city/regions";
import type { RegionCode } from "../city/types";
import { shift } from "../geo";
import { normals, random } from "../random";
import type { Kind } from "./columns";

const START = Date.UTC(2026, 2, 2) / 1000; // A Monday.
const pad = (n: number) => String(n).padStart(2, "0");
const written = (local: number) => { const d = new Date(local * 1000); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; };

/**
 * Invented files of each kind, to try the import without data of one's own and to see how a file has to look. The counts are the four weeks
 * that the lab is built on, so a training on them has to come out like one in the lab.
 */
export function exampleOf(region: RegionCode, kind: Kind): File[] {
  const { nodes, silos } = REGION[region];
  const name = (what: string) => `example-${region.toLowerCase()}-${what}.csv`;
  if (kind === "COUNTS") {
    const { counts, steps } = flowsOf(region);
    const lines = ["time,place,operator,count"];
    for (let t = 0; t < steps; t++) { const at = written(START + t * 900).slice(0, 16); for (const n of nodes) lines.push(`${at},"${n.name}",${silos[n.silo]!.code},${counts[t * nodes.length + n.index]!}`); }
    return [new File([lines.join("\n")], name("counts"), { type: "text/csv" })];
  }
  const uniform = random(region === "ZRH" ? 41 : 42);
  const normal = normals(uniform);
  const id = () => Array.from({ length: 32 }, () => Math.floor(uniform() * 16).toString(16)).join("").replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
  const zone = region === "JOG" ? 7 * 3600 : 3600;
  const rows: string[] = [];
  const spots = [...new Map(nodes.map((n) => [n.place, n])).values()];
  // People with a home, a second place and a habit of being at the one by night and at the other by day.
  for (let p = 0; p < 1500; p++) {
    const who = id();
    const [home, work] = [spots[Math.floor(uniform() * spots.length)]!, spots[Math.floor(uniform() ** 1.6 * spots.length)]!];
    const often = 2 + Math.floor(uniform() * 14);
    for (let k = 0; k < often; k++) {
      const hour = 5 + 18 * uniform();
      const spot = hour > 8 && hour < 17.5 ? work : home;
      const at = START + BINS * 900 + Math.floor(hour * 3600);
      const [lng, lat] = shift(spot.at, 420 * normal(), 420 * normal());
      if (kind === "MPD") rows.push(`${who},${lat.toFixed(6)},${lng.toFixed(6)},${at - zone}`);
      else rows.push(`${who},${written(at)},${Math.floor(20 + 300 * uniform())},${region}-${pad(spots.indexOf(spot) + 1)}`);
    }
  }
  rows.sort(() => uniform() - 0.5);
  if (kind === "MPD") return [new File([["maid,latitude,longitude,timestamp", ...rows].join("\n")], name("mpd"), { type: "text/csv" })];
  const masts = spots.map((s, i) => { const [lng, lat] = shift(s.at, 90 * normal(), 90 * normal()); return `${region}-${pad(i + 1)},${lat.toFixed(6)},${lng.toFixed(6)}`; });
  return [new File([["caller_id,start_time,duration_s,cell_id", ...rows].join("\n")], name("cdr"), { type: "text/csv" }), new File([["cell_id,latitude,longitude", ...masts].join("\n")], name("masts"), { type: "text/csv" })];
}
