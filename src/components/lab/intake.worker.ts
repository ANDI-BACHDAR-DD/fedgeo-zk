import { cellToLatLng } from "h3-js";
import readXlsx from "read-excel-file/web-worker";
import type { RegionCode } from "@/lib/city/types";
import type { Counts } from "@/lib/fed/data";
import type { Density, Facts, Finished } from "@/lib/intake/collect";
import type { Kind, Layout } from "@/lib/intake/columns";
import { exampleOf } from "@/lib/intake/examples";
import { IntakeError, type ReadXlsx } from "@/lib/intake/files";
import { Session, type Found } from "@/lib/intake/session";

export type View = { resolution: 7 | 8; least: number; /** Whether records at shared points take part. */ keep: boolean };
export type ToIntake =
  | { kind: "open"; files: File[] } | { kind: "example"; region: RegionCode; what: Kind }
  | { kind: "read"; region: RegionCode; layout: Layout; view: View } | { kind: "view"; view: View } | { kind: "counts" } | { kind: "export"; view: View };
export type FromIntake =
  | { kind: "found"; found: Found; /** The files of an example, so that they can be downloaded. */ files?: File[] } | { kind: "progress"; share: number } | { kind: "ready"; facts: Facts; density: Density }
  | { kind: "density"; density: Density; facts: Facts } | { kind: "counts"; counts: Counts } | { kind: "csv"; text: string } | { kind: "problem"; message: string };

const say = (message: FromIntake) => postMessage(message);
let session: Session | null = null;
let done: Finished | null = null;
let facts: Facts | null = null;
let keep = false;

/** Sums for each hexagon and hour, as they are on the screen. The threshold holds for the file too. */
function csvOf({ cells, byHour, from }: Density, unit: string): string {
  const lines = [`hexagon,latitude,longitude,hour,${unit}`];
  const at = cells.map((c) => cellToLatLng(c).map((x) => x.toFixed(5)).join(","));
  byHour.forEach(({ cell, value }, h) => { const hour = new Date((from + h * 3600) * 1000).toISOString().slice(0, 16).replace("T", " "); cell.forEach((c, i) => lines.push(`${cells[c]},${at[c]},${hour},${value[i]}`)); });
  return lines.join("\n");
}

async function handle(data: ToIntake) {
  switch (data.kind) {
    case "open": case "example": {
      done = null;
      const files = data.kind === "open" ? data.files : exampleOf(data.region, data.what);
      session = new Session(readXlsx as unknown as ReadXlsx);
      return say({ kind: "found", found: await session.open(files), ...(data.kind === "example" && { files }) });
    }
    case "read": {
      let told = 0;
      done = await session!.read(data.region, data.layout, (share) => { if (share - told > 0.02) { told = share; say({ kind: "progress", share }); } });
      keep = data.view.keep;
      facts = done.facts(keep);
      return say({ kind: "ready", facts, density: done.density(data.view.resolution, data.view.least, keep) });
    }
    case "view": {
      if (!done || !facts) return;
      if (data.view.keep !== keep) { keep = data.view.keep; facts = done.facts(keep); }
      return say({ kind: "density", facts, density: done.density(data.view.resolution, data.view.least, keep) });
    }
    case "counts": return done && facts && say({ kind: "counts", counts: done.counts(facts.first, facts.last, keep) });
    case "export": return done && say({ kind: "csv", text: csvOf(done.density(data.view.resolution, data.view.least, data.view.keep), done.kind === "COUNTS" ? "count" : "devices") });
  }
}

// One after the other: a new question must not overtake the reading of a file.
let line = Promise.resolve();
addEventListener("message", ({ data }: MessageEvent<ToIntake>) => {
  line = line.then(() => handle(data)).then(() => {}, (error: unknown) => say({ kind: "problem", message: error instanceof IntakeError ? error.message : "The files could not be read. They may be damaged, or too large for the memory of this browser." }));
});
