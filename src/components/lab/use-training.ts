"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Counts } from "@/lib/fed/data";
import type { LiveRound, LiveSettings, Steering } from "@/lib/fed/live";
import type { FromTrainer, ToTrainer } from "./trainer.worker";

/** What the map animates, as it happens: a district has finished, or the server has combined a round. */
export type Signal = { kind: "client"; client: number } | { kind: "round"; rejected: readonly number[]; attacked: boolean };
export type Signals = { subscribe: (listener: (signal: Signal) => void) => () => void };
export type Live = { settings: LiveSettings; status: "running" | "done" | "stopped" | "failed"; rounds: LiveRound[]; ms: number | null; /** The id under which it was kept, or from which it was opened again. */ saved?: string };

/** One training at a time, in a worker, so that the page stays free. */
export function useTraining() {
  const [live, setLive] = useState<Live | null>(null);
  const worker = useRef<Worker | null>(null);
  const listeners = useRef(new Set<(signal: Signal) => void>());
  const [signals] = useState<Signals>(() => ({ subscribe: (listener) => { listeners.current.add(listener); return () => { listeners.current.delete(listener); }; } }));

  const end = useCallback(() => { worker.current?.terminate(); worker.current = null; }, []);
  useEffect(() => end, [end]);

  const start = useCallback((settings: LiveSettings, counts?: Counts) => {
    end();
    const tell = (signal: Signal) => { for (const listener of listeners.current) listener(signal); };
    const w = (worker.current = new Worker(new URL("./trainer.worker.ts", import.meta.url), { type: "module" }));
    setLive({ settings, status: "running", rounds: [], ms: null });
    w.onmessage = ({ data }: MessageEvent<FromTrainer>) => {
      if (data.kind === "client") return tell(data);
      if (data.kind === "round") {
        if (data.result.round > 0) tell({ kind: "round", rejected: data.result.rejected, attacked: data.result.attacked });
        return setLive((l) => l && { ...l, rounds: [...l.rounds, data.result] });
      }
      setLive((l) => l && { ...l, status: "done", ms: data.ms });
      end();
    };
    w.onerror = () => { setLive((l) => l && { ...l, status: "failed" }); end(); };
    w.postMessage({ kind: "start", settings, ...(counts && { counts }) } satisfies ToTrainer);
  }, [end]);
  const steer = useCallback((to: Steering) => worker.current?.postMessage({ kind: "steer", to } satisfies ToTrainer), []);
  const stop = useCallback(() => { end(); setLive((l) => l && { ...l, status: "stopped" }); }, [end]);
  const clear = useCallback(() => setLive(null), []);
  /** Puts a finished training on the table, and marks the present one as kept. */
  const show = useCallback((finished: Live) => { end(); setLive(finished); }, [end]);
  const mark = useCallback((rounds: LiveRound[], id: string) => setLive((l) => (l?.rounds === rounds ? { ...l, saved: id } : l)), []);
  return { live, signals, start, steer, stop, clear, show, mark };
}
