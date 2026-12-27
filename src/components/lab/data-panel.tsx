"use client";

import { Download, FileUp, LoaderCircle, Play, ShieldCheck, Skull, Square } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Segments } from "@/components/ui/segments";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import type { RegionCode } from "@/lib/city/types";
import { LIVE_METHODS, type LiveMethod } from "@/lib/fed/aggregate";
import type { Counts } from "@/lib/fed/data";
import { GOOD_DAYS, MIN_DAYS, type Facts, type LeftOut } from "@/lib/intake/limits";
import { KINDS, missing, USES, type Kind, type Layout, type Role } from "@/lib/intake/columns";
import type { Found } from "@/lib/intake/session";
import { METHOD_NAMES, REGION_NAMES } from "@/lib/names";
import { cn, formatNumber } from "@/lib/utils";
import { ConvergenceChart } from "./convergence-chart";
import { HourBar, momentOf } from "./hour-bar";
import type { Intake } from "./use-intake";
import type { Live, useTraining } from "./use-training";

export const ACCEPTED = ".csv,.tsv,.txt,.xlsx,.zip,.gz,.mpd,.cdr";
const KIND_NAMES: Record<Kind, string> = { MPD: "Phone positions (MPD)", CDR: "Calls and masts (CDR)", COUNTS: "Counts at stations or sensors" };
const KIND_NEEDS: Record<Kind, string> = { MPD: "device, latitude, longitude, time", CDR: "caller, time, mast, and a second file with the position of each mast", COUNTS: "time, place, operator, count" };
const ROLE_NAMES: Record<Role, string> = { device: "Device or person", time: "Time", clock: "Time of day, if apart", lat: "Latitude", lng: "Longitude", mast: "Mast or cell", place: "Place", operator: "Operator", count: "Count" };
const LEFT: Record<keyof LeftOut, string> = { repeated: "the same record twice", outside: "too far from the city", time: "no readable time", point: "no valid position", mast: "mast without a position", device: "no device", place: "place or count not recognised" };

export function DataPanel({ region, intake, own, onCity }: { region: RegionCode; intake: Intake; own: ReturnType<typeof useTraining>; onCity: (region: RegionCode) => void }) {
  const { stage, found, facts, problem } = intake;
  return (
    <div className="space-y-5">
      {problem && <p role="alert" className="rounded-xl bg-alert/12 px-3.5 py-3 text-sm">{problem}</p>}
      {stage === "empty" && <Choose region={region} intake={intake} />}
      {(stage === "opening" || stage === "reading") && <div role="status"><p className="flex items-center gap-2.5"><LoaderCircle className="size-4 animate-spin" aria-hidden />{stage === "opening" ? "Looking at the columns" : "Reading all rows"}</p>{stage === "reading" && <div className="mt-3 h-1.5 rounded-full bg-white/8"><div className="h-full rounded-full bg-global transition-[width]" style={{ width: `${100 * intake.share}%` }} /></div>}</div>}
      {stage === "elsewhere" && found?.city && (
        <div>
          <h2 className="text-lg">This data is from {REGION_NAMES[found.city]}</h2>
          <p className="mt-1.5 text-sm text-muted">The map shows {REGION_NAMES[region]}. Your files come along when you change the city.</p>
          <Button className="mt-4 w-full" onClick={() => onCity(found.city!)}>Open it in {REGION_NAMES[found.city]}</Button>
          <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={intake.clear}>Choose other files</Button>
        </div>
      )}
      {stage === "columns" && found && <Columns key={found.files.join()} region={region} found={found} intake={intake} />}
      {stage === "ready" && found && facts && <Ready region={region} found={found} facts={facts} intake={intake} own={own} />}
    </div>
  );
}

function Choose({ region, intake }: { region: RegionCode; intake: Intake }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <div>
        <h2 className="text-xl">Import your own data</h2>
        <p className="mt-1.5 flex gap-2.5 text-sm text-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-micro" aria-hidden />Nothing is uploaded. This browser reads the files, and forgets them when you close the page.</p>
      </div>
      <button type="button" onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); intake.open([...e.dataTransfer.files]); }}
        className={cn("grid w-full place-items-center gap-1 rounded-2xl border border-dashed px-4 py-7 text-center transition-colors", over ? "border-global bg-global/14" : "border-edge hover:border-ink hover:bg-white/5")}>
        <FileUp className="mb-1.5 size-7 text-global" aria-hidden /><span className="font-medium">Choose files or drop them here</span><span className="text-sm text-muted">CSV, XLSX, TXT, or a ZIP with many of them</span>
      </button>
      <input ref={input} type="file" multiple accept={ACCEPTED} className="sr-only" tabIndex={-1} aria-label="Files to import" onChange={(e) => { intake.open([...(e.target.files ?? [])]); e.target.value = ""; }} />
      <div>
        <h3 className="text-base">What can be read</h3>
        <ul className="mt-1.5 divide-y">
          {KINDS.map((k) => <li key={k} className="flex items-center gap-3 py-2.5"><span className="flex-1"><span className="block text-sm font-medium">{KIND_NAMES[k]}</span><span className="block text-sm text-muted">{KIND_NEEDS[k]}</span></span><Button variant="outline" size="sm" aria-label={`Try an example: ${KIND_NAMES[k]}`} onClick={() => intake.tryExample(k)}>Example</Button></li>)}
        </ul>
        <p className="mt-2 text-sm text-muted">Columns are found by their names, in English or Indonesian. Data has to lie within 60 km of Zurich or Yogyakarta. The examples for {REGION_NAMES[region]} are invented.</p>
      </div>
    </>
  );
}

function Columns({ region, found, intake }: { region: RegionCode; found: Found; intake: Intake }) {
  const [layout, setLayout] = useState<Layout>(found.layout);
  const lacks = missing(layout);
  const set = (role: Role, value: string) => { const mapping = { ...layout.mapping }; if (value === "") delete mapping[role]; else mapping[role] = Number(value); setLayout({ ...layout, mapping }); };
  const options = [{ value: "", name: "Not in this file" }, ...found.names.map((name, i) => ({ value: String(i), name: found.examples[i] ? `${name}, such as ${found.examples[i]}` : name }))];
  return (
    <div>
      <h2 className="text-lg">Which column holds what?</h2>
      <p className="mt-1.5 text-sm text-muted">{found.missing.length ? `Not found by its name: ${found.missing.map((r) => ROLE_NAMES[r].toLowerCase()).join(", ")}.` : found.city === null ? `The first rows do not lie near Zurich or Yogyakarta. Check latitude, longitude and place.` : "Change what was recognised wrongly."}</p>
      <div className="mt-4 space-y-3">
        <Select label="Kind of data" value={layout.kind} options={KINDS.map((k) => ({ value: k, name: KIND_NAMES[k] }))} onChange={(k) => setLayout({ ...layout, kind: k as Kind })} />
        {USES[layout.kind].map((r) => <Select key={r} label={ROLE_NAMES[r]} value={layout.mapping[r] === undefined ? "" : String(layout.mapping[r])} options={options} onChange={(v) => set(r, v)} />)}
        {layout.mapping.time !== undefined && /^\s*\d{1,2}[/.-]\d{1,2}[/.-]\d/.test(found.examples[layout.mapping.time] ?? "") && <Segments label="Order of the date" value={layout.order} options={[{ value: "DMY", name: "Day first" }, { value: "MDY", name: "Month first" }]} onChange={(order) => setLayout({ ...layout, order })} />}
      </div>
      <Button className="mt-5 w-full" disabled={lacks.length > 0} onClick={() => intake.read(layout)}>{lacks.length ? `Still missing: ${lacks.map((r) => ROLE_NAMES[r].toLowerCase()).join(", ")}` : `Read as data of ${REGION_NAMES[region]}`}</Button>
      <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={intake.facts ? intake.back : intake.clear}>{intake.facts ? "Back" : "Choose other files"}</Button>
    </div>
  );
}

const save = (parts: BlobPart[], name: string, type: string) => {
  const url = URL.createObjectURL(new Blob(parts, { type }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const RESOLUTIONS = [{ value: "8", name: "Fine, 0.7 km²" }, { value: "7", name: "Coarse, 5 km²" }] as const;
const SHARED = [{ value: "leave", name: "Leave out" }, { value: "keep", name: "Keep" }] as const;
const SPANS = [{ value: "all", name: "Whole period" }, { value: "hour", name: "Hour by hour" }] as const;

function Ready({ region, found, facts, intake, own }: { region: RegionCode; found: Found; facts: Facts; intake: Intake; own: ReturnType<typeof useTraining> }) {
  const { density, view, busy, hour, example } = intake;
  const counting = facts.kind === "COUNTS";
  const without = (Object.keys(LEFT) as (keyof LeftOut)[]).filter((k) => facts.left[k] > 0).map((k) => `${formatNumber(facts.left[k])} ${LEFT[k]}`);
  if (facts.shared && facts.kept < facts.shared.of) without.push(`${formatNumber(facts.shared.records)} at shared points`);
  const shown = density && (hour === null ? density.cells.length : density.byHour[hour]!.cell.length);
  const rows: [string, string][] = [
    ["Kind", KIND_NAMES[facts.kind]], ["Rows used", `${formatNumber(facts.kept)} of ${formatNumber(facts.rows)}`], ...(facts.devices === null ? [] : [["Devices", formatNumber(facts.devices)]] as [string, string][]),
    ["From", momentOf(facts.first)], ["To", momentOf(facts.last)], ...(found.masts ? [["Masts", formatNumber(found.masts)]] as [string, string][] : []),
  ];
  return (
    <>
      <div>
        <h2 className="text-xl">{example ? "Example data" : "Your data"}</h2>
        <p className="mt-1 truncate text-sm text-muted" title={found.files.join(", ")}>{found.files.length === 1 ? found.files[0] : `${found.files.length} tables, ${found.files[0]} and others`}</p>
        <dl className="mt-3 divide-y text-sm">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-1.5"><dt className="text-muted">{k}</dt><dd className="num text-right">{v}</dd></div>)}</dl>
        {without.length > 0 && <p className="mt-2 text-sm text-muted">Left out: {without.join(", ")}.</p>}
        {found.ignored.length > 0 && <p className="mt-2 text-sm text-muted">Not used, because the columns differ: {found.ignored.join(", ")}.</p>}
        {facts.once > 0.4 && <p className="mt-2 text-sm">{Math.round(100 * facts.once)}% of the devices appear only once. So this data shows where people were, not which way they went.</p>}
        {facts.daily && facts.daily.most > 2 * facts.daily.least && <p className="mt-2 text-sm">Between {formatNumber(facts.daily.least)} and {formatNumber(facts.daily.most)} devices a day. Days differ by how much was delivered, so compare places, not days.</p>}
        <button type="button" onClick={intake.columns} className="mt-2 text-sm underline decoration-white/30 underline-offset-4 hover:decoration-ink">Check the columns</button>
      </div>

      {facts.shared && (
        <div className="border-t pt-4">
          <h3 className="text-base">Points that many devices share</h3>
          <p className="mt-1.5 text-sm text-muted">{formatNumber(facts.shared.points)} {facts.shared.points === 1 ? "point is" : "points are"} the same to the metre for {facts.shared.least} devices or more, the fullest for {formatNumber(facts.shared.most)}. They hold {Math.round((100 * facts.shared.records) / facts.shared.of)}% of the records, and {formatNumber(facts.shared.only)} devices were seen nowhere else. Such a point usually stands for a district, a mast or a network, not for where a phone was.</p>
          <Segments label="Records at shared points" value={view.keep ? "keep" : "leave"} options={SHARED} onChange={(v) => { own.clear(); intake.show({ keep: v === "keep" }); }} className="mt-3" />
          <p role="status" className="mt-2 h-5 text-sm text-muted">{busy ? "Counting again…" : ""}</p>
        </div>
      )}
      <div className="space-y-4 border-t pt-4">
        <Segments label="Period on the map" value={hour === null ? "all" : "hour"} options={SPANS} onChange={(v) => intake.seek(v === "all" ? null : Math.max(0, density?.perHour.reduce((best, x, i, all) => (x.records > all[best]!.records ? i : best), 0) ?? 0))} />
        <HourBar intake={intake} className="lg:hidden" />
        <Segments label="Size of the hexagons" value={String(view.resolution) as "7" | "8"} options={RESOLUTIONS} onChange={(v) => intake.show({ resolution: Number(v) as 7 | 8 })} />
        {!counting && <Slider label="Least devices in a hexagon" value={view.least} min={1} max={20} step={1} format={String} onChange={(least) => intake.show({ least })} />}
        {density && <p className="text-sm text-muted">{formatNumber(shown!)} {shown === 1 ? "hexagon" : "hexagons"} {counting ? "with counts" : hour === null ? `with ${view.least} or more, ${formatNumber(density.hidden)} hidden` : `with ${view.least} or more in this hour`}.{!counting && view.least < 3 ? " A column can now stand for one or two people. Do not publish it like this." : !counting && hour !== null && shown! < 12 && view.resolution === 8 ? " Coarse hexagons show more." : ""}</p>}
        {density && <Hours density={density} counting={counting} hour={hour} onHour={intake.seek} />}
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="flex-1" onClick={() => void intake.csv().then((text) => save([text], `fedgeo-${region.toLowerCase()}-hexagons.csv`, "text/csv"))}><Download aria-hidden />Hourly sums</Button>
          <Button variant="outline" size="sm" className="flex-1" onClick={() => { own.clear(); intake.clear(); }}><FileUp aria-hidden />Other files</Button>
        </div>
        {example && <p className="text-sm text-muted">See how such a file has to look: {example.map((f, i) => <span key={f.name}>{i > 0 && ", "}<button type="button" className="underline decoration-white/30 underline-offset-4 hover:text-ink" onClick={() => save([f], f.name, "text/csv")}>{f.name}</button></span>)}.</p>}
      </div>
      <OwnTraining region={region} facts={facts} intake={intake} own={own} />
    </>
  );
}

function Hours({ density, counting, hour, onHour }: { density: NonNullable<Intake["density"]>; counting: boolean; hour: number | null; onHour: (h: number) => void }) {
  const byDay = density.hours > 96;
  const key = counting ? "records" : "devices";
  // Weeks of hours would be hairlines, so they become days.
  const data = byDay
    ? Array.from({ length: Math.ceil(density.hours / 24) }, (_, d) => ({ at: density.from + d * 86_400, h: d * 24, value: density.perHour.slice(d * 24, d * 24 + 24).reduce((s, x) => s + x.records, 0) }))
    : density.perHour.map((x, h) => ({ at: density.from + h * 3600, h, value: x[key] }));
  const unit = byDay ? (counting ? "counted in 24 hours" : "records in 24 hours") : counting ? "counted in this hour" : "devices in this hour";
  return (
    <div>
      <h3 className="text-base">{byDay ? (counting ? "Counts, day by day" : "Records, day by day") : counting ? "Counts, hour by hour" : "Devices, hour by hour"}</h3>
      <div className="mt-2 h-32" role="img" aria-label={`${unit}: between ${formatNumber(Math.min(...data.map((d) => d.value)))} and ${formatNumber(Math.max(...data.map((d) => d.value)))}.`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap={1} onClick={(e) => { const i = Number(e?.activeTooltipIndex); if (Number.isInteger(i) && data[i]) onHour(data[i].h); }} className="cursor-pointer">
            <CartesianGrid stroke="rgb(255 255 255 / 0.07)" vertical={false} />
            <XAxis dataKey="at" tickFormatter={(t: number) => (byDay ? momentOf(t).split(",")[0]!.replace(/^\w+ /, "") : momentOf(t).slice(-5))} interval={Math.max(0, Math.ceil(data.length / 5) - 1)} tick={{ fill: "#9aa6bd", fontSize: 12 }} tickLine={false} axisLine={{ stroke: "rgb(255 255 255 / 0.16)" }} />
            <YAxis tick={{ fill: "#9aa6bd", fontSize: 12 }} tickFormatter={(v: number) => (v >= 1e6 ? `${v / 1e6}M` : v >= 1000 ? `${v / 1000}k` : String(v))} tickLine={false} axisLine={false} width={38} tickCount={4} />
            <Tooltip cursor={{ fill: "rgb(255 255 255 / 0.08)" }} content={({ active, payload }) => { const p = payload?.[0]?.payload as (typeof data)[number] | undefined; return active && p ? <div className="glass-solid rounded-lg px-3 py-2 text-sm"><p className="text-muted">{momentOf(p.at)}</p><p><span className="num">{formatNumber(p.value)}</span> {unit}</p></div> : null; }} />
            <Bar dataKey="value" isAnimationActive={false} radius={[2, 2, 0, 0]}>{data.map((d) => <Cell key={d.h} fill={hour !== null && hour >= d.h && hour < d.h + (byDay ? 24 : 1) ? "#eef1f8" : "#818cf8"} />)}</Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

const ROUNDS = 20;
const EPSILON = 4;
function OwnTraining({ region, facts, intake, own }: { region: RegionCode; facts: Facts; intake: Intake; own: ReturnType<typeof useTraining> }) {
  const [method, setMethod] = useState<LiveMethod>("FED_AVG");
  const [attacked, setAttacked] = useState(false);
  const [seed, setSeed] = useState(1);
  const label = useId();
  const t = facts.training;
  const { live } = own;
  const running = live?.status === "running";
  if (!t.ok) {
    const span = facts.last - facts.first;
    return (
      <div className="border-t pt-4">
        <h3 className="text-base">Training on this data</h3>
        <p className="mt-1.5 text-sm text-muted">{t.why === "DAYS"
          ? `Not possible yet: this data covers ${span < 2 * 86_400 ? `${Math.max(1, Math.round(span / 3600))} hours` : `${Math.floor(span / 86_400)} days`}, and a training needs ${MIN_DAYS} whole days. The model learns what is out of the ordinary, so it has to know ordinary weekdays and weekends first. Files of more days can be chosen together.`
          : `Not possible: all nine districts have to take part, and only ${t.districts} have enough records near their places.`}</p>
      </div>
    );
  }
  const steer = (m: LiveMethod, a: boolean) => { setMethod(m); setAttacked(a); if (running) own.steer({ method: m, attacked: a }); else own.clear(); };
  const run = async () => { const counts: Counts = await intake.counts(); own.start({ region, method, attacked, rounds: ROUNDS, epsilon: EPSILON, seed }, counts); setSeed(seed + 1); };
  const last = live?.rounds.at(-1);
  return (
    <div className="space-y-3 border-t pt-4" aria-labelledby={label}>
      <div>
        <h3 id={label} className="text-base">Training on this data</h3>
        <p className="mt-1.5 text-sm text-muted">{t.days} whole days, records at {t.places} of 27 places. The last {t.test === 1 ? "day is" : `${t.test} days are`} kept for testing. {t.scaled ? "Counts are set against the volume of the 24 hours before, because the number of phones changes. " : ""}Always forecasting the usual level gives an error of {t.usual.toFixed(3)}, a plain moving average {t.simple.toFixed(3)}.</p>
        {t.days < GOOD_DAYS && <p className="mt-2 text-sm">Below {GOOD_DAYS} days, “usual” rests on one or two weekends. Read the result as a first try, not as a finding.</p>}
      </div>
      <Segments label="How the server combines the updates" value={method} options={LIVE_METHODS.map((value) => ({ value, name: METHOD_NAMES[value] }))} onChange={(m) => steer(m, attacked)} className="[&_button]:px-2" />
      <Button variant="outline" size="sm" className={cn("w-full", attacked && "border-alert/60 bg-alert/12")} aria-pressed={attacked} onClick={() => steer(method, !attacked)}><Skull aria-hidden />{attacked ? "Road operator is poisoned" : "Poison the road operator"}</Button>
      {running ? <Button variant="outline" className="w-full" onClick={own.stop}><Square aria-hidden />Stop training</Button> : <Button className="w-full" onClick={() => void run()}><Play aria-hidden />{live ? "Run again" : "Run federated training"}</Button>}
      {live && <>
        <p className="text-sm" aria-live="polite">{outcome(live, t.usual, t.simple)}</p>
        <ConvergenceChart curve={live.rounds.map((r) => ({ round: r.round, local: r.local, oracle: r.oracle, shared: r.rmse }))} rounds={ROUNDS} simple={t.simple} name={METHOD_NAMES[last?.method ?? method]} marks={live.rounds.flatMap((r, i) => (i > 1 && r.attacked !== live.rounds[i - 1]!.attacked ? [{ round: r.round, attacked: r.attacked }] : []))} />
      </>}
      {facts.kind !== "COUNTS" && <p className="text-sm text-muted">Positions do not say who travelled by what. A device counts for the nearest place, and where operators share one, for one of them. So the three operators here are three holders of data, not three ways to travel.</p>}
      <p className="text-sm text-muted">{ROUNDS} rounds at ε {EPSILON}, seed {live?.settings.seed ?? seed}. It runs in this browser, and no counts leave it.</p>
    </div>
  );
}

function outcome(live: Live, usual: number, simple: number): string {
  const last = live.rounds.at(-1);
  if (live.status === "failed") return "The training broke off. Run it again.";
  if (!last || (live.status === "running" && last.round < 3)) return "The first rounds are under way.";
  if (last.rmse > 1.25 * usual) return live.status === "running" ? "The shared model is getting worse than no model. Switch to Multi-Krum and watch whether it recovers." : "The shared model ended up worse than no model at all.";
  if (live.status === "running") return `Round ${last.round} of ${live.settings.rounds}.`;
  const change = 100 * (1 - last.rmse / last.local);
  const base = 100 * (1 - last.rmse / usual);
  const first = Math.abs(change) < 1 ? "Learning together and learning alone came out about even" : change > 0 ? `Learning together lowered the error by ${change.toFixed(1)}% against each operator alone` : `Learning together did not pay: the error was ${(-change).toFixed(1)}% higher than each operator alone`;
  const plain = 100 * (1 - last.rmse / simple);
  return `${first}. Against the usual level it is ${Math.abs(base).toFixed(0)}% ${base >= 0 ? "lower" : "higher"}, against a plain moving average ${Math.abs(plain).toFixed(1)}% ${plain >= 0 ? "lower" : "higher"}.`;
}
