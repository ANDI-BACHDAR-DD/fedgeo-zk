"use client";

import { cellToBoundary } from "h3-js";
import { useMemo } from "react";
import type { LngLat } from "@/lib/geo";
import type { Lab } from "@/lib/lab-types";
import { cn } from "@/lib/utils";
import { linksOf, strongestOf } from "../lab/links";
import { levelsOf, pillarsOf } from "./columns";
import { captionOfHeap, columnsOf, shade, toneOf } from "./hexagons";
import { ASIDE, type LabMapProps } from "./types";

const [W, H] = [1000, 800];

/** The same network without WebGL: some browsers and most remote desktops cannot draw the real map. */
export function FlatMap({ lab, mode, node, onNode, trip, proof, spill, dense, hostile, running }: LabMapProps) {
  const nodes = useMemo(() => lab.silos.flatMap((s) => s.nodes), [lab]);
  const at = useMemo(() => projection(lab), [lab]);
  const path = (line: readonly LngLat[]) => "M" + line.map((p) => at(p).map((v) => v.toFixed(1)).join(" ")).join("L");
  const cell = (c: string) => cellToBoundary(c, true).map((p) => at([p[0]!, p[1]!]).map((v) => v.toFixed(1)).join(",")).join(" ");
  const trips = mode === "trips";
  const quiet = trips || mode === "data";
  const picked = mode === "flows" ? node : null;
  const pillars = useMemo(() => (spill ? pillarsOf(lab, { week: spill.week }) : null), [lab, spill?.week]); // eslint-disable-line react-hooks/exhaustive-deps -- the clock ticks, the places stay
  const strongest = useMemo(() => strongestOf(lab), [lab]);
  const auditor = proof.side === "auditor";
  const shown = trips && !auditor ? trip : null;
  const rgb = (c: readonly number[]) => `rgb(${c.join(" ")})`;
  const tone = trips && auditor ? rgb(toneOf(proof.verdict)) : "#34d399";
  return (
    <div className={cn("absolute inset-x-0 top-32 bottom-[calc(50dvh+1rem)] px-3 lg:px-0 lg:inset-y-20", trips ? "lg:right-[22rem] lg:left-[22rem] xl:right-[26rem] xl:left-[26rem]" : "lg:right-4 lg:left-[26rem]")}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[calc(100%-1rem)] w-full" role="group" aria-label={`Plan of ${lab.name} with the places of the three operators`}>
        {trips && lab.corridor.map((c) => <polygon key={c} points={cell(c)} fill={tone} fillOpacity={auditor ? 0.3 : 0.1} stroke={tone} strokeOpacity={auditor ? 0.9 : 0.5} />)}
        {shown && columnsOf(shown, lab.corridor).map((c) => <polygon key={c.cell} points={cell(c.cell)} fill={rgb(c.color)} fillOpacity={0.15 + Math.min(0.5, c.meters / 2500)} stroke={rgb(c.color)} />)}
        {!quiet && lab.crossings.map((c) => <path key={`${c.from}-${c.to}`} d={path([nodes[c.from]!.at, nodes[c.to]!.at])} stroke="#eef1f8" strokeOpacity="0.5" strokeDasharray="3 4" />)}
        {lab.silos.map((s) => s.edges.map((e) => <path key={`${e.from}-${e.to}`} d={path(e.line)} fill="none" stroke={s.code === hostile ? "#fb7185" : s.color} strokeWidth="2.5" strokeLinejoin="round" strokeOpacity={quiet ? 0.12 : picked === null || e.from === picked || e.to === picked ? 0.85 : 0.2} />))}
        {shown?.legs.map((l, i) => <path key={i} d={path(l.line)} fill="none" stroke="#eef1f8" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />)}
        {dense?.cells.map((c, i) => dense.values[i]! > 0 && <polygon key={c} points={cell(c)} fill={rgb(shade(Math.sqrt(dense.values[i]! / dense.most)))} fillOpacity="0.85" stroke="#05070c" strokeWidth="1"><title>{captionOfHeap({ cell: c, value: dense.values[i]!, near: dense.near[i]! }, dense.unit)}</title></polygon>)}
        {spill && picked !== null && linksOf(lab, picked, spill.direction).filter((l) => l.meters > 0).map((l) => <path key={l.other} d={path([nodes[picked]!.at, nodes[l.other]!.at])} stroke="#eef1f8" strokeLinecap="round" strokeWidth={2 + (12 * Math.abs(l.effect[spill.horizon])) / strongest} />)}
        {!quiet && lab.silos.map((s, i) => s.nodes.map((n) => {
          const [x, y] = at(n.at);
          if (spill && pillars) {
            // Area for number: the filled disc is what was counted, the ring what is usual.
            const level = levelsOf(spill, pillars[n.index]!);
            const r = (v: number) => 17 * Math.sqrt(v);
            return <g key={n.index} transform={`translate(${x + 1.6 * ASIDE[i]![0]} ${y + 1.6 * ASIDE[i]![1]})`} className="cursor-pointer" onClick={() => onNode(n.index)}><title>{`${n.name}, ${s.name}`}</title><circle r="12" fill="transparent" /><circle r={r(level.now)} fill={s.color} fillOpacity="0.8" /><circle r={r(level.usual)} fill="none" stroke={n.index === picked ? "#fff" : s.color} strokeWidth={n.index === picked ? 3 : 1.5} /></g>;
          }
          return <circle key={n.index} cx={x + ASIDE[i]![0]} cy={y + ASIDE[i]![1]} r={n.index === picked ? 11 : 8} fill={s.code === hostile ? "#fb7185" : s.color} stroke={n.index === picked ? "#fff" : "#05070c"} strokeWidth="2" className="cursor-pointer" onClick={() => onNode(n.index)}><title>{`${n.name}, ${s.name}`}</title></circle>;
        }))}
        {running && mode === "lab" && lab.silos.flatMap((s) => [0, 1, 2].map((d) => {
          const [x, y] = at(s.nodes[d * 3]!.at);
          const way = `M${x.toFixed(0)} ${y.toFixed(0)}Q${((x + W / 2) / 2).toFixed(0)} 40 ${W / 2} 24`;
          const color = s.code === hostile ? "#fb7185" : s.color;
          return <g key={`${s.code}-${d}`}><path d={way} fill="none" stroke={color} strokeOpacity="0.35" strokeDasharray="2 6" /><circle r="6" fill={color} className="packet" style={{ offsetPath: `path("${way}")`, animationDuration: "1.2s", animationDelay: `${d * 0.12}s`, opacity: 0 }} /></g>;
        }))}
        {mode === "lab" && <circle cx={W / 2} cy="24" r="14" fill="#818cf8" />}
      </svg>
      <p className={cn("text-right text-xs text-muted", spill && "lg:translate-y-14")}>Network © OpenStreetMap contributors</p>
    </div>
  );
}

/** Fits all lines and hexagons of a region into the drawing, with the same scale both ways. */
function projection(lab: Lab): (p: LngLat) => [number, number] {
  const all = [...lab.silos.flatMap((s) => s.edges.flatMap((e) => e.line)), ...lab.corridor.flatMap((c) => cellToBoundary(c, true) as [number, number][])];
  const [lng, lat] = [all.map((p) => p[0]), all.map((p) => p[1])];
  const [west, east, south, north] = [Math.min(...lng), Math.max(...lng), Math.min(...lat), Math.max(...lat)];
  const squeeze = Math.cos((lab.center[1] * Math.PI) / 180);
  const scale = Math.min((W - 60) / ((east - west) * squeeze), (H - 60) / (north - south));
  return ([x, y]) => [W / 2 + (x - (west + east) / 2) * squeeze * scale, H / 2 - (y - (south + north) / 2) * scale];
}
