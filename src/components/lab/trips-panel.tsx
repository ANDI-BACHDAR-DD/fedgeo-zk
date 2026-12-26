"use client";

import { Check, X } from "lucide-react";
import { MODE_NAMES, MIN_GREEN_M, greenEnough, type Trip } from "@/lib/green/rules";
import { cn, formatNumber } from "@/lib/utils";

const km = (m: number, digits = 1) => `${formatNumber(m / 1000, digits)} km`;

export function TripsPanel({ trips, trip, onTrip, corridor }: { trips: readonly Trip[]; trip: Trip; onTrip: (id: string) => void; corridor: number }) {
  const enough = greenEnough(trip);
  return (
    <div className="space-y-5">
      <ul className="space-y-1.5">
        {trips.map((t) => (
          <li key={t.id}>
            <button type="button" aria-pressed={t.id === trip.id} onClick={() => onTrip(t.id)} className={cn("flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors", t.id === trip.id ? "bg-white/12" : "hover:bg-white/6")}>
              <span className="flex-1"><span className="block font-medium">{t.from} to {t.to}</span><span className="num block text-sm text-muted">{t.id}, {t.leaves}</span></span>
              <span className="num">{km(t.meters)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div>
        <h2 className="text-lg">{trip.from} to {trip.to}</h2>
        <ol className="mt-3 flex gap-1" aria-label="Legs of the trip">
          {trip.legs.map((l, i) => <li key={i} className="min-w-14" style={{ flexGrow: l.meters }}><span className={cn("block h-1.5 rounded-full", l.mode === "CAR" || l.mode === "MOTORCYCLE" ? "bg-alert" : "bg-micro")} /><span className="mt-1.5 block text-sm">{MODE_NAMES[l.mode]}</span><span className="num block text-xs text-muted">{l.meters < 1000 ? `${Math.round(l.meters)} m` : km(l.meters)}</span></li>)}
        </ol>
        <dl className="mt-4 divide-y text-sm">
          {([["Low-emission distance in the corridor", km(trip.greenMeters)], ["Hexagons of the route", String(trip.cells.length)], ["CO₂ saved against a car", `${formatNumber(trip.savedKg, 2)} kg`]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-muted">{k}</dt><dd className="num">{v}</dd></div>)}
        </dl>
        <p className={cn("mt-3 flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm", enough ? "bg-micro/12" : "bg-alert/12")}>
          {enough ? <Check className="mt-0.5 size-4 shrink-0 text-micro" aria-hidden /> : <X className="mt-0.5 size-4 shrink-0 text-alert" aria-hidden />}
          <span>{enough ? `Enough for a credit: more than ${MIN_GREEN_M / 1000} km by low-emission modes inside the corridor.` : `No credit: ${km(trip.greenMeters)} of the ${MIN_GREEN_M / 1000} km that are needed.`}</span>
        </p>
      </div>
      <p className="text-sm text-muted">Green hexagons are the public corridor, {corridor} cells of about 0.7 km². Violet ones are where this commuter went. That is exactly what a verifier must not learn, so the database refuses any proof with coordinates or cell numbers in it. The commuters are invented.</p>
    </div>
  );
}
