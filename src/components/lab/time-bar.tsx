"use client";

import { Pause, Play } from "lucide-react";
import type { CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { clock, DAY, DAY_NAMES } from "@/lib/spillover-types";
import { cn } from "@/lib/utils";
import type { SpilloverState } from "./use-spillover";

/** One day of the test week to run through, and a button for each day. */
export function TimeBar({ spill, className }: { spill: SpilloverState; className?: string }) {
  const { step, playing } = spill;
  const day = Math.floor(step / DAY);
  const inDay = step % DAY;
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <Button size="icon" className="shrink-0 rounded-full" aria-label={playing ? "Pause" : "Play"} onClick={spill.toggle}>{playing ? <Pause aria-hidden /> : <Play aria-hidden />}</Button>
      <span className="num w-13 shrink-0 text-lg" aria-hidden>{clock(step)}</span>
      <input type="range" min={0} max={DAY - 1} step={1} value={inDay} onChange={(e) => spill.seek(day * DAY + Number(e.target.value))} aria-label="Time of day" aria-valuetext={clock(step)} className="slider min-w-0 flex-1" style={{ "--tone": "var(--color-global)", "--filled": `${(100 * inDay) / (DAY - 1)}%` } as CSSProperties} />
      <label className="shrink-0"><span className="sr-only">Day</span>
        <select value={day} onChange={(e) => spill.seek(Number(e.target.value) * DAY + inDay)} className="h-9 rounded-lg border border-edge bg-white/5 px-2 text-sm hover:border-ink">{DAY_NAMES.map((name, i) => <option key={name} value={i} className="bg-raised">{name}</option>)}</select>
      </label>
    </div>
  );
}
