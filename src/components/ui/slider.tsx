"use client";

import { useId, type CSSProperties } from "react";

export function Slider({ label, value, min, max, step, format, onChange, tone = "var(--color-global)" }: { label: string; value: number; min: number; max: number; step: number; format: (value: number) => string; onChange: (value: number) => void; tone?: string }) {
  const id = useId();
  return (
    <div style={{ "--tone": tone, "--filled": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}>
      <div className="flex items-baseline justify-between gap-3 text-sm"><label htmlFor={id}>{label}</label><output htmlFor={id} className="num">{format(value)}</output></div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-valuetext={format(value)} className="slider block w-full" />
    </div>
  );
}
