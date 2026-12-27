"use client";

import { BookmarkCheck, BookmarkPlus, LoaderCircle, Play, ShieldCheck, Skull, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Segments } from "@/components/ui/segments";
import { Slider } from "@/components/ui/slider";
import { SIMPLE_RMSE } from "@/lib/benchmark/simple";
import { LIVE_METHODS, type LiveMethod } from "@/lib/fed/aggregate";
import type { Lab } from "@/lib/lab-types";
import { METHOD_NAMES } from "@/lib/names";
import { cn } from "@/lib/utils";
import { ConvergenceChart } from "./convergence-chart";
import { verdictOf, type Choice, type Result } from "./result";
import type { Live } from "./use-training";

const EXPLAINED: Record<LiveMethod, string> = {
  FED_AVG: "The server takes the plain mean of what the nine districts send.",
  FED_PROX: "Like FedAvg, but a district is held back when it drifts far from the shared model.",
  MULTI_KRUM: "The server keeps the six updates that agree best and leaves three out.",
  MEDIAN: "The server takes the middle value of every single weight. It bends under three hostile districts of nine, only more slowly.",
};

type Props = { lab: Lab; choice: Choice; result: Result; live: Live | null; onChange: (change: Partial<Choice>) => void; onRun: () => void; onStop: () => void; onSave: () => void; saving: boolean; problem: string | null };

export function LabPanel({ lab, choice, result, live, onChange, onRun, onStop, onSave, saving, problem }: Props) {
  const { reference: ref } = lab;
  const { running } = result;
  const simple = SIMPLE_RMSE[lab.code];
  const steered = live?.rounds.some((r) => r.method !== live.settings.method || r.attacked !== live.settings.attacked);
  const twin = live?.status === "done" && !steered && live.settings.rounds === ref.rounds && live.settings.epsilon === ref.epsilon ? lab.runs.find((r) => r.method === live.settings.method && r.attacked === live.settings.attacked) : undefined;
  return (
    <div className="space-y-5">
      <div>
        <Segments label="How the server combines the updates" value={choice.method} options={LIVE_METHODS.map((value) => ({ value, name: METHOD_NAMES[value] }))} onChange={(method) => onChange({ method })} className="[&_button]:px-2" />
        <p className="mt-2.5 text-sm text-muted">{EXPLAINED[choice.method]}</p>
      </div>
      <button type="button" role="switch" aria-checked={choice.attacked} onClick={() => onChange({ attacked: !choice.attacked })} className={cn("flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors", choice.attacked ? "border-alert/60 bg-alert/12" : "border-edge hover:bg-white/5")}>
        <Skull className={cn("size-5 shrink-0", choice.attacked ? "text-alert" : "text-muted")} aria-hidden />
        <span className="flex-1"><span className="block font-medium">Poison the road operator</span><span className="block text-sm text-muted">It sends the opposite of what it learned, four times as strong</span></span>
        <span className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors", choice.attacked ? "bg-alert" : "bg-white/16")} aria-hidden><span className={cn("absolute top-1 size-4 rounded-full bg-ink transition-all", choice.attacked ? "left-5" : "left-1")} /></span>
      </button>
      <fieldset disabled={running} className={cn("grid grid-cols-2 gap-5 transition-opacity", running && "opacity-50")}>
        <legend className="sr-only">Settings that are fixed once a training starts</legend>
        <Slider label="Rounds" value={choice.rounds} min={5} max={30} step={5} format={String} onChange={(rounds) => onChange({ rounds })} />
        <Slider label="Privacy budget" value={choice.epsilon} min={0.5} max={8} step={0.5} format={(e) => `ε ${e}`} onChange={(epsilon) => onChange({ epsilon })} />
      </fieldset>
      {running
        ? <Button variant="outline" className="w-full" onClick={onStop}><Square aria-hidden />Stop training</Button>
        : <Button className="w-full" onClick={onRun}><Play aria-hidden />{live ? "Run again" : "Run federated training"}</Button>}
      <div>
        <h2 className="text-base">Forecast error in the test week</h2>
        <p className="mt-1.5 mb-3 text-sm" aria-live="polite">{live?.status === "failed" ? "The training broke off. Run it again." : verdictOf(result, choice)}{!running && result.rmse !== null && result.rmse <= 1.25 && (result.rmse > simple ? ` A plain moving average, without any training, does better: ${simple.toFixed(3)}.` : ` A plain moving average reaches ${simple.toFixed(3)}.`)}</p>
        <ConvergenceChart curve={result.curve} rounds={choice.rounds} name={METHOD_NAMES[choice.method]} simple={simple} marks={result.marks} />
        <p className="mt-3 text-sm text-muted">
          {result.source === "stored" ? `Stored benchmark, the mean of ${ref.seeds} trainings.` : live ? `${running ? "Training" : live.saved && live.ms === null ? "One of your saved trainings, made" : "Trained"} in ${live.saved && live.ms === null ? "a" : "this"} browser, seed ${live.settings.seed}${live.ms ? `, in ${(live.ms / 1000).toFixed(0)} seconds` : ""}.` : null}
          {twin && ` Five stored trainings with these settings ended at ${twin.rmse > 2 ? twin.rmse.toFixed(0) : twin.rmse.toFixed(3)} on average.`}
        </p>
        {live?.status === "done" && <Button variant="outline" size="sm" className="mt-3 w-full" disabled={saving || live.saved !== undefined || !Number.isFinite(result.rmse)} onClick={onSave}>{saving ? <LoaderCircle className="animate-spin" aria-hidden /> : live.saved ? <BookmarkCheck aria-hidden /> : <BookmarkPlus aria-hidden />}{live.saved ? "Saved with your trainings" : "Save this training"}</Button>}
        {problem && <p role="alert" className="mt-2 text-sm text-alert-text">{problem}</p>}
      </div>
      <div>
        <h2 className="text-base">Operators</h2>
        <ul className="mt-2 divide-y">
          {lab.silos.map((s, i) => {
            const poisoned = choice.attacked && i === 2;
            const caught = result.quarantined === i;
            const left = result.leftOut?.slice(i * 3, i * 3 + 3);
            return (
              <li key={s.code} className="flex items-center gap-3 py-2.5">
                <span className="size-3 shrink-0 rounded-full" style={{ background: poisoned ? "var(--color-alert)" : s.color }} aria-hidden />
                <span className="min-w-0 flex-1"><span className="block">{s.name}</span>{left && <span className="block text-sm text-muted">Left out in {Math.round((100 * left.reduce((a, b) => a + b, 0)) / 3)}% of updates</span>}</span>
                {caught
                  ? <span className="flex items-center gap-1.5 rounded-full bg-alert/16 px-2.5 py-1 text-sm text-alert-text"><ShieldCheck className="size-4" aria-hidden />Quarantined</span>
                  : poisoned && <span className="rounded-full bg-alert/16 px-2.5 py-1 text-sm text-alert-text">Poisoned</span>}
              </li>
            );
          })}
        </ul>
        {choice.method === "MULTI_KRUM" && !choice.attacked && <p className="mt-1 text-sm text-muted">Multi-Krum always leaves out three of nine, also when nobody is hostile. That is the price of the defence.</p>}
      </div>
      <details className="text-sm text-muted">
        <summary className="text-ink">How to read these numbers</summary>
        <div className="mt-2 space-y-2">
          <p>The error is a root mean square over 15, 30 and 60 minutes ahead, in standard deviations of each place, so that trains and bikes count alike. Always forecasting the usual week gives {ref.usualRmse.toFixed(2)}.</p>
          <p>The moving average takes each place’s own last quarter-hours and pulls their mean towards the usual level. It knows no neighbours and carries no privacy noise. A forecast that does not beat it is not worth its effort.</p>
          <p>Federated trainings add noise so that all rounds together stay within the privacy budget ε, at δ = 10⁻⁵. It protects one quarter of an hour in the records of one district, not everything a single person did. The other two lines carry no noise.</p>
          <p>One training is one draw of the dice. The stored benchmarks are means of {ref.seeds}.</p>
          <p>The flows are synthetic. No operator’s data is in here.</p>
        </div>
      </details>
    </div>
  );
}
