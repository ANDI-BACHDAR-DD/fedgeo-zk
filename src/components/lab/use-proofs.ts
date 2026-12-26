"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { openProof, recordProof, type Recorded } from "@/app/dashboard/actions";
import type { RegionCode } from "@/lib/city/types";
import { MIN_GREEN_M, type Trip } from "@/lib/green/rules";
import { tamper, type Tampering } from "@/lib/zk/tamper";
import type { CheckResult, Entry, Proof, Verdict } from "@/lib/zk/types";
import type { FromProver, ToProver } from "./proof.worker";

/** What the commuter's side is doing. */
export type Wallet = { trip: string } & ({ status: "proving" | "failed" } | { status: "refused"; reason: string } | { status: "ready"; proof: Proof; ms: number; bytes: number });
/** What the auditor has in hand. */
export type Audit = {
  proof: Proof; tampering: Tampering | null; /** The entry it was taken from, when it came out of the log. */ from: string | null;
  checks: CheckResult[]; status: "received" | "checking" | "done" | "failed"; verdict: Verdict | null; record: "none" | "sending" | Recorded;
};

/** Prover and verifier work in a thread of their own, and share nothing but the proof. */
export function useProofs(region: RegionCode, corridor: readonly string[], first: Entry[] | null) {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [audit, setAudit] = useState<Audit | null>(null);
  const [entries, setEntries] = useState(first);
  const worker = useRef<Worker | null>(null);
  const job = useRef(0);
  const listen = useRef<(message: FromProver) => void>(() => {});
  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);

  const ask = useCallback((message: { kind: "prove"; trip: Trip } | { kind: "verify"; proof: Proof }, hear: (message: FromProver) => void) => {
    const mine = ++job.current;
    const terms = { corridor, minMetres: MIN_GREEN_M };
    // Answers to an older question are no longer wanted.
    listen.current = (m) => { if (m.job === mine) hear(m); };
    if (!worker.current) {
      const w = (worker.current = new Worker(new URL("./proof.worker.ts", import.meta.url), { type: "module" }));
      w.onmessage = ({ data }: MessageEvent<FromProver>) => listen.current(data);
      w.onerror = () => { listen.current({ job: job.current, kind: "failed" }); w.terminate(); worker.current = null; };
    }
    worker.current.postMessage((message.kind === "verify" ? { ...message, job: mine, terms }
      : { kind: "prove", job: mine, terms, journey: { region, trip: message.trip.id, day: new Date().toISOString().slice(0, 10), segments: message.trip.segments } }) satisfies ToProver);
  }, [region, corridor]);

  const generate = (trip: Trip) => {
    setWallet({ trip: trip.id, status: "proving" });
    setAudit(null);
    ask({ kind: "prove", trip }, (m) => {
      if (m.kind === "refused") setWallet({ trip: trip.id, status: "refused", reason: m.reason });
      if (m.kind === "failed") setWallet({ trip: trip.id, status: "failed" });
      if (m.kind !== "proof") return;
      setWallet({ trip: trip.id, status: "ready", proof: m.proof, ms: m.ms, bytes: JSON.stringify(m.proof).length });
      setAudit({ proof: m.proof, tampering: null, from: null, checks: [], status: "received", verdict: null, record: "none" });
    });
  };
  const check = (proof: Proof, tampering: Tampering | null, from: string | null) => {
    setAudit({ proof, tampering, from, checks: [], status: "checking", verdict: null, record: "none" });
    ask({ kind: "verify", proof: tampering ? tamper(proof, tampering) : proof }, (m) => {
      if (m.kind === "check") setAudit((a) => a && { ...a, checks: [...a.checks, m.result] });
      if (m.kind === "verdict") setAudit((a) => a && { ...a, status: "done", verdict: m.verdict });
      if (m.kind === "failed") setAudit((a) => a && { ...a, status: "failed" });
    });
  };
  const record = async () => {
    if (!audit) return;
    const sent = audit.tampering ? tamper(audit.proof, audit.tampering) : audit.proof;
    // The answer belongs to this verdict. By the time it comes, another proof may be on the table.
    const settle = (result: Audit["record"]) => setAudit((a) => (a?.verdict === audit.verdict ? { ...a, record: result } : a));
    settle("sending");
    const result = await recordProof(sent).catch((): Recorded => ({ ok: false, why: "FAILED" }));
    settle(result);
    if (result.ok) setEntries((all) => [result.entry, ...(all ?? [])]);
  };
  const reopen = async (entry: Entry) => {
    const proof = await openProof(entry.id).catch(() => null);
    if (proof) check(proof, null, entry.id);
    return proof !== null;
  };
  const clear = () => { job.current++; setWallet(null); setAudit(null); };
  return { wallet, audit, entries, generate, check, record, reopen, clear };
}
export type Proofs = ReturnType<typeof useProofs>;
