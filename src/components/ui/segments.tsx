"use client";

import { motion } from "framer-motion";
import { useId } from "react";
import { SPRING } from "@/components/lab/motion";
import { cn } from "@/lib/utils";

/** One choice out of a few, all of them visible. The pill slides to the chosen one. */
export function Segments<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: readonly { value: T; name: string }[]; onChange: (value: T) => void; className?: string }) {
  const id = useId();
  return (
    <div role="group" aria-label={label} className={cn("flex rounded-full bg-white/6 p-1", className)}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} className={cn("relative h-8 flex-1 rounded-full px-3.5 text-sm font-medium whitespace-nowrap transition-colors", o.value === value ? "text-ink" : "text-muted hover:text-ink")}>
          {o.value === value && <motion.span layoutId={id} transition={SPRING} className="absolute inset-0 rounded-full bg-white/14 shadow-[inset_0_1px_0_rgb(255_255_255/0.16)]" />}
          <span className="relative">{o.name}</span>
        </button>
      ))}
    </div>
  );
}
