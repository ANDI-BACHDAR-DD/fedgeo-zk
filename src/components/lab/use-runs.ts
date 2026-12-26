"use client";

import { useState } from "react";
import { deleteRun, saveRun, type Kept } from "@/app/dashboard/actions";
import type { LiveMethod } from "@/lib/fed/aggregate";
import { draftOf, roundsOf, type SavedRun } from "@/lib/runs";
import type { Live } from "./use-training";

const WHY = {
  SIGNED_OUT: "You are signed out. Log in again to keep this training.", MALFORMED: "This training has numbers that cannot be stored.",
  FULL: "You have kept 40 trainings, and that is the limit. Delete one first.", FAILED: "The training could not be saved. Try again.",
} as const;

export const liveOf = (run: SavedRun, region: Live["settings"]["region"]): Live => ({
  settings: { region, method: run.history[0]!.method as LiveMethod, attacked: run.history[0]!.attacked, rounds: run.rounds, epsilon: run.epsilon, seed: run.seed }, status: "done", rounds: roundsOf(run), ms: null, saved: run.id,
});

/** The trainings a person has kept. */
export function useRuns(first: SavedRun[] | null) {
  const [runs, setRuns] = useState(first);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** Gives back the id under which it was kept. */
  const save = async (live: Live): Promise<string | null> => {
    setBusy("save"); setProblem(null);
    const kept = await saveRun(draftOf(live.settings, live.rounds)).catch((): Kept => ({ ok: false, why: "FAILED" }));
    setBusy(null);
    if (!kept.ok) { setProblem(WHY[kept.why]); return null; }
    setRuns((all) => [kept.run, ...(all ?? [])]);
    return kept.run.id;
  };
  const remove = async (id: string) => {
    setBusy(id); setProblem(null);
    const gone = await deleteRun(id).catch(() => false);
    setBusy(null);
    if (gone) setRuns((all) => all?.filter((r) => r.id !== id) ?? null); else setProblem("The training could not be deleted. Try again.");
    return gone;
  };
  return { runs, busy, problem, save, remove };
}
export type Runs = ReturnType<typeof useRuns>;
