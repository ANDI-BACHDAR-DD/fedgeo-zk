"use client";

import { useEffect, useRef, useState } from "react";
import type { RegionCode } from "@/lib/city/types";
import type { TestWeek, Trouble } from "@/lib/spillover";
import { WEEK } from "@/lib/spillover-types";

/** How long a quarter of an hour lasts on the screen. */
const TICK_MS = 420;
/** An incident is shown from half an hour before it until its traces are gone. */
const LEAD = 2;
const TRAIL = 12;
export type Horizon = 0 | 1 | 2;
/** Whether the links lead to the chosen place or away from it. */
export type Direction = "into" | "from";

/** The test week with its forecasts, worked out in a thread of its own the first time somebody looks, and a clock that runs through it. */
export function useSpillover(region: RegionCode, wanted: boolean, /** Offers the first incident. False when somebody came to look at a place of their own. */ offer: (first: Trouble) => boolean) {
  const ask = useRef(offer);
  useEffect(() => { ask.current = offer; });
  const [week, setWeek] = useState<TestWeek | null>(null);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState(0);
  const [until, setUntil] = useState<number | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [horizon, setHorizon] = useState<Horizon>(1);
  const [direction, setDirection] = useState<Direction>("from");
  const needed = wanted && week === null && !failed;

  useEffect(() => {
    if (!needed) return;
    const w = new Worker(new URL("./spillover.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = ({ data }: MessageEvent<TestWeek>) => {
      // Opens on a failed train in full swing, so that there is something to see at once.
      const first = data.troubles.find((t) => t.node === 0) ?? data.troubles.find((t) => t.kind === "RAIL") ?? data.troubles[0]!;
      setTrouble(ask.current(first) ? first : null);
      setStep(first.from + Math.min(4, first.steps - 1));
      setWeek(data);
      w.terminate();
    };
    w.onerror = () => { setFailed(true); w.terminate(); };
    w.postMessage(region);
    return () => w.terminate();
  }, [needed, region]);

  const playing = wanted && until !== null;
  useEffect(() => {
    if (until === null || !wanted) return;
    const timer = setInterval(() => setStep((s) => Math.min(until, s + 1)), TICK_MS);
    return () => clearInterval(timer);
  }, [until, wanted]);
  if (until !== null && step >= until) setUntil(null);

  return {
    week, failed, step, playing, trouble, horizon, direction, setHorizon, setDirection,
    /** Any step of the week, by hand. The clock stops. */
    seek: (to: number) => { setUntil(null); setStep(Math.max(0, Math.min(WEEK - 1, to))); if (trouble && (to < trouble.from - LEAD || to > trouble.from + TRAIL)) setTrouble(null); },
    show: (t: Trouble) => { setTrouble(t); setDirection("from"); setStep(Math.max(0, t.from - LEAD)); setUntil(Math.min(WEEK - 1, t.from + TRAIL)); },
    toggle: () => {
      if (until !== null) return setUntil(null);
      const end = trouble ? Math.min(WEEK - 1, trouble.from + TRAIL) : WEEK - 1;
      if (step >= end) { if (trouble) setStep(Math.max(0, trouble.from - LEAD)); else return; }
      setUntil(end);
    },
  };
}
export type SpilloverState = ReturnType<typeof useSpillover>;
