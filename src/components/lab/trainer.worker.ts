import { replaceCounts, type Counts } from "@/lib/fed/data";
import { LiveTraining, type LiveRound, type LiveSettings, type Steering } from "@/lib/fed/live";

export type ToTrainer = { kind: "start"; settings: LiveSettings; /** Counts of one's own in place of the synthetic ones. */ counts?: Counts } | { kind: "steer"; to: Steering };
export type FromTrainer = { kind: "client"; client: number } | { kind: "round"; result: LiveRound } | { kind: "done"; ms: number };

const say = (message: FromTrainer) => postMessage(message);
/** A fast machine still shows every round for this long, so that the eye can follow. */
const SHOWN_MS = 350;
let training: LiveTraining | null = null;

addEventListener("message", ({ data }: MessageEvent<ToTrainer>) => {
  if (data.kind === "steer") return training?.steer(data.to);
  const begun = performance.now();
  if (data.counts) replaceCounts(data.settings.region, data.counts);
  training = new LiveTraining(data.settings, (client) => say({ kind: "client", client }));
  const step = () => {
    const from = performance.now();
    const result = training!.next();
    if (!result) return say({ kind: "done", ms: performance.now() - begun });
    say({ kind: "round", result });
    // Back to the event loop after each round, or a change of the settings would never get in.
    setTimeout(step, Math.max(0, SHOWN_MS - (performance.now() - from)));
  };
  step();
});
