"use client";

import { ArrowRight, Check, Copy, EyeOff, LoaderCircle, LockKeyhole, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MIN_GREEN_M, MODE_NAMES, type Trip } from "@/lib/green/rules";
import { cn, formatNumber } from "@/lib/utils";
import type { Proofs } from "./use-proofs";

const km = (m: number, digits = 1) => `${formatNumber(m / 1000, digits)} km`;

export function WalletPanel({ trips, trip, onTrip, proofs, onHandOver }: { trips: readonly Trip[]; trip: Trip; onTrip: (id: string) => void; proofs: Proofs; onHandOver: () => void }) {
  const wallet = proofs.wallet?.trip === trip.id ? proofs.wallet : null;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (wallet?.status !== "ready") return;
    try { await navigator.clipboard.writeText(JSON.stringify(wallet.proof, null, 2)); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* The text is on the page and can be selected. */ }
  };
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl">Commuter’s wallet</h2>
        <p className="mt-1.5 text-sm text-muted">Everything in this panel stays on the phone. On the map, violet hexagons count, grey ones lie outside the corridor, red ones were driven.</p>
      </div>
      <ul className="-mx-2 space-y-0.5">
        {trips.map((t) => (
          <li key={t.id}>
            <button type="button" aria-pressed={t.id === trip.id} onClick={() => onTrip(t.id)} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors", t.id === trip.id ? "bg-white/12" : "hover:bg-white/6")}>
              <span className="flex-1"><span className="block font-medium">{t.from} to {t.to}</span><span className="num block text-sm text-muted">{t.id}, {t.leaves}</span></span>
              <span className="num">{km(t.meters)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div>
        <ol className="flex gap-1" aria-label="Legs of the trip">
          {trip.legs.map((l, i) => <li key={i} className="min-w-14" style={{ flexGrow: l.meters }}><span className={cn("block h-1.5 rounded-full", l.mode === "CAR" || l.mode === "MOTORCYCLE" ? "bg-alert" : "bg-micro")} /><span className="mt-1.5 block text-sm">{MODE_NAMES[l.mode]}</span><span className="num block text-xs text-muted">{l.meters < 1000 ? `${Math.round(l.meters)} m` : km(l.meters)}</span></li>)}
        </ol>
        <dl className="mt-3 divide-y text-sm">
          {([["Low-emission, in the corridor", km(trip.greenMeters, 2)], ["Hexagons of the route", String(trip.cells.length)], ["CO₂ saved against a car", `${formatNumber(trip.savedKg, 2)} kg`]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-muted">{k}</dt><dd className="num">{v}</dd></div>)}
        </dl>
      </div>
      <Button className="w-full" disabled={wallet?.status === "proving"} onClick={() => proofs.generate(trip)}>
        {wallet?.status === "proving" ? <LoaderCircle className="animate-spin" aria-hidden /> : <LockKeyhole aria-hidden />}{wallet?.status === "proving" ? "Generating" : wallet?.status === "ready" ? "Generate again" : "Generate zero-knowledge proof"}
      </Button>
      <div aria-live="polite">
        {wallet?.status === "refused" && <p className="flex gap-2.5 rounded-xl bg-alert/12 px-3.5 py-3 text-sm"><X className="mt-0.5 size-4 shrink-0 text-alert" aria-hidden />{wallet.reason}</p>}
        {wallet?.status === "failed" && <p className="rounded-xl bg-alert/12 px-3.5 py-3 text-sm">The proof could not be made in this browser. Try again.</p>}
        {wallet?.status === "ready" && (
          <div className="space-y-4">
            <p className="flex gap-2.5 rounded-xl bg-micro/12 px-3.5 py-3 text-sm"><Check className="mt-0.5 size-4 shrink-0 text-micro" aria-hidden /><span>Proof made in {formatNumber(wallet.ms / 1000, 2)} seconds, <span className="num">{formatNumber(wallet.bytes / 1000)} kB</span>. The auditor has it.</span></p>
            <Button variant="outline" className="w-full lg:hidden" onClick={onHandOver}>Go to the auditor<ArrowRight aria-hidden /></Button>
            <details className="group text-sm">
              <summary className="flex items-center justify-between text-muted hover:text-ink">See exactly what leaves the phone<span aria-hidden className="transition-transform group-open:rotate-90">›</span></summary>
              <div className="relative mt-3">
                <pre tabIndex={0} className="num quiet-scroll max-h-64 overflow-auto rounded-xl bg-black/40 p-3.5 text-xs leading-relaxed text-muted">{brief(wallet.proof)}</pre>
                <Button variant="outline" size="sm" className="mt-2" onClick={copy}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />}{copied ? "Copied" : "Copy the full proof"}</Button>
              </div>
            </details>
          </div>
        )}
      </div>
      <p className="flex gap-2.5 text-sm text-muted"><EyeOff className="mt-0.5 size-4 shrink-0" aria-hidden />Not in the proof: the route, start and end, the hexagons, the exact distance and which modes were used. It says that {MIN_GREEN_M / 1000} km were reached. The commuters are invented.</p>
    </div>
  );
}

/** The proof with its long strings cut and only the first of the sixteen leaves. */
function brief(proof: object) {
  const cut = JSON.stringify(proof, (_, v: unknown) => (typeof v === "string" && v.length > 40 ? `${v.slice(0, 20)}… (${v.length} characters)` : v), 2);
  const shown = JSON.parse(cut) as { opened: unknown[] };
  const more = shown.opened.length - 1;
  return JSON.stringify({ ...shown, opened: [shown.opened[0], `… ${more} more like it`] }, null, 2);
}
