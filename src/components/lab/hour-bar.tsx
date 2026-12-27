"use client";

import { Pause, Play } from "lucide-react";
import type { CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Intake } from "./use-intake";

const format = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** "Sat 23 Oct, 08:00". The numbers are on the clock of the city already. */
export const momentOf = (local: number) => format.format(local * 1000);

/** Runs through an import hour by hour. */
export function HourBar({ intake, className }: { intake: Intake; className?: string }) {
  const { density, hour, playing } = intake;
  if (!density || hour === null) return null;
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <Button size="icon" className="shrink-0 rounded-full" aria-label={playing ? "Pause" : "Play"} onClick={intake.toggle}>{playing ? <Pause aria-hidden /> : <Play aria-hidden />}</Button>
      <input type="range" min={0} max={density.hours - 1} step={1} value={hour} onChange={(e) => intake.seek(Number(e.target.value))} aria-label="Hour" aria-valuetext={momentOf(density.from + hour * 3600)} className="slider min-w-0 flex-1" style={{ "--tone": "var(--color-global)", "--filled": `${(100 * hour) / Math.max(1, density.hours - 1)}%` } as CSSProperties} />
      <span className="num shrink-0 text-sm" aria-hidden>{momentOf(density.from + hour * 3600)}</span>
    </div>
  );
}
