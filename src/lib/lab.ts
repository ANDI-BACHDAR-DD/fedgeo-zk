import "server-only";
import { cache } from "react";
import type { RegionCode } from "./city/types";
import { buildLab } from "./demo/dataset";
import type { Lab } from "./lab-types";
import { log } from "./log";
import { supabaseForUser } from "./supabase/server";

/** The same data the seeder stores, straight from the code. */
export const builtInLab = cache((code: RegionCode): Lab => ({ ...buildLab(code), builtIn: true }));

/** One region as the signed-in person may see it. If the database does not answer, the copy in the code stands in, and the page says so. */
export async function loadLab(code: RegionCode): Promise<Lab> {
  const { data, error } = await (await supabaseForUser()).rpc("fedgeo_lab", { p_code: code });
  const lab = data as Lab | null;
  if (!error && lab?.runs.length && lab.silos?.length) return lab;
  log("error", "lab.database_failed", { code: error?.code ?? "empty", message: error?.message });
  return builtInLab(code);
}
