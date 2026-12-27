"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/** One point per round. The shared model has none where nothing was measured. */
export type Curve = { round: number; local: number; oracle: number; shared: number | null };
/** Above this the picture needs a logarithmic scale, because the poisoned model leaves the others a hundredfold behind. */
const WILD = 1.25;

/** Test error round by round, growing while a training runs. */
export function ConvergenceChart({ curve, rounds, name, simple, marks }: { curve: readonly Curve[]; rounds: number; name: string; /** Error of a plain moving average, which needs no training. */ simple?: number; /** Rounds in which the attack was switched on or off. */ marks: readonly { round: number; attacked: boolean }[] }) {
  const last = curve.at(-1);
  const most = Math.max(...curve.map((c) => c.shared ?? 0));
  const wild = most > WILD;
  const top = [2, 5, 10, 100, 1000].find((t) => t >= most) ?? 10 ** Math.ceil(Math.log10(most));
  // Data of one's own may lie outside the band that fits the two cities.
  const all = curve.flatMap((c) => [c.local, c.oracle, ...(c.shared === null ? [] : [c.shared])]).concat(simple ?? []);
  const [low, high] = [Math.min(7, Math.floor(10 * Math.min(...all, 0.7))), Math.max(12, Math.ceil(10 * Math.max(...all.filter((v) => v <= WILD), 1.2)))];
  const useless = (last?.shared ?? 0) > WILD;
  const series = [
    { key: "local", name: "Each operator alone", color: "#9aa6bd", dash: "5 4", width: 2 },
    { key: "oracle", name: "All data in one place", color: "#eef1f8", dash: "1.5 4", width: 2 },
    { key: "shared", name, color: useless ? "#fb7185" : "#818cf8", dash: undefined, width: 2.5 },
  ] as const;
  const ticks = Array.from({ length: Math.floor(rounds / 5) + 1 }, (_, i) => i * 5);
  const value = (v: number | null | undefined) => (v == null ? "–" : v > 100 ? v.toFixed(0) : v.toFixed(3));
  return (
    <div>
      <div className="h-48" role="img" aria-label={last ? `Test error after round ${last.round} of ${rounds}: ${name} ${value(last.shared)}, each operator alone ${value(last.local)}, all data in one place ${value(last.oracle)}.` : "No rounds yet."}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={[...curve]} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="rgb(255 255 255 / 0.07)" vertical={false} />
            <XAxis dataKey="round" type="number" domain={[0, rounds]} ticks={ticks} tick={{ fill: "#9aa6bd", fontSize: 12 }} tickLine={false} axisLine={{ stroke: "rgb(255 255 255 / 0.16)" }} />
            <YAxis {...(wild ? { scale: "log" as const, domain: [0.5, top], ticks: [0.5, 1, 2, 5, 10, 100, 1000].filter((t) => t <= top && (top <= 10 || t === 0.5 || Number.isInteger(Math.log10(t)))) } : { domain: [low / 10, high / 10], ticks: Array.from({ length: high - low + 1 }, (_, i) => (low + i) / 10) })} allowDataOverflow tick={{ fill: "#9aa6bd", fontSize: 12 }} tickLine={false} axisLine={false} width={36} />
            <Tooltip
              cursor={{ stroke: "rgb(255 255 255 / 0.3)" }}
              content={({ active, payload, label }) => active && payload?.length ? (
                <div className="glass-solid rounded-lg px-3 py-2 text-sm">
                  <p className="text-muted">After round {String(label)}</p>
                  {payload.map((p) => <p key={String(p.dataKey)} className="flex items-center justify-between gap-4"><span className="flex items-center gap-2"><span className="h-0.5 w-3" style={{ background: p.color }} />{p.name}</span><span className="num">{value(Number(p.value))}</span></p>)}
                </div>
              ) : null}
            />
            {simple !== undefined && <ReferenceLine y={simple} stroke="#f0abfc" strokeOpacity={0.9} strokeWidth={1.25} />}
            {marks.map((m) => <ReferenceLine key={m.round} x={m.round} stroke={m.attacked ? "#fb7185" : "#9aa6bd"} strokeOpacity={0.7} strokeDasharray="3 3" />)}
            {series.map((s) => <Line key={s.key} dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={s.width} {...(s.dash && { strokeDasharray: s.dash })} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} isAnimationActive={false} type="linear" />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-center text-xs text-muted">Round{wild && ". Logarithmic scale"}{marks.length > 0 && ". Dashed upright: poison on or off"}</p>
      <ul className="mt-3 space-y-1.5 text-sm">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-2.5">
            <svg width="22" height="6" aria-hidden><line x1="0" x2="22" y1="3" y2="3" stroke={s.color} strokeWidth={s.width} {...(s.dash && { strokeDasharray: s.dash })} /></svg>
            <span className="flex-1">{s.name}</span>
            <span className="num">{value(last?.[s.key])}</span>
          </li>
        ))}
        {simple !== undefined && <li className="flex items-center gap-2.5"><svg width="22" height="6" aria-hidden><line x1="0" x2="22" y1="3" y2="3" stroke="#f0abfc" strokeWidth="1.25" /></svg><span className="flex-1">Moving average, no training</span><span className="num">{value(simple)}</span></li>}
      </ul>
    </div>
  );
}
