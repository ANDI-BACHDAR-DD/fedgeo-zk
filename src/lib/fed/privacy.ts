/** The chance that any record is exposed beyond epsilon. */
export const DELTA = 1e-5;
const ORDERS = [...Array.from({ length: 62 }, (_, i) => i + 2), 72, 96, 128, 192, 256, 512];

const logFactorial = (() => { const table = [0]; return (n: number) => { for (let k = table.length; k <= n; k++) table.push(table[k - 1]! + Math.log(k)); return table[n]!; }; })();
function logSum(values: readonly number[]): number {
  const most = Math.max(...values);
  return most + Math.log(values.reduce((s, v) => s + Math.exp(v - most), 0));
}

/** Rényi divergence of one step of the Gaussian mechanism on a random sample: Mironov, Talwar and Zhang (2019), for whole orders. */
export function renyiStep(q: number, sigma: number, order: number): number {
  if (q >= 1) return order / (2 * sigma * sigma);
  const terms = Array.from({ length: order + 1 }, (_, k) =>
    logFactorial(order) - logFactorial(k) - logFactorial(order - k) + (order - k) * Math.log1p(-q) + k * Math.log(q) + (k * k - k) / (2 * sigma * sigma));
  return logSum(terms) / (order - 1);
}

/** The epsilon spent after a number of steps, each on a Poisson sample with rate q and noise of sigma times the clipping bound. */
export function epsilonOf(q: number, sigma: number, steps: number, delta = DELTA): number {
  return Math.min(...ORDERS.map((a) => steps * renyiStep(q, sigma, a) + Math.log1p(-1 / a) - (Math.log(delta) + Math.log(a)) / (a - 1)));
}

/** The least noise that keeps all steps together within epsilon. */
export function sigmaFor(epsilon: number, q: number, steps: number, delta = DELTA): number {
  let [low, high] = [0.2, 200];
  for (let i = 0; i < 60; i++) {
    const middle = Math.sqrt(low * high);
    if (epsilonOf(q, middle, steps, delta) > epsilon) low = middle; else high = middle;
  }
  return high;
}

/** Scales a vector down to the given length if it is longer, and says how long it was. */
export function clip(g: Float64Array, bound: number): number {
  let length = 0;
  for (const x of g) length += x * x;
  length = Math.sqrt(length);
  if (length > bound) for (let k = 0; k < g.length; k++) g[k]! *= bound / length;
  return length;
}
