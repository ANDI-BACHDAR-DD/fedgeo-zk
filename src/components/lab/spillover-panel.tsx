"use client";

import { LoaderCircle } from "lucide-react";
import { memo, useMemo } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Segments } from "@/components/ui/segments";
import { Select } from "@/components/ui/select";
import type { Modality, RegionCode } from "@/lib/city/types";
import type { Lab } from "@/lib/lab-types";
import type { TestWeek, Trouble } from "@/lib/spillover";
import { AHEAD, clock, DAY, timeOf } from "@/lib/spillover-types";
import { cn, formatNumber } from "@/lib/utils";
import { linksOf } from "./links";
import { TimeBar } from "./time-bar";
import type { Direction, Horizon, SpilloverState } from "./use-spillover";

const UNIT: Record<Modality, string> = { RAIL: "passengers", MICROMOBILITY: "rides", ROAD_SENSOR: "vehicles" };
const HORIZONS = AHEAD.map((m, i) => ({ value: String(i), name: `+${m} min` }));
const DIRECTIONS: readonly { value: Direction; name: string }[] = [{ value: "from", name: "Where it spreads" }, { value: "into", name: "What bears on it" }];
const whatHappened = (kind: Modality, code: RegionCode) => (kind === "RAIL" ? (code === "ZRH" ? "Trains fail" : "Trains or buses fail") : kind === "ROAD_SENSOR" ? "Crash on the road" : "Crowd at the docks");

export function SpilloverPanel({ lab, node, onNode, spill, onTrouble }: { lab: Lab; node: number; onNode: (index: number) => void; spill: SpilloverState; onTrouble: (trouble: Trouble) => void }) {
  const all = useMemo(() => lab.silos.flatMap((s) => s.nodes.map((n) => ({ ...n, silo: s }))), [lab]);
  const here = all[node]!;
  const { week, step, horizon, direction } = spill;
  const unit = UNIT[here.silo.modality];
  const links = linksOf(lab, node, direction);
  const most = Math.max(...links.map((l) => Math.abs(l.effect[horizon])), 0.02);
  return (
    <div className="space-y-5">
      {week && <TimeBar spill={spill} className="lg:hidden" />}
      <div>
        <h2 className="text-base">What went wrong in the test week</h2>
        {week ? (
          <ul className="-mx-2 mt-1.5">
            {week.troubles.map((t) => {
              const place = all[t.node]!;
              const active = spill.trouble === t;
              return <li key={`${t.node}-${t.from}`}><button type="button" aria-pressed={active} onClick={() => onTrouble(t)} className={cn("flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors", active ? "bg-white/12" : "hover:bg-white/6")}><span className="size-2.5 shrink-0 rounded-full" style={{ background: place.silo.color }} aria-hidden /><span className="min-w-0 flex-1"><span className="block truncate">{place.name}</span><span className="block text-sm text-muted">{whatHappened(t.kind, lab.code)}</span></span><span className="num text-sm text-muted">{timeOf(t.from)}</span></button></li>;
            })}
          </ul>
        ) : <p className="mt-2 flex items-center gap-2.5 text-sm text-muted" role="status">{spill.failed ? "The forecasts could not be worked out in this browser. Reload the page to try again." : <><LoaderCircle className="size-4 animate-spin" aria-hidden />Five models forecast the week they never saw</>}</p>}
      </div>

      <div className="border-t pt-4">
        <Select label="Place" value={String(node)} onChange={(v) => onNode(Number(v))} options={lab.silos.map((s) => ({ group: s.name, options: s.nodes.map((n) => ({ value: String(n.index), name: n.name })) }))} />
        <Segments label="How far ahead" value={String(horizon)} options={HORIZONS} onChange={(v) => spill.setHorizon(Number(v) as Horizon)} className="mt-3" />
        {week && <>
          <p className="mt-3 text-sm" aria-live="off">{sentence(week, step, node, horizon, unit)}</p>
          <DayChart week={week} day={Math.floor(step / DAY)} node={node} horizon={horizon} color={here.silo.color} label={`${here.name}, ${unit}`} step={step} />
          <Quality week={week} node={node} horizon={horizon} unit={unit} />
        </>}
      </div>

      <div className="border-t pt-4">
        <Segments label="Direction of the links" value={direction} options={DIRECTIONS} onChange={spill.setDirection} />
        <p className="mt-2.5 text-sm text-muted">{direction === "from" ? `Suppose ${here.name} runs one standard deviation below usual for half an hour. So much do the forecasts nearby move, ${AHEAD[horizon]} minutes ahead:` : `Suppose a place nearby runs one standard deviation below usual for half an hour. So much does the forecast for ${here.name} move, ${AHEAD[horizon]} minutes ahead:`}</p>
        {links.length ? (
          <ul className="mt-2">
            {[...links].sort((a, b) => Math.abs(b.effect[horizon]) - Math.abs(a.effect[horizon])).map((l) => {
              const n = all[l.other]!;
              const e = l.effect[horizon];
              return (
                <li key={l.other}><button type="button" onClick={() => onNode(l.other)} className="-mx-2 block w-[calc(100%+1rem)] rounded-lg px-2 py-1.5 text-left hover:bg-white/8">
                  <span className="flex items-center gap-2.5"><span className="size-2.5 shrink-0 rounded-full" style={{ background: n.silo.color }} aria-hidden /><span className="min-w-0 flex-1 truncate">{n.name}{l.crossing && <span className="text-muted">, other operator</span>}</span><span className="num text-sm">{e < 0 ? "−" : "+"}{Math.abs(e).toFixed(3)}</span></span>
                  <span className="mt-1 ml-5 flex h-1 rounded-full bg-white/6" aria-hidden><span className="rounded-full transition-[width] duration-300" style={{ width: `${(100 * Math.abs(e)) / most}%`, background: n.silo.color }} /></span>
                  <span className="mt-1 ml-5 block text-xs text-muted">{l.meters === 0 ? "Same place" : l.meters < 1000 ? `${l.meters} m away` : `${formatNumber(l.meters / 1000, 1)} km away`}, {Math.round(100 * l.attention[horizon])}% of the attention</span>
                </button></li>
              );
            })}
          </ul>
        ) : <p className="mt-2 text-sm text-muted">No place is linked to this one.</p>}
      </div>
      <details className="text-sm text-muted">
        <summary className="text-ink">How to read the map and these numbers</summary>
        <div className="mt-2 space-y-2">
          <p>A solid column is what was counted in this quarter of an hour, the glass around it what is usual at that time. All columns are measured against the busiest quarter of an hour of their own place, so a bike dock can stand as high as a main station. They stop at twice that height.</p>
          <p>Arcs join the chosen place to its neighbours, the wider the stronger the effect. Plus means that the forecast rises when the other place falls short, as when people without a train take a bike.</p>
          <p>The forecasts are the mean of five reference models that saw the data of all operators. They pay about equal attention to all neighbours, so attention says little here, and the effect says more. Both describe the model and prove no cause.</p>
          <p>The flows are synthetic. How trouble spreads was planted, and the model found the direction right, but too weak.</p>
        </div>
      </details>
    </div>
  );
}

function sentence(week: TestWeek, step: number, node: number, horizon: Horizon, unit: string) {
  const k = step * week.nodes + node;
  const [count, usual, forecast] = [week.counts[k]!, week.usual[k]!, week.forecast[horizon]![k]!];
  const b = (x: number) => <b className="num font-medium text-ink">{formatNumber(Math.round(x))}</b>;
  return <span className="text-muted">{timeOf(step)}: {b(count)} {unit}, usually {b(usual)}. {Number.isNaN(forecast) ? "Nothing was forecast yet." : <>Forecast {AHEAD[horizon]} minutes before: {b(forecast)}.</>}</span>;
}

function Quality({ week, node, horizon, unit }: { week: TestWeek; node: number; horizon: Horizon; unit: string }) {
  const { model, usual } = week.miss[horizon]![node]!;
  const digits = usual < 20 ? 1 : 0;
  const better = 1 - model / usual;
  return <p className="mt-2 text-sm text-muted">Over the week the forecast was off by {formatNumber(model, digits)} {unit} on average, the usual level by {formatNumber(usual, digits)}{Math.abs(better) < 0.02 ? ", so about the same." : better > 0 ? `, so ${Math.round(100 * better)}% better.` : `, so ${Math.round(-100 * better)}% worse.`}</p>;
}

type DayChartProps = { week: TestWeek; day: number; node: number; horizon: Horizon; color: string; label: string; step: number };
const DayChart = memo(function DayChart({ week, day, node, horizon, color, label, step }: DayChartProps) {
  const data = useMemo(() => Array.from({ length: DAY }, (_, i) => {
    const k = (day * DAY + i) * week.nodes + node;
    const f = week.forecast[horizon]![k]!;
    return { i, count: week.counts[k]!, usual: Math.round(week.usual[k]!), forecast: Number.isNaN(f) ? null : Math.round(f) };
  }), [week, day, node, horizon]);
  return (
    <div>
      <div className="mt-3 h-40" role="img" aria-label={`${label}, on this day: counted, forecast and usual, every 15 minutes.`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="rgb(255 255 255 / 0.07)" vertical={false} />
            <XAxis dataKey="i" type="number" domain={[0, DAY]} ticks={[0, 24, 48, 72, 96]} tickFormatter={(i: number) => `${i / 4}h`} tick={{ fill: "#9aa6bd", fontSize: 12 }} tickLine={false} axisLine={{ stroke: "rgb(255 255 255 / 0.16)" }} />
            <YAxis tick={{ fill: "#9aa6bd", fontSize: 12 }} tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : String(v))} tickLine={false} axisLine={false} width={38} tickCount={4} />
            <Tooltip cursor={{ stroke: "rgb(255 255 255 / 0.3)" }} content={({ active, payload }) => {
              const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
              return active && p ? <div className="glass-solid rounded-lg px-3 py-2 text-sm"><p className="text-muted">{clock(p.i)}</p><p><span className="num">{formatNumber(p.count)}</span> counted</p><p><span className="num">{p.forecast === null ? "–" : formatNumber(p.forecast)}</span> forecast</p><p><span className="num">{formatNumber(p.usual)}</span> usual</p></div> : null;
            }} />
            <Area dataKey="count" stroke={color} strokeWidth={1.5} fill={color} fillOpacity={0.16} dot={false} activeDot={false} isAnimationActive={false} />
            <Line dataKey="usual" stroke="#9aa6bd" strokeWidth={1.25} strokeDasharray="3 3" dot={false} activeDot={false} isAnimationActive={false} />
            <Line dataKey="forecast" stroke="#eef1f8" strokeWidth={1.75} dot={false} activeDot={{ r: 3.5, strokeWidth: 0 }} isAnimationActive={false} />
            <ReferenceLine x={step % DAY} stroke="#818cf8" strokeWidth={1.5} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted"><span className="flex items-center gap-2"><span className="h-2 w-4 rounded-[2px] border-t-2" style={{ borderColor: color, background: `color-mix(in srgb, ${color} 20%, transparent)` }} />Counted</span><span className="flex items-center gap-2"><span className="h-0.5 w-4 bg-ink" />Forecast</span><span className="flex items-center gap-2"><span className="w-4 border-t border-dashed border-muted" />Usual</span></p>
    </div>
  );
});
