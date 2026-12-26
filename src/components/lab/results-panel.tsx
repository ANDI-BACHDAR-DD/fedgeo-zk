"use client";

import { Check, Copy, Download, Trash2 } from "lucide-react";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import type { Lab } from "@/lib/lab-types";
import { documentOf, tablesOf } from "@/lib/latex";
import type { SavedRun } from "@/lib/runs";
import { cn, formatNumber } from "@/lib/utils";
import type { Choice, Result } from "./result";
import type { Runs } from "./use-runs";

const size = (bytes: number) => (bytes >= 1e6 ? `${formatNumber(bytes / 1e6, bytes >= 1e7 ? 1 : 2)} MB` : `${formatNumber(bytes / 1000)} kB`);
const show = (x: number) => (x > 100 ? x.toFixed(0) : x > 2 ? x.toFixed(1) : x.toFixed(3));

export function ResultsPanel({ lab, choice, result, runs, shown, onOpen, onDelete }: { lab: Lab; choice: Choice; result: Result; runs: Runs; shown: string | null; onOpen: (run: SavedRun) => void; onDelete: (id: string) => void }) {
  return (
    <div className="space-y-6">
      <Traffic lab={lab} choice={choice} result={result} />
      <Privacy lab={lab} choice={choice} />
      <Kept lab={lab} runs={runs} shown={shown} onOpen={onOpen} onDelete={onDelete} />
      <Paper lab={lab} runs={runs.runs ?? []} />
    </div>
  );
}

function Traffic({ lab, choice, result }: { lab: Lab; choice: Choice; result: Result }) {
  const b = lab.reference.bandwidth;
  const sent = 2 * 4 * b.parameters * 9 * choice.rounds;
  const rows = [["Raw records of two days", b.rawBytes, "bg-white/45"], [`Weights, ${choice.rounds} rounds, both ways`, sent, "bg-global"], ["The same two days as plain counts", b.aggregateBytes, "bg-white/45"]] as const;
  return (
    <section aria-labelledby="traffic">
      <h2 id="traffic" className="text-base">What has to be sent</h2>
      <p className="mt-1.5"><span className="num text-2xl">{(100 * (1 - sent / b.rawBytes)).toFixed(1)}%</span> <span className="text-muted">less than raw records</span></p>
      <dl className="mt-3 space-y-2.5 text-sm">
        {rows.map(([name, bytes, tone]) => <div key={name}><div className="flex justify-between gap-3"><dt>{name}</dt><dd className="num">{size(bytes)}</dd></div><div className="mt-1 h-1.5 rounded-full bg-white/6" aria-hidden><div className={cn("h-full min-w-0.5 rounded-full transition-[width] duration-300", tone)} style={{ width: `${(100 * bytes) / b.rawBytes}%` }} /></div></div>)}
      </dl>
      <p className="mt-2.5 text-sm text-muted">{formatNumber(b.parameters)} weights of 4 bytes, nine clients. Plain counts would be the smallest of all, so the reason to learn this way is who sees the data, not the traffic.{result.running && ` So far ${size(result.sentBytes)} in this training.`}</p>
    </section>
  );
}

const BUDGETS = [0.5, 1, 2, 4, 8];
function Privacy({ lab, choice }: { lab: Lab; choice: Choice }) {
  const { privacy, epsilon, seeds, rounds } = lab.reference;
  const data = privacy.flatMap((p) => (p.epsilon === null ? [] : [{ epsilon: p.epsilon, rmse: p.rmse }]));
  const free = privacy.find((p) => p.epsilon === null)!.rmse;
  const alone = lab.runs[0]!.localRmse;
  const top = Math.max(1.4, Math.ceil(Math.max(...data.map((d) => d.rmse)) * 5) / 5);
  const here = data.find((d) => d.epsilon === choice.epsilon);
  return (
    <section aria-labelledby="privacy">
      <h2 id="privacy" className="text-base">What privacy costs</h2>
      <div className="mt-2 h-44" role="img" aria-label={`Error of FedAvg against the privacy budget: ${data.map((d) => `${d.rmse.toFixed(3)} at epsilon ${d.epsilon}`).join(", ")}, ${free.toFixed(3)} without noise.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="rgb(255 255 255 / 0.07)" vertical={false} />
            <XAxis dataKey="epsilon" type="number" scale="log" domain={[0.45, 8.8]} ticks={BUDGETS} allowDataOverflow tick={{ fill: "#9aa6bd", fontSize: 12 }} tickFormatter={(e: number) => `ε ${e}`} tickLine={false} axisLine={{ stroke: "rgb(255 255 255 / 0.16)" }} />
            <YAxis domain={[0.6, top]} tickCount={5} tickFormatter={(v: number) => v.toFixed(1)} tick={{ fill: "#9aa6bd", fontSize: 12 }} tickLine={false} axisLine={false} width={32} />
            <Tooltip cursor={{ stroke: "rgb(255 255 255 / 0.3)" }} content={({ active, payload }) => {
              const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
              return active && p ? <div className="glass-solid rounded-lg px-3 py-2 text-sm"><p className="text-muted">Privacy budget ε {p.epsilon}</p><p><span className="num">{p.rmse.toFixed(3)}</span> FedAvg</p><p><span className="num">{alone.toFixed(3)}</span> each operator alone</p></div> : null;
            }} />
            <ReferenceLine y={alone} stroke="#9aa6bd" strokeDasharray="5 4" label={{ value: "Each operator alone", position: "insideBottomLeft", fill: "#9aa6bd", fontSize: 12, dy: 18 }} />
            <Line dataKey="rmse" stroke="#818cf8" strokeWidth={2} dot={{ r: 4, fill: "#818cf8", stroke: "#0b111b", strokeWidth: 2 }} activeDot={{ r: 5, strokeWidth: 0 }} isAnimationActive={false} />
            {here && <ReferenceDot x={here.epsilon} y={here.rmse} r={7} fill="transparent" stroke="#eef1f8" strokeWidth={2} />}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1.5 text-sm text-muted">Error of FedAvg against the privacy budget, means of {seeds} trainings with {rounds} rounds. Smaller ε means more noise. Without any noise the error is {free.toFixed(3)}, at ε {epsilon} it is {data.find((d) => d.epsilon === epsilon)!.rmse.toFixed(3)}.{here ? " The ring marks your setting." : ""}</p>
    </section>
  );
}

function Kept({ lab, runs, shown, onOpen, onDelete }: { lab: Lab; runs: Runs; shown: string | null; onOpen: (run: SavedRun) => void; onDelete: (id: string) => void }) {
  const list = runs.runs;
  return (
    <section aria-labelledby="kept">
      <h2 id="kept" className="text-base">Your trainings in {lab.name}</h2>
      {list === null ? <p className="mt-1.5 text-sm text-muted">They could not be loaded. Reload the page to try again.</p>
        : list.length === 0 ? <p className="mt-1.5 text-sm text-muted">None yet. Run a training, then press “Save this training”.</p> : (
          <ul className="-mx-2 mt-1.5">
            {list.map((r) => (
              <li key={r.id} className={cn("flex items-center rounded-xl transition-colors", r.id === shown ? "bg-white/12" : "hover:bg-white/6")}>
                <button type="button" aria-pressed={r.id === shown} onClick={() => onOpen(r)} className="flex min-w-0 flex-1 items-center gap-3 py-2 pl-2.5 text-left">
                  <span className="min-w-0 flex-1"><span className="block text-sm">{r.name}</span><span className="num block text-xs text-muted">ε {r.epsilon}, {r.rounds} rounds, seed {r.seed}</span></span>
                  <span className="text-right"><span className={cn("num block", r.rmse > 1.25 && "text-alert-text")}>{show(r.rmse)}</span><span className="num block text-xs text-muted">alone {show(r.localRmse)}</span></span>
                </button>
                <Button variant="ghost" size="icon" className="mx-1 shrink-0" disabled={runs.busy === r.id} aria-label={`Delete ${r.name}, seed ${r.seed}`} onClick={() => onDelete(r.id)}><Trash2 aria-hidden /></Button>
              </li>
            ))}
          </ul>
        )}
      {runs.problem && <p role="alert" className="mt-2 text-sm text-alert-text">{runs.problem}</p>}
      {list !== null && list.length > 0 && <p className="mt-1.5 text-sm text-muted">Press one to see its curve again. They were trained in a browser and nobody has checked them.</p>}
    </section>
  );
}

function Paper({ lab, runs }: { lab: Lab; runs: readonly SavedRun[] }) {
  const [state, setState] = useState<"idle" | "copied" | "blocked">("idle");
  const copy = async () => {
    try { await navigator.clipboard.writeText(tablesOf({ lab, runs })); setState("copied"); } catch { setState("blocked"); }
    setTimeout(() => setState("idle"), 2500);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([documentOf({ lab, runs })], { type: "application/x-tex" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `fedgeo-${lab.name.toLowerCase()}.tex` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <section aria-labelledby="paper">
      <h2 id="paper" className="text-base">For a paper</h2>
      <p className="mt-1.5 text-sm text-muted">Errors, traffic, privacy, the strongest links{runs.length ? " and your own trainings" : ""} as LaTeX tables, or a document of two pages with the method in formulas.</p>
      <div className="mt-3 flex gap-2">
        <Button variant="outline" size="sm" className="flex-1" onClick={copy}>{state === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}{state === "copied" ? "Copied" : "Copy tables"}</Button>
        <Button variant="outline" size="sm" className="flex-1" onClick={download}><Download aria-hidden />Download .tex</Button>
      </div>
      {state === "blocked" && <p role="alert" className="mt-2 text-sm text-alert-text">The browser did not allow copying. Download the file instead.</p>}
    </section>
  );
}
