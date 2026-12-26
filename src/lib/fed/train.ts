import type { RegionCode } from "../city/types";
import { normals, random } from "../random";
import { average, coordinateMedian, multiKrum, squaredDistance, type LiveMethod } from "./aggregate";
import { datasetOf, type Dataset } from "./data";
import { gradient, HORIZONS, initialWeights, PARAMETERS, squaredErrors, Tape, type Graph } from "./model";
import { clip, sigmaFor } from "./privacy";

export const ROUNDS = 20;
/** Gradient steps that a client takes between two rounds. */
export const LOCAL_STEPS = 12;
/** Moments in a batch, on average. */
export const BATCH = 48;
export const CLIP = 1;
const RATE = 0.25;
/** How strongly FedProx holds a client near the model it started the round from. */
const PROX = 0.1;
/** Districts of one operator: the number of hostile clients the defence is set up for. */
export const HOSTILE = 3;
/** A hostile operator sends the opposite of what it learned, blown up, with noise on top. */
export const ATTACK = 4;

export type Settings = {
  region: RegionCode; rounds: number; /** Null switches differential privacy off. */ epsilon: number | null; seed: number;
  /** These two are read anew in every round, so they can be changed while a training runs. */
  method: LiveMethod; /** The operator that turns hostile. */ attacker: number | null;
};
export type Round = {
  round: number; rmse: number;
  /** Clients that Multi-Krum left out. */
  rejected: number[];
  /** Krum scores by client. Empty for the other methods. */
  scores: number[];
  /** How far each client moved the weights: the length of its update. */
  lengths: number[];
};

const inside = (graph: Graph): Graph => graph.map((near) => near.filter((x) => !x.crossing));

/** One client's work: gradient steps on its own nodes, each on a fresh random sample, every moment clipped, and noise on the sum. */
class Learner {
  readonly w = new Float64Array(PARAMETERS);
  private readonly one = new Float64Array(PARAMETERS);
  private readonly sum = new Float64Array(PARAMETERS);
  constructor(private readonly data: Dataset, private readonly graph: Graph, private readonly nodes: readonly number[], private readonly tape: Tape, private readonly uniform: () => number, private readonly normal: () => number) {}

  run(from: Float64Array, steps: number, sigma: number, prox: number) {
    this.w.set(from);
    const { train } = this.data;
    const q = BATCH / train.length;
    for (let s = 0; s < steps; s++) {
      this.sum.fill(0);
      for (const t of train) {
        if (this.uniform() >= q) continue;
        this.one.fill(0);
        gradient(this.w, this.data, this.graph, this.nodes, t, this.tape, this.one);
        clip(this.one, CLIP);
        for (let k = 0; k < PARAMETERS; k++) this.sum[k]! += this.one[k]!;
      }
      for (let k = 0; k < PARAMETERS; k++) {
        const g = (this.sum[k]! + (sigma ? sigma * CLIP * this.normal() : 0)) / BATCH + prox * (this.w[k]! - from[k]!);
        this.w[k]! -= RATE * g;
      }
    }
  }
}

const rmse = (parts: readonly { sum: readonly number[]; count: number }[]) => Math.sqrt(parts.reduce((s, p) => s + p.sum.reduce((a, b) => a + b, 0), 0) / parts.reduce((s, p) => s + p.count * HORIZONS.length, 0));

/** The noise that keeps a training of so many rounds within its budget. */
export const noiseFor = (region: RegionCode, epsilon: number | null, rounds: number) => (epsilon === null ? 0 : sigmaFor(epsilon, sampleRate(region), rounds * LOCAL_STEPS));
export const sampleRate = (region: RegionCode) => BATCH / datasetOf(region).train.length;

/** Trains one global model across the nine clients. Yields after each round, so that a page can draw in between. */
export function* federated(settings: Settings, onClient: (client: number) => void = () => {}): Generator<Round, Float64Array> {
  const { region, rounds, epsilon, seed } = settings;
  const data = datasetOf(region);
  const graph = inside(data.graph);
  const tape = new Tape(data.nodes);
  const sigma = noiseFor(region, epsilon, rounds);
  const everyone = Array.from({ length: data.nodes }, (_, i) => i);
  const learners = data.clients.map((c) => { const u = random(seed * 1000 + c.client + 1); return { ...c, learner: new Learner(data, graph, c.nodes, tape, u, normals(u)) }; });
  const noise = normals(random(seed * 1000 + 77));
  const w = initialWeights(normals(random(seed)));
  const still = new Float64Array(PARAMETERS);
  const score = () => rmse([squaredErrors(w, data, graph, everyone, data.test, tape)]);
  yield { round: 0, rmse: score(), rejected: [], scores: [], lengths: [] };
  for (let round = 1; round <= rounds; round++) {
    const { method, attacker } = settings;
    const updates = learners.map(({ client, learner, silo }) => {
      learner.run(w, LOCAL_STEPS, sigma, method === "FED_PROX" ? PROX : 0);
      onClient(client);
      return silo === attacker ? learner.w.map((x, k) => -ATTACK * (x - w[k]!) + 0.05 * noise()) : learner.w.map((x, k) => x - w[k]!);
    });
    const krum = method === "MULTI_KRUM" ? multiKrum(updates, HOSTILE) : null;
    const update = krum?.update ?? (method === "MEDIAN" ? coordinateMedian(updates) : average(updates));
    for (let k = 0; k < PARAMETERS; k++) w[k]! += update[k]!;
    yield { round, rmse: score(), rejected: krum?.rejected ?? [], scores: krum?.scores ?? [], lengths: updates.map((u) => Math.sqrt(squaredDistance(u, still))) };
  }
  return w;
}

/** The two ends of the scale, both without privacy noise: every operator alone, and one place that has all the data and all links. */
export function* referenceRun(region: RegionCode, kind: "LOCAL" | "CENTRAL", rounds: number, seed: number): Generator<number, Float64Array[]> {
  const data = datasetOf(region);
  const tape = new Tape(data.nodes);
  const graph = kind === "LOCAL" ? inside(data.graph) : data.graph;
  const start = initialWeights(normals(random(seed)));
  const groups = kind === "LOCAL" ? [0, 1, 2].map((silo) => data.clients.filter((c) => c.silo === silo).flatMap((c) => c.nodes)) : [data.clients.flatMap((c) => c.nodes)];
  const learners = groups.map((nodes, i) => { const u = random(seed * 1000 + 500 + i); return { nodes, w: start.slice(), learner: new Learner(data, graph, nodes, tape, u, normals(u)) }; });
  const score = () => rmse(learners.map((l) => squaredErrors(l.w, data, graph, l.nodes, data.test, tape)));
  yield score();
  for (let round = 1; round <= rounds; round++) {
    for (const l of learners) { l.learner.run(l.w, LOCAL_STEPS, 0, 0); l.w.set(l.learner.w); }
    yield score();
  }
  return learners.map((l) => l.w);
}

/** The whole run at once. */
export function reference(region: RegionCode, kind: "LOCAL" | "CENTRAL", rounds: number, seed: number): { rmse: number[]; weights: Float64Array[] } {
  const run = referenceRun(region, kind, rounds, seed);
  const history: number[] = [];
  for (;;) {
    const next = run.next();
    if (next.done) return { rmse: history, weights: next.value };
    history.push(next.value);
  }
}
