"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronUp } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Logo } from "@/components/logo";
import { SignOut } from "@/components/sign-out";
import { Button } from "@/components/ui/button";
import { Segments } from "@/components/ui/segments";
import { REGIONS, type RegionCode } from "@/lib/city/types";
import type { Trip } from "@/lib/green/rules";
import type { Lab } from "@/lib/lab-types";
import { REGION_NAMES, SLUGS } from "@/lib/names";
import type { Mode } from "../map/types";
import { AnimatedNumber } from "./animated-number";
import { FlowsPanel } from "./flows-panel";
import { LabPanel } from "./lab-panel";
import { SPRING } from "./motion";
import { resultOf, type Choice } from "./result";
import { TripsPanel } from "./trips-panel";
import { useTraining } from "./use-training";

const LabMap = dynamic(() => import("../map/lab-map"), { ssr: false });
const MODES = [{ value: "lab", name: "Federated lab" }, { value: "flows", name: "Flows" }, { value: "trips", name: "Green trips" }] as const;

export function LabView({ lab, trips }: { lab: Lab; trips: Trip[] }) {
  const router = useRouter();
  const [moving, travel] = useTransition();
  const [mode, setMode] = useState<Mode>("lab");
  const [choice, setChoice] = useState<Choice>({ method: "FED_AVG", attacked: false, rounds: lab.reference.rounds, epsilon: lab.reference.epsilon });
  // The stored benchmarks used the first seeds.
  const [seed, setSeed] = useState(lab.reference.seeds + 1);
  const { live, signals, start, steer, stop, clear } = useTraining();
  const [node, setNode] = useState(0);
  const [tripId, setTripId] = useState(trips[0]!.id);
  const [open, setOpen] = useState(true);
  const result = resultOf(lab, choice, live);
  const trip = trips.find((t) => t.id === tripId)!;
  const toNode = (index: number) => { setNode(index); setMode("flows"); setOpen(true); };
  const change = (part: Partial<Choice>) => {
    const next = { ...choice, ...part };
    setChoice(next);
    // During a training the method and the attack take effect with the next round. Afterwards its curve no longer fits the settings.
    if (live?.status === "running") steer(next); else if (live) clear();
  };
  const train = () => { start({ region: lab.code, seed, ...choice }); setSeed(seed + 1); };
  const go = (code: RegionCode) => travel(() => router.push(`/dashboard?region=${SLUGS[code]}`));

  return (
    <main className="fixed inset-0 overflow-hidden">
      <h1 className="sr-only">{lab.name}: federated mobility lab</h1>
      <LabMap lab={lab} mode={mode} node={mode === "flows" ? node : null} onNode={toNode} trip={trip} hostile={mode === "lab" && choice.attacked ? lab.silos[2]!.code : null} signals={signals} running={result.running} />

      <header className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-center gap-2 lg:inset-x-4 lg:top-4 lg:flex-nowrap lg:gap-3">
        <div className="glass pointer-events-auto flex h-13 items-center gap-3 rounded-2xl pr-1.5 pl-3 max-lg:flex-1">
          <Logo short />
          <Segments label="City" value={lab.code} options={REGIONS.map((value) => ({ value, name: REGION_NAMES[value] }))} onChange={go} className={moving ? "opacity-60" : ""} />
          <span className="ml-auto lg:hidden"><SignOut /></span>
        </div>
        <nav aria-label="Views" className="glass pointer-events-auto flex h-13 items-center rounded-2xl px-1.5 max-lg:w-full"><Segments label="View" value={mode} options={MODES} onChange={(m) => { setMode(m); setOpen(true); }} className="w-full bg-transparent" /></nav>
        <dl className="glass pointer-events-auto ml-auto hidden h-13 items-center gap-5 rounded-2xl pr-1.5 pl-5 lg:flex">
          <div><dt className="text-xs text-muted">Global RMSE</dt><dd className="num leading-tight">{result.rmse === null ? "–" : <AnimatedNumber value={result.rmse} digits={result.rmse > 100 ? 0 : result.rmse > 2 ? 1 : 3} />}</dd></div>
          <div><dt className="text-xs text-muted">Privacy spent</dt><dd className="num leading-tight">ε {result.spent.toFixed(1)}<span className="text-muted"> of {choice.epsilon}</span></dd></div>
          <div><dt className="text-xs whitespace-nowrap text-muted">Saved against raw records</dt><dd className="num leading-tight">{result.savedPct.toFixed(1)}%</dd></div>
          <SignOut />
        </dl>
      </header>

      <section aria-label={MODES.find((m) => m.value === mode)!.name} className="glass absolute inset-x-3 bottom-3 flex max-h-[50dvh] flex-col rounded-2xl lg:top-21 lg:right-auto lg:bottom-auto lg:left-4 lg:max-h-[calc(100dvh-6.5rem)] lg:w-96">
        <div className="flex items-center justify-between py-2 pr-2 pl-5">
          <p className="text-sm text-muted">{lab.builtIn ? "The database did not answer. This is the built-in copy." : `${lab.name}, synthetic flows`}</p>
          <Button variant="ghost" size="icon" aria-expanded={open} aria-label={open ? "Fold the panel" : "Open the panel"} onClick={() => setOpen(!open)}>{open ? <ChevronDown className="lg:hidden" /> : <ChevronUp className="lg:hidden" />}{open ? <ChevronUp className="max-lg:hidden" /> : <ChevronDown className="max-lg:hidden" />}</Button>
        </div>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div key="body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={SPRING} className="min-h-0 overflow-hidden">
              <div key={mode} className="quiet-scroll max-h-[calc(50dvh-3.25rem)] overflow-y-auto px-5 pt-1 pb-5 lg:max-h-[calc(100dvh-10rem)]">
                {mode === "lab" && <LabPanel lab={lab} choice={choice} result={result} live={live} onChange={change} onRun={train} onStop={stop} />}
                {mode === "flows" && <FlowsPanel lab={lab} node={node} onNode={setNode} />}
                {mode === "trips" && <TripsPanel trips={trips} trip={trip} onTrip={setTripId} corridor={lab.corridor.length} />}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </main>
  );
}
