export const METHODS = ["FED_AVG", "FED_PROX", "MULTI_KRUM"] as const;
export type Method = (typeof METHODS)[number];

export function average(updates: readonly Float64Array[]): Float64Array {
  const out = new Float64Array(updates[0]!.length);
  for (const u of updates) for (let k = 0; k < out.length; k++) out[k]! += u[k]! / updates.length;
  return out;
}

export function squaredDistance(a: Float64Array, b: Float64Array): number {
  let s = 0;
  for (let k = 0; k < a.length; k++) s += (a[k]! - b[k]!) ** 2;
  return s;
}

/**
 * Multi-Krum after Blanchard et al. (2017). Every update is scored by the squared distances to its n - f - 2 nearest others, and the
 * n - f updates with the lowest scores are averaged. It holds against f hostile clients as long as 2f + 2 < n.
 */
export function multiKrum(updates: readonly Float64Array[], hostile: number): { update: Float64Array; scores: number[]; rejected: number[] } {
  const n = updates.length;
  if (2 * hostile + 2 >= n) throw new Error(`Multi-Krum with ${n} clients cannot stand ${hostile} hostile ones`);
  const scores = updates.map((a, i) => updates.flatMap((b, j) => (i === j ? [] : [squaredDistance(a, b)])).sort((x, y) => x - y).slice(0, n - hostile - 2).reduce((s, x) => s + x, 0));
  // A client that sends no usable numbers is as far away as can be.
  const rank = scores.map((s, i) => ({ s: Number.isFinite(s) ? s : Infinity, i })).sort((a, b) => a.s - b.s);
  const kept = rank.slice(0, n - hostile).map((r) => r.i);
  return { update: average(kept.map((i) => updates[i]!)), scores, rejected: rank.slice(n - hostile).map((r) => r.i).sort((a, b) => a - b) };
}
