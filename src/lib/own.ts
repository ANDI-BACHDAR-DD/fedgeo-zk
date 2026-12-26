import "server-only";
import type { RegionCode } from "./city/types";
import { log } from "./log";
import { supabaseForUser } from "./supabase/server";
import type { SavedRun } from "./runs";
import type { Entry } from "./zk/types";

/** What this person has had audited, newest first. Null when the database does not answer. */
export async function loadAudit(code: RegionCode): Promise<Entry[] | null> {
  const { data, error } = await (await supabaseForUser()).rpc("fedgeo_proofs", { p_code: code });
  if (!error) return data as Entry[];
  log("error", "audit.load_failed", { code: error.code, message: error.message });
  return null;
}

/** The trainings this person has kept, newest first. Null when the database does not answer. */
export async function loadRuns(code: RegionCode): Promise<SavedRun[] | null> {
  const { data, error } = await (await supabaseForUser()).rpc("fedgeo_runs", { p_code: code });
  if (!error) return data as SavedRun[];
  log("error", "runs.load_failed", { code: error.code, message: error.message });
  return null;
}
