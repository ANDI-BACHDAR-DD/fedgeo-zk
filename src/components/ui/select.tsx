"use client";

import { ChevronDown } from "lucide-react";
import { useId } from "react";
import { cn } from "@/lib/utils";

export type Option = { value: string; name: string };
export function Select({ label, value, options, onChange, className }: { label: string; value: string; options: readonly (Option | { group: string; options: readonly Option[] })[]; onChange: (value: string) => void; className?: string }) {
  const id = useId();
  const one = (o: Option) => <option key={o.value} value={o.value} className="bg-raised text-ink">{o.name}</option>;
  return (
    <div className={cn("text-sm", className)}>
      <label htmlFor={id}>{label}</label>
      <div className="relative mt-1">
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-full appearance-none truncate rounded-lg border border-edge bg-white/5 pr-9 pl-3 hover:border-ink">
          {options.map((o) => ("group" in o ? <optgroup key={o.group} label={o.group} className="bg-raised text-muted">{o.options.map(one)}</optgroup> : one(o)))}
        </select>
        <ChevronDown className="pointer-events-none absolute top-3 right-3 size-4 text-muted" aria-hidden />
      </div>
    </div>
  );
}
