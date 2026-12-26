import { NoProof, prove, type Journey } from "@/lib/zk/prove";
import type { CheckResult, Proof, Verdict } from "@/lib/zk/types";
import { verify, type Terms } from "@/lib/zk/verify";

export type ToProver = { kind: "prove"; job: number; journey: Journey; terms: Terms } | { kind: "verify"; job: number; proof: unknown; terms: Terms };
export type FromProver = { job: number } & (
  | { kind: "proof"; proof: Proof; ms: number } | { kind: "refused"; reason: string }
  | { kind: "check"; result: CheckResult } | { kind: "verdict"; verdict: Verdict } | { kind: "failed" });

const say = (message: FromProver) => postMessage(message);

addEventListener("message", async ({ data }: MessageEvent<ToProver>) => {
  const { job, terms } = data;
  try {
    if (data.kind === "prove") {
      const begun = performance.now();
      const proof = await prove(data.journey, terms.corridor, terms.minMetres);
      return say({ job, kind: "proof", proof, ms: performance.now() - begun });
    }
    say({ job, kind: "verdict", verdict: await verify(data.proof, terms, (result) => say({ job, kind: "check", result })) });
  } catch (error) {
    say(error instanceof NoProof ? { job, kind: "refused", reason: error.message } : { job, kind: "failed" });
  }
});
