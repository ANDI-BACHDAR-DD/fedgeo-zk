"use client";

import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Select } from "@/components/ui/select";
import type { Lab } from "@/lib/lab-types";
import type { Modality } from "@/lib/city/types";
import { formatNumber } from "@/lib/utils";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const UNIT: Record<Modality, string> = { RAIL: "passengers", MICROMOBILITY: "rides", ROAD_SENSOR: "vehicles" };

export function FlowsPanel({ lab, node, onNode }: { lab: Lab; node: number; onNode: (index: number) => void }) {
  const all = lab.silos.flatMap((s) => s.nodes.map((n) => ({ ...n, silo: s })));
  const here = all[node]!;
  const week = here.week.map((count, hour) => ({ hour, count, usual: here.usual[hour]! }));
  const total = here.week.reduce((a, b) => a + b, 0);
  const inside = here.silo.edges.flatMap((e) => (e.from === node ? [{ index: e.to, meters: e.meters }] : e.to === node ? [{ index: e.from, meters: e.meters }] : []));
  const across = lab.crossings.flatMap((e) => (e.from === node ? [{ index: e.to, meters: e.meters }] : e.to === node ? [{ index: e.from, meters: e.meters }] : []));
  const list = (title: string, items: typeof inside, none: string) => (
    <div>
      <h3 className="text-base">{title}</h3>
      {items.length ? (
        <ul className="mt-1.5">
          {items.sort((a, b) => a.meters - b.meters).map(({ index, meters }) => {
            const n = all[index]!;
            return <li key={index}><button type="button" onClick={() => onNode(index)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-white/8"><span className="size-2.5 shrink-0 rounded-full" style={{ background: n.silo.color }} aria-hidden /><span className="flex-1">{n.name}</span><span className="num text-sm text-muted">{meters === 0 ? "same place" : meters < 1000 ? `${meters} m` : `${formatNumber(meters / 1000, 1)} km`}</span></button></li>;
          })}
        </ul>
      ) : <p className="mt-1.5 text-sm text-muted">{none}</p>}
    </div>
  );
  return (
    <div className="space-y-5">
      <Select label="Place" value={String(node)} onChange={(v) => onNode(Number(v))} options={lab.silos.map((s) => ({ group: s.name, options: s.nodes.map((n) => ({ value: String(n.index), name: n.name })) }))} />
      <div>
        <h2 className="text-lg">{here.name}</h2>
        <p className="flex items-center gap-2 text-sm text-muted"><span className="size-2.5 rounded-full" style={{ background: here.silo.color }} aria-hidden />{here.silo.name}, district “{here.silo.districts[here.client % 3]}”</p>
        <p className="mt-3"><span className="num text-2xl">{formatNumber(total)}</span> <span className="text-muted">{UNIT[here.silo.modality]} in the test week</span></p>
        <div className="mt-3 h-44" role="img" aria-label={`Hourly ${UNIT[here.silo.modality]} at ${here.name} over one week, compared with the usual week.`}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={week} margin={{ top: 6, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="rgb(255 255 255 / 0.07)" vertical={false} />
              <XAxis dataKey="hour" type="number" domain={[0, 168]} ticks={[12, 36, 60, 84, 108, 132, 156]} tickFormatter={(h: number) => DAYS[Math.floor(h / 24)]!} interval={0} tick={{ fill: "#9aa6bd", fontSize: 12 }} tickLine={false} axisLine={{ stroke: "rgb(255 255 255 / 0.16)" }} />
              <YAxis tick={{ fill: "#9aa6bd", fontSize: 12 }} tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : String(v))} tickLine={false} axisLine={false} width={42} tickCount={4} />
              <Tooltip cursor={{ stroke: "rgb(255 255 255 / 0.3)" }} content={({ active, payload }) => {
                const p = payload?.[0]?.payload as (typeof week)[number] | undefined;
                return active && p ? <div className="glass-solid rounded-lg px-3 py-2 text-sm"><p className="text-muted">{DAYS[Math.floor(p.hour / 24)]}, {p.hour % 24}:00</p><p><span className="num">{formatNumber(p.count)}</span> counted</p><p><span className="num">{formatNumber(p.usual)}</span> usual</p></div> : null;
              }} />
              <Area dataKey="count" stroke={here.silo.color} strokeWidth={1.5} fill={here.silo.color} fillOpacity={0.16} dot={false} isAnimationActive={false} />
              <Line dataKey="usual" stroke="#eef1f8" strokeWidth={1.25} strokeDasharray="3 3" dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 flex gap-5 text-sm text-muted"><span className="flex items-center gap-2"><span className="h-0.5 w-4" style={{ background: here.silo.color }} />Counted</span><span className="flex items-center gap-2"><span className="w-4 border-t border-dashed border-ink" />Usual</span></p>
      </div>
      {list("Next to it, same operator", inside, "No other place of this operator is near.")}
      {list("Within a walk, other operators", across, "No other operator has a place nearby.")}
      <p className="text-sm text-muted">When trains fail, people take bikes from the docks nearby 15 minutes later, and the streets fill after 30. Links between operators are dashed on the map: neither side can see the other’s end.</p>
      <p className="text-sm text-muted">The arcs show how a reference model with all the data spreads its attention over the neighbours of this place. The shares are nearly even, so read them as what it looks at, not as proof of a cause.</p>
    </div>
  );
}
