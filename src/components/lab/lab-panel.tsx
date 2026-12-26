"use client";

import { ShieldCheck, Skull } from "lucide-react";
import { Segments } from "@/components/ui/segments";
import type { Method } from "@/lib/fed/aggregate";
import type { Lab, LabRun } from "@/lib/lab-types";
import { METHOD_NAMES } from "@/lib/names";
import { cn } from "@/lib/utils";
import { ConvergenceChart } from "./convergence-chart";

const EXPLAINED: Record<Method, string> = {
  FED_AVG: "The server takes the plain mean of what the nine districts send.",
  FED_PROX: "Like FedAvg, but a district is held back when it drifts far from the shared model.",
  MULTI_KRUM: "The server keeps the six updates that agree best and leaves three out.",
};

function verdict(run: LabRun): string {
  if (run.rmse > 2) return `One poisoned operator is enough: the shared model ends up useless.`;
  if (run.attacked) return `The poison is kept out. The error stays close to what each operator reaches alone.`;
  const change = 100 * (1 - run.rmse / run.localRmse);
  if (change > 0.5) return `Learning together lowers the error by ${change.toFixed(1)}%, without any record changing hands.`;
  if (change < -0.5) return `Learning together does not pay here: the error is ${(-change).toFixed(1)}% higher than each operator alone.`;
  return "Learning together and learning alone come out about even here.";
}

export function LabPanel({ lab, run, onChange }: { lab: Lab; run: LabRun; onChange: (method: Method, attacked: boolean) => void }) {
  const { reference: ref } = lab;
  const left = run.method === "MULTI_KRUM" ? (run.attacked ? ref.rejections.attacked : ref.rejections.clean) : null;
  return (
    <div className="space-y-5">
      <div>
        <Segments label="How the server combines the updates" value={run.method} options={(Object.keys(METHOD_NAMES) as Method[]).map((value) => ({ value, name: METHOD_NAMES[value] }))} onChange={(m) => onChange(m, run.attacked)} />
        <p className="mt-2.5 text-sm text-muted">{EXPLAINED[run.method]}</p>
      </div>
      <button type="button" role="switch" aria-checked={run.attacked} onClick={() => onChange(run.method, !run.attacked)} className={cn("flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors", run.attacked ? "border-alert/60 bg-alert/12" : "border-edge hover:bg-white/5")}>
        <Skull className={cn("size-5 shrink-0", run.attacked ? "text-alert" : "text-muted")} aria-hidden />
        <span className="flex-1"><span className="block font-medium">Poison the road operator</span><span className="block text-sm text-muted">It sends the opposite of what it learned, four times as strong</span></span>
        <span className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors", run.attacked ? "bg-alert" : "bg-white/16")} aria-hidden><span className={cn("absolute top-1 size-4 rounded-full bg-ink transition-all", run.attacked ? "left-5" : "left-1")} /></span>
      </button>
      <div>
        <h2 className="text-base">Forecast error in the test week</h2>
        <p className="mt-1.5 mb-3 text-sm">{verdict(run)}</p>
        <ConvergenceChart run={run} />
      </div>
      <div>
        <h2 className="text-base">Operators</h2>
        <ul className="mt-2 divide-y">
          {lab.silos.map((s, i) => {
            const poisoned = run.attacked && i === 2;
            return (
              <li key={s.code} className="flex items-center gap-3 py-2.5">
                <span className="size-3 shrink-0 rounded-full" style={{ background: poisoned ? "var(--color-alert)" : s.color }} aria-hidden />
                <span className="min-w-0 flex-1"><span className="block">{s.name}</span>{left && <span className="block text-sm text-muted">Left out in {Math.round((100 * (left[i * 3]! + left[i * 3 + 1]! + left[i * 3 + 2]!)) / 3)}% of updates</span>}</span>
                {poisoned && (run.quarantined === s.code
                  ? <span className="flex items-center gap-1.5 rounded-full bg-alert/16 px-2.5 py-1 text-sm text-alert-text"><ShieldCheck className="size-4" aria-hidden />Quarantined</span>
                  : <span className="rounded-full bg-alert/16 px-2.5 py-1 text-sm text-alert-text">Poisoned</span>)}
              </li>
            );
          })}
        </ul>
        {run.method === "MULTI_KRUM" && !run.attacked && <p className="mt-1 text-sm text-muted">Multi-Krum always leaves out three of nine, also when nobody is hostile. That is the price of the defence.</p>}
      </div>
      <details className="text-sm text-muted">
        <summary className="text-ink">How to read these numbers</summary>
        <div className="mt-2 space-y-2">
          <p>The error is a root mean square over 15, 30 and 60 minutes ahead, in standard deviations of each place, so that trains and bikes count alike. Always forecasting the usual week gives {ref.usualRmse.toFixed(2)}.</p>
          <p>Every line is the mean of {ref.seeds} trainings. The federated ones add noise for a privacy budget of ε = {ref.epsilon} at δ = 10⁻⁵. It protects one quarter of an hour in the records of one district, not everything a single person did.</p>
          <p>The flows are synthetic. No operator’s data is in here.</p>
        </div>
      </details>
    </div>
  );
}
