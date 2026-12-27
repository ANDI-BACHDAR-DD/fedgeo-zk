"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RegionCode } from "@/lib/city/types";
import type { Counts } from "@/lib/fed/data";
import type { Density, Facts } from "@/lib/intake/collect";
import { missing, type Kind, type Layout } from "@/lib/intake/columns";
import type { Found } from "@/lib/intake/session";
import type { FromIntake, ToIntake, View } from "./intake.worker";

/** Files on the way to the other city. The page is built anew when the city changes, and they must not get lost. */
let carried: { region: RegionCode; files: File[] } | null = null;
export const isCarried = (region: RegionCode) => carried?.region === region;
export const carry = (region: RegionCode, files: File[]) => { carried = { region, files }; };

export type Stage = "empty" | "opening" | "columns" | "elsewhere" | "reading" | "ready";
const TICK_MS = 700;
const START: View = { resolution: 8, least: 5, keep: false };

/** One import at a time. The records live in a worker of this page and go nowhere else. */
export function useIntake(region: RegionCode) {
  const [stage, setStage] = useState<Stage>("empty");
  const [found, setFound] = useState<Found | null>(null);
  const [facts, setFacts] = useState<Facts | null>(null);
  const [density, setDensity] = useState<Density | null>(null);
  const [view, setView] = useState<View>(START);
  /** While a view with other settings is counted. */
  const [busy, setBusy] = useState(false);
  const [share, setShare] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [example, setExample] = useState<File[] | null>(null);
  /** Null for the whole period. */
  const [hour, setHour] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const worker = useRef<Worker | null>(null);
  const files = useRef<File[]>([]);
  const waiting = useRef<{ counts?: (counts: Counts) => void; csv?: (text: string) => void }>({});
  const latest = useRef(view);
  useEffect(() => { latest.current = view; });

  const send = useCallback((message: ToIntake) => {
    if (!worker.current) {
      const w = (worker.current = new Worker(new URL("./intake.worker.ts", import.meta.url), { type: "module" }));
      const read = (layout: Layout) => { setShare(0); setStage("reading"); w.postMessage({ kind: "read", region, layout, view: latest.current } satisfies ToIntake); };
      w.onmessage = ({ data }: MessageEvent<FromIntake>) => {
        if (data.kind === "found") {
          setFound(data.found);
          if (data.files) { files.current = data.files; setExample(data.files); }
          if (data.found.city !== null && data.found.city !== region) return setStage("elsewhere");
          // Asks only when something is unclear.
          if (data.found.missing.length || data.found.city === null) return setStage("columns");
          return read(data.found.layout);
        }
        if (data.kind === "progress") return setShare(data.share);
        if (data.kind === "ready") { setFacts(data.facts); setDensity(data.density); setHour(null); return setStage("ready"); }
        if (data.kind === "density") { setBusy(false); setFacts(data.facts); return setDensity(data.density); }
        if (data.kind === "counts") return waiting.current.counts?.(data.counts);
        if (data.kind === "csv") return waiting.current.csv?.(data.text);
        setProblem(data.message);
        setStage((s) => (s === "reading" ? "columns" : "empty"));
      };
      w.onerror = () => { setProblem("The files could not be read. They may be too large for the memory of this browser."); setStage("empty"); w.terminate(); worker.current = null; };
    }
    worker.current.postMessage(message);
  }, [region]);
  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);

  const begin = useCallback((message: ToIntake) => {
    setProblem(null); setFacts(null); setDensity(null); setHour(null); setPlaying(false); setExample(null); setBusy(false); setStage("opening");
    send(message);
  }, [send]);
  const open = useCallback((list: readonly File[]) => { if (!list.length) return; files.current = [...list]; begin({ kind: "open", files: [...list] }); }, [begin]);
  useEffect(() => {
    if (carried?.region !== region) return;
    const { files: list } = carried;
    carried = null;
    open(list); // eslint-disable-line react-hooks/set-state-in-effect -- picks up what the other city handed over
  }, [region, open]);

  const hours = density?.hours ?? 0;
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setHour((h) => Math.min(hours - 1, (h ?? -1) + 1)), TICK_MS);
    return () => clearInterval(timer);
  }, [playing, hours]);
  if (playing && hour !== null && hour >= hours - 1) setPlaying(false);

  return {
    stage, found, facts, density, view, busy, share, problem, example, hour, playing, files,
    open,
    tryExample: (what: Kind) => begin({ kind: "example", region, what }),
    /** Reads again with columns that a person has chosen. */
    read: (layout: Layout) => { setProblem(null); setFound((f) => f && { ...f, layout, missing: missing(layout) }); setShare(0); setStage("reading"); send({ kind: "read", region, layout, view }); },
    columns: () => setStage("columns"),
    back: () => setStage(facts ? "ready" : "empty"),
    show: (part: Partial<View>) => { const next = { ...view, ...part }; setView(next); setBusy(true); send({ kind: "view", view: next }); },
    seek: (h: number | null) => { setPlaying(false); setHour(h); },
    toggle: () => { if (playing) return setPlaying(false); if (hour === null || hour >= hours - 1) setHour(0); setPlaying(true); },
    counts: () => new Promise<Counts>((done) => { waiting.current.counts = done; send({ kind: "counts" }); }),
    csv: () => new Promise<string>((done) => { waiting.current.csv = done; send({ kind: "export", view }); }),
    clear: () => { worker.current?.terminate(); worker.current = null; files.current = []; setStage("empty"); setFound(null); setFacts(null); setDensity(null); setProblem(null); setExample(null); setHour(null); setPlaying(false); },
  };
}
export type Intake = ReturnType<typeof useIntake>;
