"use client";

import { motion } from "framer-motion";
import { BadgeCheck, Check, FileClock, LoaderCircle, RotateCcw, ShieldAlert, ShieldCheck, X, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Segments } from "@/components/ui/segments";
import type { Tampering } from "@/lib/zk/tamper";
import { CHECKS, LEAVES, type Check as CheckName, type Entry, type Proof } from "@/lib/zk/types";
import { cn, formatNumber } from "@/lib/utils";
import { SPRING } from "./motion";
import type { Audit, Proofs } from "./use-proofs";

const TAMPERS: readonly { value: Tampering; name: string; what: string }[] = [
  { value: "distance", name: "Distance", what: "One bit in the range proof for the distance is turned round." },
  { value: "claim", name: "Claim", what: "The proof of 5 km is passed off as one of 6 km." },
  { value: "record", name: "Record", what: "One bit in a Merkle path is turned round." },
  { value: "member", name: "Corridor", what: "One bit in the proof that a segment lies in the corridor is turned round." },
];
const REFUSALS = {
  CREDITED: "This trip has its credit already. Its serial number is in the log, so a second proof of the same trip earns nothing.",
  FULL: "The log holds 40 entries for each visitor, and yours is full.",
  MALFORMED: "The server could not read this proof, so it was not entered.",
  SIGNED_OUT: "You are signed out. Log in again to enter the proof.",
  FAILED: "The proof could not be entered. Try again.",
} as const;
const said = (p: Proof): Record<CheckName, string> => ({
  format: "Well formed, for this corridor", attestation: "Record signed by the attestor", merkle: `${p.opened.length} segments belong to the record`,
  membership: "Each is low-emission, in the corridor", distance: `Together at least ${km(p.claim.minMetres)}`, saving: `At least ${p.claim.minGrams} g saved`,
});
const km = (metres: number) => `${formatNumber(metres / 1000, 1)} km`;
const time = (at: string) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function AuditorPanel({ proofs, city, cells }: { proofs: Proofs; city: string; cells: number }) {
  const { audit, entries } = proofs;
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl">Carbon credit auditor</h2>
        <p className="mt-1.5 text-sm text-muted">{audit ? `Sees the proof and the public corridor of ${cells} hexagons, and nothing else.` : "Nothing received yet. Generate a proof in the wallet, and it arrives here."}</p>
      </div>
      {audit && <Checks audit={audit} proofs={proofs} city={city} />}
      <Log entries={entries} proofs={proofs} open={audit?.from ?? null} />
    </div>
  );
}

function Checks({ audit, proofs, city }: { audit: Audit; proofs: Proofs; city: string }) {
  const { proof, status, checks, verdict, tampering, record } = audit;
  const [how, setHow] = useState<Tampering>("distance");
  const answer = useRef<HTMLDivElement>(null);
  // The button for tampering is below the verdict, which would arrive out of sight on a phone.
  useEffect(() => { if (verdict) answer.current?.scrollIntoView({ block: "nearest" }); }, [verdict]);
  const labels = said(tampering === "claim" ? { ...proof, claim: { ...proof.claim, minMetres: proof.claim.minMetres + 1000 } } : proof);
  const opened = new Set(proof.opened.map((o) => o.leaf));
  const done = status === "done" && verdict;
  return (
    <>
      <div className="rounded-xl bg-white/5 px-3.5 py-3">
        <p className="text-sm">A traveller claims at least <b className="num font-medium">{km(proof.claim.minMetres + (tampering === "claim" ? 1000 : 0))}</b> by low-emission modes in the {city} corridor, and at least <b className="num font-medium">{proof.claim.minGrams} g</b> of CO₂ saved against a car.</p>
        <div className="mt-3 grid grid-cols-16 gap-1" role="img" aria-label={`${opened.size} of the ${LEAVES} leaves of the record are opened`}>{Array.from({ length: LEAVES }, (_, i) => <span key={i} className={cn("aspect-square rounded-[3px]", opened.has(i) ? "bg-global" : "bg-white/10")} />)}</div>
        <p className="mt-2 text-xs text-muted">The signed record has {LEAVES} leaves for every trip, {opened.size} of them opened. Some are empty on purpose, so their number says nothing.</p>
      </div>
      <ol className="space-y-0.5" aria-label="Checks">
        {CHECKS.map((name, i) => {
          const result = checks[i];
          const busy = status === "checking" && i === checks.length;
          return (
            <li key={name} className={cn("flex items-center gap-2.5 py-1 text-sm transition-colors", !result && !busy && "text-muted")}>
              <span className={cn("grid size-5 shrink-0 place-items-center rounded-full", result ? (result.ok ? "bg-micro/20 text-micro" : "bg-alert/20 text-alert") : "bg-white/8")}>
                {result ? <motion.span initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={SPRING}>{result.ok ? <Check className="size-3.5" aria-label="Passed" /> : <X className="size-3.5" aria-label="Failed" />}</motion.span> : busy ? <LoaderCircle className="size-3.5 animate-spin" aria-label="Checking" /> : null}
              </span>
              <span className="flex-1">{labels[name]}</span>
              {result && <span className="num text-xs text-muted">{result.ms < 1 ? "<1" : formatNumber(result.ms)} ms</span>}
            </li>
          );
        })}
      </ol>
      <div ref={answer} aria-live="polite" className="scroll-my-4">
        {status === "failed" && <p className="rounded-xl bg-alert/12 px-3.5 py-3 text-sm">The checks broke off. Verify again.</p>}
        {done && (verdict.ok ? (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} className="flex items-center gap-3 rounded-xl bg-micro/14 px-3.5 py-3">
            <BadgeCheck className="size-7 shrink-0 text-micro" aria-hidden /><p><span className="num block text-lg leading-tight">+{formatNumber(proof.claim.minGrams / 1000, 2)} kg CO₂ verified</span><span className="text-sm text-muted">In {formatNumber(verdict.ms / 1000, 2)} seconds, without learning where</span></p>
          </motion.div>
        ) : (
          <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={SPRING} className="flex items-center gap-3 rounded-xl bg-alert/14 px-3.5 py-3">
            <ShieldAlert className="size-7 shrink-0 text-alert" aria-hidden /><p className="min-w-0"><span className="num block text-sm leading-tight break-words">CRYPTOGRAPHIC_VERIFICATION_FAILED</span><span className="text-sm text-muted">No credit. {tampering === "claim" ? "Every part of the proof is bound to the claim, so none fits a new one." : "One wrong bit is enough."}</span></p>
          </motion.div>
        ))}
      </div>
      {status === "received"
        ? <Button className="w-full" onClick={() => proofs.check(proof, null, null)}><ShieldCheck aria-hidden />Verify the proof</Button>
        : audit.from === null && <Button className="w-full" disabled={!done || record !== "none"} onClick={() => void proofs.record()}>{record === "sending" ? <LoaderCircle className="animate-spin" aria-hidden /> : <FileClock aria-hidden />}{typeof record === "object" ? (record.ok ? "Entered in the log" : "Not entered") : record === "sending" ? "The server checks it too" : "Enter in the audit log"}</Button>}
      {typeof record === "object" && !record.ok && <p role="alert" className="text-sm text-alert-text">{REFUSALS[record.why]}</p>}
      <div className="border-t pt-4">
        <h3 className="text-base">Simulate payload tampering</h3>
        <Segments label="What is changed" value={how} options={TAMPERS} onChange={setHow} className="mt-3 [&_button]:px-1.5" />
        <p className="mt-2.5 text-sm text-muted">{TAMPERS.find((t) => t.value === how)!.what}</p>
        <div className="mt-3 flex gap-2">
          <Button variant="outline" size="sm" className="flex-1" disabled={status === "checking"} onClick={() => proofs.check(proof, how, audit.from)}><Zap aria-hidden />Tamper and verify</Button>
          {tampering && <Button variant="ghost" size="sm" disabled={status === "checking"} onClick={() => proofs.check(proof, null, audit.from)}><RotateCcw aria-hidden />Restore</Button>}
        </div>
      </div>
    </>
  );
}

function Log({ entries, proofs, open }: { entries: Entry[] | null; proofs: Proofs; open: string | null }) {
  const [state, setState] = useState<{ id: string; lost: boolean } | null>(null);
  const reopen = async (e: Entry) => { setState({ id: e.id, lost: false }); const found = await proofs.reopen(e); setState(found ? null : { id: e.id, lost: true }); };
  if (entries === null) return <p className="border-t pt-4 text-sm text-muted">The audit log could not be loaded. Proofs can still be made and verified.</p>;
  if (entries.length === 0) return null;
  return (
    <div className="border-t pt-4">
      <h3 className="text-base">Your audit log</h3>
      <ul className="mt-2 divide-y">
        {entries.slice(0, 40).map((e) => (
          <li key={e.id} className="flex items-center gap-2.5 py-2 text-sm">
            {e.status === "VERIFIED" ? <Check className="size-4 shrink-0 text-micro" aria-label="Verified" /> : <X className="size-4 shrink-0 text-alert" aria-label="Rejected" />}
            <span className="min-w-0 flex-1"><span className="block truncate">{e.alias}</span><span className="num block text-xs text-muted">{state?.id === e.id && state.lost ? "Could not be opened" : `${time(e.at)}, ${e.status === "VERIFIED" ? `${e.kg.toFixed(2)} kg` : "rejected"}`}</span></span>
            <Button variant="ghost" size="sm" disabled={state?.id === e.id && !state.lost} aria-pressed={open === e.id} aria-label={`Check ${e.alias} again`} onClick={() => void reopen(e)}>Check again</Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
