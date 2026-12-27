"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronUp, FileUp } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Logo } from "@/components/logo";
import { SignOut } from "@/components/sign-out";
import { Button } from "@/components/ui/button";
import { Segments } from "@/components/ui/segments";
import { REGIONS, type RegionCode } from "@/lib/city/types";
import type { Trip } from "@/lib/green/rules";
import type { Lab } from "@/lib/lab-types";
import { REGION_NAMES, SLUGS } from "@/lib/names";
import type { SavedRun } from "@/lib/runs";
import type { Trouble } from "@/lib/spillover";
import { timeOf } from "@/lib/spillover-types";
import type { Entry } from "@/lib/zk/types";
import { cn, formatNumber } from "@/lib/utils";
import type { DenseScene, Mode, ProofScene, SpillScene, Visit } from "../map/types";
import { AnimatedNumber } from "./animated-number";
import { AuditorPanel } from "./auditor-panel";
import { DataPanel } from "./data-panel";
import { HourBar, momentOf } from "./hour-bar";
import { LabPanel } from "./lab-panel";
import { SPRING } from "./motion";
import { resultOf, type Choice } from "./result";
import { ResultsPanel } from "./results-panel";
import { SpilloverPanel } from "./spillover-panel";
import { TimeBar } from "./time-bar";
import { carry, isCarried, useIntake } from "./use-intake";
import { useProofs } from "./use-proofs";
import { liveOf, useRuns } from "./use-runs";
import { useSpillover } from "./use-spillover";
import { useTraining } from "./use-training";
import { WalletPanel } from "./wallet-panel";

const LabMap = dynamic(() => import("../map/lab-map"), { ssr: false });
const MODES: readonly { value: Mode; name: string }[] = [{ value: "lab", name: "Federated lab" }, { value: "flows", name: "Spillover" }, { value: "trips", name: "Green proofs" }];
const PAGES = [{ value: "train", name: "Training" }, { value: "results", name: "Results" }] as const;
const SIDES = [{ value: "wallet", name: "Wallet" }, { value: "auditor", name: "Auditor" }] as const;
const EYES = [{ value: "wallet", name: "Commuter’s view" }, { value: "auditor", name: "Auditor’s view" }] as const;

export function LabView({ lab, trips, entries, runs: kept }: { lab: Lab; trips: Trip[]; entries: Entry[] | null; runs: SavedRun[] | null }) {
  const router = useRouter();
  const [moving, travel] = useTransition();
  const [mode, setMode] = useState<Mode>(() => (isCarried(lab.code) ? "data" : "lab"));
  const [choice, setChoice] = useState<Choice>({ method: "FED_AVG", attacked: false, rounds: lab.reference.rounds, epsilon: lab.reference.epsilon });
  // The stored benchmarks used the first seeds.
  const [seed, setSeed] = useState(lab.reference.seeds + 1);
  const { live, signals, start, steer, stop, clear, show, mark } = useTraining();
  const runs = useRuns(kept);
  const [page, setPage] = useState<"train" | "results">("train");
  const [node, setNode] = useState(0);
  const [tripId, setTripId] = useState(trips[0]!.id);
  const [open, setOpen] = useState(true);
  const [side, setSide] = useState<ProofScene["side"]>("wallet");
  const [visit, setVisit] = useState<Visit | null>(null);
  const spill = useSpillover(lab.code, mode === "flows", (first) => { if (!visit) setNode(first.node); return !visit || visit.node === first.node; });
  const { week, step, horizon, direction } = spill;
  const scene = useMemo((): SpillScene | null => week && { week, step, horizon, direction }, [week, step, horizon, direction]);
  // A quarter off the usual level.
  const away = useMemo(() => {
    const out = { above: 0, below: 0 };
    if (week) for (let i = 0; i < week.nodes; i++) { const share = week.counts[step * week.nodes + i]! / Math.max(1, week.usual[step * week.nodes + i]!); if (share > 1.25) out.above++; else if (share < 0.75) out.below++; }
    return out;
  }, [week, step]);
  const intake = useIntake(lab.code);
  const own = useTraining();
  const { density, hour, facts } = intake;
  const dense = useMemo((): DenseScene | null => {
    if (!density || !facts) return null;
    const { cells, near, total, byHour } = density;
    const unit = facts.kind === "COUNTS" ? "counted" : "devices";
    if (hour === null) return { cells, near, total, values: total, most: Math.max(...total, 1), unit };
    const values = cells.map(() => 0);
    const now = byHour[hour]!;
    now.cell.forEach((c, i) => { values[c] = now.value[i]!; });
    return { cells, near, total, values, most: byHour.reduce((m, h) => h.value.reduce((a, b) => Math.max(a, b), m), 1), unit };
  }, [density, facts, hour]);
  const toData = (files?: readonly File[]) => { setMode("data"); setOpen(true); if (files?.length) { own.clear(); intake.open(files); } };
  const proofs = useProofs(lab.code, lab.corridor, entries);
  const result = resultOf(lab, choice, live);
  const trip = trips.find((t) => t.id === tripId)!;
  // From the lab, a press on a place leads to it. In the explorer the camera stays where it is.
  const toNode = (index: number) => { setNode(index); if (mode !== "flows") { setVisit({ node: index }); setMode("flows"); } setOpen(true); };
  const change = (part: Partial<Choice>) => {
    const next = { ...choice, ...part };
    setChoice(next);
    // During a training the method and the attack take effect with the next round. Afterwards its curve no longer fits the settings.
    if (live?.status === "running") steer(next); else if (live) clear();
  };
  const toTrouble = (t: Trouble) => { setNode(t.node); setVisit({ node: t.node }); spill.show(t); };
  const keep = async () => { if (!live) return; const id = await runs.save(live); if (id) mark(live.rounds, id); };
  const reopen = (run: SavedRun) => { show(liveOf(run, lab.code)); setChoice({ method: run.method, attacked: run.history.at(-1)!.attacked, rounds: run.rounds, epsilon: run.epsilon }); setPage("train"); };
  const drop = async (id: string) => { if ((await runs.remove(id)) && live?.saved === id) clear(); };
  const train = () => { start({ region: lab.code, seed, ...choice }); setSeed(seed + 1); };
  const choose = (id: string) => { setTripId(id); setSide("wallet"); if (id !== tripId) proofs.clear(); };
  // Whoever verifies wants to see what the auditor sees.
  const watched = { ...proofs, check: (...args: Parameters<typeof proofs.check>) => { setSide("auditor"); proofs.check(...args); }, generate: (t: Trip) => { setSide("wallet"); proofs.generate(t); } };
  const { audit, wallet } = proofs;
  const made = wallet?.status === "ready" ? wallet : null;
  const proving = mode === "trips";
  const go = (code: RegionCode) => travel(() => router.push(`/dashboard?region=${SLUGS[code]}`));

  return (
    <main className="fixed inset-0 overflow-hidden" onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }} onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); toData([...e.dataTransfer.files]); }}>
      <h1 className="sr-only">{lab.name}: federated mobility lab</h1>
      <LabMap lab={lab} mode={mode} node={mode === "flows" ? node : null} onNode={toNode} trip={trip} proof={{ side, verdict: audit?.verdict?.ok ?? null }} spill={mode === "flows" ? scene : null} visit={visit} dense={mode === "data" ? dense : null} hostile={mode === "lab" && choice.attacked ? lab.silos[2]!.code : null} signals={signals} running={result.running} />

      <header className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-center gap-2 lg:inset-x-4 lg:top-4 lg:flex-nowrap lg:gap-3">
        <div className="glass pointer-events-auto flex h-13 items-center gap-3 rounded-2xl pr-1.5 pl-3 max-lg:flex-1">
          <Logo short />
          <Segments label="City" value={lab.code} options={REGIONS.map((value) => ({ value, name: REGION_NAMES[value] }))} onChange={go} className={moving ? "opacity-60" : ""} />
          <span className="ml-auto flex lg:hidden"><Button variant="ghost" size="icon" aria-label="Import data" aria-pressed={mode === "data"} className={mode === "data" ? "bg-white/14 text-ink" : ""} onClick={() => toData()}><FileUp aria-hidden /></Button><SignOut /></span>
        </div>
        <nav aria-label="Views" className="glass pointer-events-auto flex h-13 items-center rounded-2xl px-1.5 max-lg:w-full"><Segments label="View" value={mode} options={MODES} onChange={(m) => { setMode(m); setOpen(true); }} className="w-full bg-transparent" /></nav>
        <button type="button" aria-pressed={mode === "data"} aria-label={facts ? "Your data" : "Import data"} onClick={() => toData()} className={cn("glass pointer-events-auto hidden h-13 items-center gap-2 rounded-2xl px-4 text-sm font-medium whitespace-nowrap transition-colors lg:flex max-[1160px]:px-4", mode === "data" ? "text-ink outline-2 -outline-offset-2 outline-global" : "hover:text-global")}><FileUp className="size-4.5 text-global" aria-hidden /><span className="max-[1160px]:hidden">{facts ? "Your data" : "Import data"}</span></button>
        <dl className="glass pointer-events-auto ml-auto hidden h-13 items-center gap-5 rounded-2xl pr-1.5 pl-5 lg:flex">
          {proving ? <>
            <div><dt className="text-xs text-muted">Proof size</dt><dd className="num leading-tight">{made ? `${formatNumber(made.bytes / 1000)} kB` : "–"}</dd></div>
            <div><dt className="text-xs text-muted">Made in</dt><dd className="num leading-tight">{made ? `${formatNumber(made.ms / 1000, 2)} s` : "–"}</dd></div>
            <div><dt className="text-xs text-muted">Checked in</dt><dd className="num leading-tight">{audit?.verdict ? `${formatNumber(audit.verdict.ms / 1000, 2)} s` : "–"}</dd></div>
          </> : mode === "data" ? <>
            <div><dt className="text-xs text-muted">Records</dt><dd className="num leading-tight">{facts ? formatNumber(facts.kept) : "–"}</dd></div>
            <div><dt className="text-xs text-muted">Devices</dt><dd className="num leading-tight">{facts?.devices ? formatNumber(facts.devices) : "–"}</dd></div>
            <div className="whitespace-nowrap max-[1160px]:hidden"><dt className="text-xs text-muted">Shown</dt><dd className="num leading-tight">{!density ? "–" : hour === null ? "Whole period" : momentOf(density.from + hour * 3600)}</dd></div>
          </> : mode === "flows" && week ? <>
            <div className="max-xl:hidden"><dt className="text-xs text-muted">Shown</dt><dd className="num leading-tight">{timeOf(step)}</dd></div>
            <div><dt className="text-xs whitespace-nowrap text-muted">25% above usual</dt><dd className="num leading-tight">{away.above} of {week.nodes}</dd></div>
            <div><dt className="text-xs whitespace-nowrap text-muted">25% below usual</dt><dd className="num leading-tight">{away.below} of {week.nodes}</dd></div>
          </> : <>
          <div><dt className="text-xs whitespace-nowrap text-muted">Global RMSE</dt><dd className="num leading-tight">{result.rmse === null ? "–" : <AnimatedNumber value={result.rmse} digits={result.rmse > 100 ? 0 : result.rmse > 2 ? 1 : 3} />}</dd></div>
          <div className="whitespace-nowrap max-[1160px]:hidden"><dt className="text-xs text-muted">Privacy spent</dt><dd className="num leading-tight">ε {result.spent.toFixed(1)}<span className="text-muted"> of {choice.epsilon}</span></dd></div>
          <div><dt className="text-xs whitespace-nowrap text-muted">Saved against raw records</dt><dd className="num leading-tight">{result.savedPct.toFixed(1)}%</dd></div>
          </>}
          <SignOut />
        </dl>
      </header>

      <section aria-label={MODES.find((m) => m.value === mode)?.name ?? "Import data"} className={cn("glass absolute inset-x-3 bottom-3 flex max-h-[50dvh] flex-col rounded-2xl lg:top-21 lg:right-auto lg:bottom-auto lg:left-4 lg:max-h-[calc(100dvh-6.5rem)]", proving ? "lg:w-80 xl:w-96" : "lg:w-96")}>
        <div className="flex items-center justify-between py-2 pr-2 pl-5">
          {proving && <Segments label="Panel" value={side} options={SIDES} onChange={(s) => { setSide(s); setOpen(true); }} className="-ml-3 lg:hidden" />}
          <p className={cn("text-sm text-muted", proving && "max-lg:hidden")}>{lab.builtIn ? "The database did not answer. This is the built-in copy." : mode === "data" ? `${lab.name}, read in this browser` : `${lab.name}, synthetic flows`}</p>
          <Button variant="ghost" size="icon" aria-expanded={open} aria-label={open ? "Fold the panel" : "Open the panel"} onClick={() => setOpen(!open)}>{open ? <ChevronDown className="lg:hidden" /> : <ChevronUp className="lg:hidden" />}{open ? <ChevronUp className="max-lg:hidden" /> : <ChevronDown className="max-lg:hidden" />}</Button>
        </div>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div key="body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={SPRING} className="min-h-0 overflow-hidden">
              <div key={mode} className="quiet-scroll max-h-[calc(50dvh-3.25rem)] overflow-y-auto px-5 pt-1 pb-5 lg:max-h-[calc(100dvh-10rem)]">
                {mode === "lab" && <Segments label="Lab" value={page} options={PAGES} onChange={setPage} className="mb-5" />}
                {mode === "lab" && page === "train" && <LabPanel lab={lab} choice={choice} result={result} live={live} onChange={change} onRun={train} onStop={stop} onSave={() => void keep()} saving={runs.busy === "save"} problem={runs.problem} />}
                {mode === "lab" && page === "results" && <ResultsPanel lab={lab} choice={choice} result={result} runs={runs} shown={live?.saved ?? null} onOpen={reopen} onDelete={(id) => void drop(id)} />}
                {mode === "flows" && <SpilloverPanel lab={lab} node={node} onNode={setNode} spill={spill} onTrouble={toTrouble} />}
                {mode === "data" && <DataPanel region={lab.code} intake={intake} own={own} onCity={(code) => { carry(code, intake.files.current); go(code); }} />}
                {proving && <div className={side === "wallet" ? "" : "max-lg:hidden"}><WalletPanel trips={trips} trip={trip} onTrip={choose} proofs={watched} onHandOver={() => setSide("auditor")} /></div>}
                {proving && <div className={side === "auditor" ? "lg:hidden" : "hidden"}><AuditorPanel proofs={watched} city={lab.name} cells={lab.corridor.length} /></div>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
      {mode === "flows" && week && <div className="glass absolute bottom-12 left-[29rem] hidden w-[min(34rem,calc(100vw-31rem))] rounded-full py-1.5 pr-3 pl-1.5 lg:block"><TimeBar spill={spill} /></div>}
      {mode === "data" && hour !== null && <div className="glass absolute bottom-12 left-[29rem] hidden w-[min(34rem,calc(100vw-31rem))] rounded-full py-1.5 pr-5 pl-1.5 lg:block"><HourBar intake={intake} /></div>}
      {proving && <>
        <section aria-label="Auditor" className="glass quiet-scroll absolute top-21 right-4 hidden max-h-[calc(100dvh-8.25rem)] w-80 overflow-y-auto rounded-2xl p-5 lg:block xl:w-96"><AuditorPanel proofs={watched} city={lab.name} cells={lab.corridor.length} /></section>
        <div className="glass absolute bottom-8 left-1/2 hidden -translate-x-1/2 rounded-full p-1 lg:block"><Segments label="The map shows" value={side} options={EYES} onChange={setSide} className="bg-transparent p-0" /></div>
      </>}
    </main>
  );
}
