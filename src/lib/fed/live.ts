import type { RegionCode } from "../city/types";
import type { LiveMethod } from "./aggregate";
import { epsilonOf } from "./privacy";
import { federated, LOCAL_STEPS, noiseFor, referenceRun, sampleRate, type Round, type Settings } from "./train";

export type LiveSettings = { region: RegionCode; method: LiveMethod; rounds: number; epsilon: number; attacked: boolean; seed: number };
/** What can be changed while a training runs. It takes effect with the next round. */
export type Steering = Pick<LiveSettings, "method" | "attacked">;
export type LiveRound = Round & { local: number; oracle: number; /** Privacy budget used up so far. */ spent: number } & Steering;

/** The operator that a poisoning takes over: the road sensors. */
export const HOSTILE_SILO = 2;

/** Three trainings side by side, one round at a time: the federated one, each operator alone, and all data in one place. */
export class LiveTraining {
  private readonly settings: Settings;
  private readonly runs;
  private readonly sigma: number;
  private readonly rate: number;
  constructor(private readonly start: LiveSettings, onClient: (client: number) => void) {
    const { region, method, rounds, epsilon, attacked, seed } = start;
    this.settings = { region, method, rounds, epsilon, seed, attacker: attacked ? HOSTILE_SILO : null };
    this.sigma = noiseFor(region, epsilon, rounds);
    this.rate = sampleRate(region);
    this.runs = { shared: federated(this.settings, onClient), local: referenceRun(region, "LOCAL", rounds, seed), oracle: referenceRun(region, "CENTRAL", rounds, seed) };
  }
  steer({ method, attacked }: Steering) {
    this.settings.method = method;
    this.settings.attacker = attacked ? HOSTILE_SILO : null;
  }
  /** The next round, or null after the last. Round 0 is the untrained model. */
  next(): LiveRound | null {
    const used: Steering = { method: this.settings.method, attacked: this.settings.attacker !== null };
    const shared = this.runs.shared.next();
    const local = this.runs.local.next();
    const oracle = this.runs.oracle.next();
    if (shared.done || local.done || oracle.done) return null;
    const { round } = shared.value;
    return { ...shared.value, ...used, local: local.value, oracle: oracle.value, spent: round === 0 ? 0 : Math.min(this.start.epsilon, epsilonOf(this.rate, this.sigma, round * LOCAL_STEPS)) };
  }
}
