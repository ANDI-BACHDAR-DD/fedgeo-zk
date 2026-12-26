import { writeFileSync } from "node:fs";
import { SEEDS } from "@/lib/benchmark/run";
import { REGIONS } from "@/lib/city/types";
import { reference, ROUNDS } from "@/lib/fed/train";

// The five models that saw all data, as the spillover explorer uses them: 32-bit numbers in base64. Run it after `npm run benchmarks`.
const pack = (w: Float64Array) => Buffer.from(Float32Array.from(w).buffer).toString("base64");
const out = Object.fromEntries(REGIONS.map((code) => [code, SEEDS.map((seed) => pack(reference(code, "CENTRAL", ROUNDS, seed).weights[0]!))]));
writeFileSync(new URL("../src/lib/benchmark/reference-weights.json", import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
