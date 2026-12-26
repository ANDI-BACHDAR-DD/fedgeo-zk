import type { Dataset } from "./data";

/** Steps ahead that are forecast: 15, 30 and 60 minutes. */
export const HORIZONS = [1, 2, 4] as const;
export const LAGS = 6;
/** The last six steps, the time of day as an angle, weekend, and the operator's kind. */
export const FEATURES = LAGS + 6;
const D = 12;
const H = HORIZONS.length;
const LEAK = 0.2;

export type Neighbour = { to: number; near: number; crossing: boolean };
export type Graph = Neighbour[][];

/**
 * The network. One attention head per horizon decides how much each neighbour counts for that forecast.
 *   h_i = tanh(W1 x_i + b1)
 *   s_ij = LeakyReLU(p_q · h_i + r_q · h_j + c_q near_ij + e_q cross_ij),  a_ij = softmax_j(s_ij)
 *   u_i = tanh(W3 h_i + sum_j a_ij V_ij h_j + b3),  V_ij = W2 within an operator and W5 between two
 * Two matrices, because the same delay empties the next platform and the bike dock beside it: one effect is positive, one negative.
 *   y_iq = w_q · u_i + b_q + g_q · (last six steps of i)
 * All weights lie in one flat vector, which is what federated clients exchange.
 */
const LAYOUT = (() => {
  let at = 0;
  const take = (size: number) => { const start = at; at += size; return start; };
  return { w1: take(D * FEATURES), b1: take(D), p: take(H * D), r: take(H * D), c: take(H), e: take(H), w2: take(D * D), w5: take(D * D), w3: take(D * D), b3: take(D), w4: take(H * D), b4: take(H), g: take(H * LAGS), size: at };
})();
export const PARAMETERS = LAYOUT.size;

export function initialWeights(normal: () => number): Float64Array {
  const w = new Float64Array(PARAMETERS);
  const fill = (start: number, size: number, scale: number) => { for (let k = 0; k < size; k++) w[start + k] = scale * normal(); };
  fill(LAYOUT.w1, D * FEATURES, 1 / Math.sqrt(FEATURES));
  fill(LAYOUT.p, 2 * H * D, 0.1);
  fill(LAYOUT.w2, D * D, 1 / Math.sqrt(D));
  fill(LAYOUT.w5, D * D, 1 / Math.sqrt(D));
  fill(LAYOUT.w3, D * D, 1 / Math.sqrt(D));
  fill(LAYOUT.w4, H * D, 0.1);
  return w;
}

/** Room for one pass, so that nothing is allocated while training. */
export class Tape {
  readonly h: Float64Array; readonly v: Float64Array; readonly x: Float64Array; readonly dx: Float64Array; readonly dh: Float64Array; readonly dv: Float64Array; readonly ready: Uint8Array;
  readonly u = new Float64Array(D); readonly du = new Float64Array(D); readonly score = new Float64Array(64); readonly pull = new Float64Array(64); readonly gain = new Float64Array(64);
  readonly touched: number[] = [];
  constructor(nodes: number) {
    this.h = new Float64Array(nodes * D); this.v = new Float64Array(nodes * D); this.x = new Float64Array(nodes * D); this.dx = new Float64Array(nodes * D); this.dh = new Float64Array(nodes * D); this.dv = new Float64Array(nodes * D); this.ready = new Uint8Array(nodes);
  }
}

function encode(w: Float64Array, data: Dataset, tape: Tape, t: number, i: number) {
  if (tape.ready[i]) return;
  tape.ready[i] = 1;
  tape.touched.push(i);
  const x = (t * data.nodes + i) * FEATURES;
  for (let a = 0; a < D; a++) {
    let s = w[LAYOUT.b1 + a]!;
    for (let k = 0; k < FEATURES; k++) s += w[LAYOUT.w1 + a * FEATURES + k]! * data.features[x + k]!;
    tape.h[i * D + a] = Math.tanh(s);
  }
  for (let a = 0; a < D; a++) {
    let [s, across] = [0, 0];
    for (let k = 0; k < D; k++) { s += w[LAYOUT.w2 + a * D + k]! * tape.h[i * D + k]!; across += w[LAYOUT.w5 + a * D + k]! * tape.h[i * D + k]!; }
    tape.v[i * D + a] = s;
    tape.x[i * D + a] = across;
    tape.dx[i * D + a] = 0;
    tape.dh[i * D + a] = 0;
    tape.dv[i * D + a] = 0;
  }
}

/** Attention of node i for one horizon into tape.score, and u_i into tape.u. Returns the forecast. */
function forecast(w: Float64Array, data: Dataset, tape: Tape, neighbours: readonly Neighbour[], t: number, i: number, q: number): number {
  const { h, v, x: across, u, score } = tape;
  let own = 0;
  for (let a = 0; a < D; a++) own += w[LAYOUT.p + q * D + a]! * h[i * D + a]!;
  let most = -Infinity;
  neighbours.forEach(({ to, near, crossing }, k) => {
    let s = own + w[LAYOUT.c + q]! * near + (crossing ? w[LAYOUT.e + q]! : 0);
    for (let a = 0; a < D; a++) s += w[LAYOUT.r + q * D + a]! * h[to * D + a]!;
    tape.pull[k] = s;
    score[k] = s > 0 ? s : LEAK * s;
    most = Math.max(most, score[k]!);
  });
  let sum = 0;
  for (let k = 0; k < neighbours.length; k++) sum += score[k] = Math.exp(score[k]! - most);
  for (let k = 0; k < neighbours.length; k++) score[k]! /= sum;

  let y = w[LAYOUT.b4 + q]!;
  for (let a = 0; a < D; a++) {
    let s = w[LAYOUT.b3 + a]!;
    for (let k = 0; k < D; k++) s += w[LAYOUT.w3 + a * D + k]! * h[i * D + k]!;
    for (let k = 0; k < neighbours.length; k++) s += score[k]! * (neighbours[k]!.crossing ? across : v)[neighbours[k]!.to * D + a]!;
    u[a] = Math.tanh(s);
    y += w[LAYOUT.w4 + q * D + a]! * u[a]!;
  }
  const at = (t * data.nodes + i) * FEATURES;
  for (let l = 0; l < LAGS; l++) y += w[LAYOUT.g + q * LAGS + l]! * data.features[at + l]!;
  return y;
}

const release = (tape: Tape) => { for (const i of tape.touched) tape.ready[i] = 0; tape.touched.length = 0; };

/** Adds the gradient of the mean squared error of one moment t, over the given nodes and all horizons, to `out`. Returns the error. */
export function gradient(w: Float64Array, data: Dataset, graph: Graph, nodes: readonly number[], t: number, tape: Tape, out: Float64Array): number {
  const { h, v, x: across, dh, dv, dx, u, du, score, pull } = tape;
  const share = 1 / (nodes.length * H);
  let loss = 0;
  for (const i of nodes) { encode(w, data, tape, t, i); for (const { to } of graph[i]!) encode(w, data, tape, t, to); }
  for (const i of nodes) for (let q = 0; q < H; q++) {
    const near = graph[i]!;
    const miss = forecast(w, data, tape, near, t, i, q) - data.deviation[(t + HORIZONS[q]!) * data.nodes + i]!;
    loss += share * miss * miss;
    const dy = 2 * share * miss;
    out[LAYOUT.b4 + q]! += dy;
    const x = (t * data.nodes + i) * FEATURES;
    for (let l = 0; l < LAGS; l++) out[LAYOUT.g + q * LAGS + l]! += dy * data.features[x + l]!;
    for (let a = 0; a < D; a++) {
      const at = LAYOUT.w4 + q * D + a;
      out[at]! += dy * u[a]!;
      du[a] = dy * w[at]! * (1 - u[a]! * u[a]!);
      out[LAYOUT.b3 + a]! += du[a]!;
      for (let k = 0; k < D; k++) {
        out[LAYOUT.w3 + a * D + k]! += du[a]! * h[i * D + k]!;
        dh[i * D + k]! += du[a]! * w[LAYOUT.w3 + a * D + k]!;
      }
    }
    // Back through the attention: first how much each neighbour's share matters, then how the softmax ties the shares together.
    let mean = 0;
    const gain = tape.gain;
    for (let k = 0; k < near.length; k++) {
      const { to, crossing } = near[k]!;
      const [value, back] = crossing ? [across, dx] : [v, dv];
      let g = 0;
      for (let a = 0; a < D; a++) { g += du[a]! * value[to * D + a]!; back[to * D + a]! += score[k]! * du[a]!; }
      gain[k] = g;
      mean += score[k]! * g;
    }
    for (let k = 0; k < near.length; k++) {
      const ds = score[k]! * (gain[k]! - mean) * (pull[k]! > 0 ? 1 : LEAK);
      const to = near[k]!.to;
      out[LAYOUT.c + q]! += ds * near[k]!.near;
      if (near[k]!.crossing) out[LAYOUT.e + q]! += ds;
      for (let a = 0; a < D; a++) {
        out[LAYOUT.p + q * D + a]! += ds * h[i * D + a]!;
        out[LAYOUT.r + q * D + a]! += ds * h[to * D + a]!;
        dh[i * D + a]! += ds * w[LAYOUT.p + q * D + a]!;
        dh[to * D + a]! += ds * w[LAYOUT.r + q * D + a]!;
      }
    }
  }
  for (const i of tape.touched) {
    for (const [d, matrix] of [[dv, LAYOUT.w2], [dx, LAYOUT.w5]] as const) for (let a = 0; a < D; a++) {
      const g = d[i * D + a]!;
      if (g === 0) continue;
      for (let k = 0; k < D; k++) { out[matrix + a * D + k]! += g * h[i * D + k]!; dh[i * D + k]! += g * w[matrix + a * D + k]!; }
    }
    const x = (t * data.nodes + i) * FEATURES;
    for (let a = 0; a < D; a++) {
      const g = dh[i * D + a]! * (1 - h[i * D + a]! ** 2);
      out[LAYOUT.b1 + a]! += g;
      for (let k = 0; k < FEATURES; k++) out[LAYOUT.w1 + a * FEATURES + k]! += g * data.features[x + k]!;
    }
  }
  release(tape);
  return loss;
}

/** Sum of squared errors by horizon over the given moments, in standard deviations of each node. */
export function squaredErrors(w: Float64Array, data: Dataset, graph: Graph, nodes: readonly number[], steps: readonly number[], tape: Tape): { sum: number[]; count: number } {
  const sum = HORIZONS.map(() => 0);
  for (const t of steps) {
    for (const i of nodes) { encode(w, data, tape, t, i); for (const { to } of graph[i]!) encode(w, data, tape, t, to); }
    for (const i of nodes) for (let q = 0; q < H; q++) sum[q]! += (forecast(w, data, tape, graph[i]!, t, i, q) - data.deviation[(t + HORIZONS[q]!) * data.nodes + i]!) ** 2;
    release(tape);
  }
  return { sum, count: steps.length * nodes.length };
}

/** Forecasts of every node for the given moments, in its standard deviations: [moment][node][horizon], flat. */
export function predict(w: Float64Array, data: Dataset, graph: Graph, steps: readonly number[]): Float64Array {
  const tape = new Tape(data.nodes);
  const out = new Float64Array(steps.length * data.nodes * H);
  steps.forEach((t, s) => {
    for (let i = 0; i < data.nodes; i++) encode(w, data, tape, t, i);
    for (let i = 0; i < data.nodes; i++) for (let q = 0; q < H; q++) out[(s * data.nodes + i) * H + q] = forecast(w, data, tape, graph[i]!, t, i, q);
    release(tape);
  });
  return out;
}

/** Mean attention of each node on its neighbours, by horizon: [node][neighbour][horizon]. */
export function meanAttention(w: Float64Array, data: Dataset, graph: Graph, steps: readonly number[]): number[][][] {
  const tape = new Tape(data.nodes);
  const out = graph.map((near) => near.map(() => HORIZONS.map(() => 0)));
  for (const t of steps) {
    for (let i = 0; i < data.nodes; i++) encode(w, data, tape, t, i);
    for (let i = 0; i < data.nodes; i++) for (let q = 0; q < H; q++) {
      forecast(w, data, tape, graph[i]!, t, i, q);
      graph[i]!.forEach((_, k) => { out[i]![k]![q]! += tape.score[k]! / steps.length; });
    }
    release(tape);
  }
  return out;
}

/**
 * What a neighbour's trouble does to a forecast: the change of node i's forecast, in its standard deviations, when neighbour j ran one
 * standard deviation below its usual level for the last half hour. [node][neighbour][horizon]. Attention only says where the model
 * looks. This says what follows from it, and in which direction.
 */
export function meanEffect(w: Float64Array, data: Dataset, graph: Graph, steps: readonly number[]): number[][][] {
  const tape = new Tape(data.nodes);
  const read = (t: number, i: number, near: readonly Neighbour[]) => {
    encode(w, data, tape, t, i);
    for (const { to } of near) encode(w, data, tape, t, to);
    const y = HORIZONS.map((_, q) => forecast(w, data, tape, near, t, i, q));
    release(tape);
    return y;
  };
  return graph.map((near, i) => near.map(({ to }) => {
    const out = HORIZONS.map(() => 0);
    for (const t of steps) {
      const at = (t * data.nodes + to) * FEATURES;
      const before = read(t, i, near);
      for (let l = 0; l < 2; l++) data.features[at + l]! -= 1;
      const after = read(t, i, near);
      for (let l = 0; l < 2; l++) data.features[at + l]! += 1;
      after.forEach((y, q) => { out[q]! += (y - before[q]!) / steps.length; });
    }
    return out;
  }));
}
