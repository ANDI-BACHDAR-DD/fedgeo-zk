"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { LabRun } from "@/lib/lab-types";
import { METHOD_NAMES } from "@/lib/names";

const KEY = { FED_AVG: "fedAvgRmse", FED_PROX: "fedProxRmse", MULTI_KRUM: "krumRmse" } as const;
export const seriesOf = (run: LabRun) => [
  { key: "localRmse", name: "Each operator alone", color: "#9aa6bd", dash: "5 4", width: 2 },
  { key: "oracleRmse", name: "All data in one place", color: "#eef1f8", dash: "1.5 4", width: 2 },
  { key: KEY[run.method], name: METHOD_NAMES[run.method], color: run.rmse > 2 ? "#fb7185" : "#818cf8", dash: undefined, width: 2.5 },
] as const;

/** Test error round by round. A run that blows up gets a logarithmic scale, because it leaves the others a hundredfold behind. */
export function ConvergenceChart({ run }: { run: LabRun }) {
  const wild = run.rmse > 2;
  const series = seriesOf(run);
  return (
    <div>
      <div className="h-52" role="img" aria-label={`Test error over ${run.rounds} rounds: ${METHOD_NAMES[run.method]} ends at ${run.rmse.toFixed(3)}, each operator alone at ${run.localRmse.toFixed(3)}, all data in one place at ${run.oracleRmse.toFixed(3)}.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={run.history} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="rgb(255 255 255 / 0.07)" vertical={false} />
            <XAxis dataKey="round" type="number" domain={[0, run.rounds]} ticks={[0, 5, 10, 15, 20]} tick={{ fill: "#9aa6bd", fontSize: 12 }} tickLine={false} axisLine={{ stroke: "rgb(255 255 255 / 0.16)" }} />
            <YAxis {...(wild ? { scale: "log" as const, domain: [0.5, 100], ticks: [0.5, 1, 10, 100] } : { domain: [0.7, 1.2], ticks: [0.7, 0.8, 0.9, 1, 1.1, 1.2] })} allowDataOverflow tick={{ fill: "#9aa6bd", fontSize: 12 }} tickLine={false} axisLine={false} width={34} />
            <Tooltip
              cursor={{ stroke: "rgb(255 255 255 / 0.3)" }}
              content={({ active, payload, label }) => active && payload?.length ? (
                <div className="glass-solid rounded-lg px-3 py-2 text-sm">
                  <p className="text-muted">After round {String(label)}</p>
                  {payload.map((p) => <p key={String(p.dataKey)} className="flex items-center justify-between gap-4"><span className="flex items-center gap-2"><span className="h-0.5 w-3" style={{ background: p.color }} />{p.name}</span><span className="num">{Number(p.value).toFixed(3)}</span></p>)}
                </div>
              ) : null}
            />
            {series.map((s) => <Line key={s.key} dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={s.width} {...(s.dash && { strokeDasharray: s.dash })} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} isAnimationActive={false} type="linear" />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-center text-xs text-muted">Round{wild && ". Logarithmic scale"}</p>
      <ul className="mt-3 space-y-1.5 text-sm">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-2.5">
            <svg width="22" height="6" aria-hidden><line x1="0" x2="22" y1="3" y2="3" stroke={s.color} strokeWidth={s.width} {...(s.dash && { strokeDasharray: s.dash })} /></svg>
            <span className="flex-1">{s.name}</span>
            <span className="num">{run.history.at(-1)![s.key]!.toFixed(3)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
