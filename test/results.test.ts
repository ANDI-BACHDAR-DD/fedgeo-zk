import { describe, expect, it } from "vitest";
import { buildLab } from "@/lib/demo/dataset";
import type { LiveRound, LiveSettings } from "@/lib/fed/live";
import { documentOf, escaped, tablesOf } from "@/lib/latex";
import { draftOf, draftSchema, nameOf, roundsOf, type SavedRun } from "@/lib/runs";

const settings: LiveSettings = { region: "ZRH", method: "FED_AVG", rounds: 6, epsilon: 4, attacked: false, seed: 7 };
/** One letter for each round: a FedAvg, k Multi-Krum. Capitals are poisoned. */
const rounds = (plan: string): LiveRound[] => ["a", ...plan].map((c, round) => ({
  round, rmse: (90 - round) / 100, local: 0.8, oracle: 0.75, spent: round / 2, method: c.toLowerCase() === "k" ? "MULTI_KRUM" : "FED_AVG", attacked: c !== c.toLowerCase(), rejected: c.toLowerCase() === "k" ? [6, 7, 8] : [], scores: [], lengths: [],
}));

describe("a saved training", () => {
  it("comes back round by round as it was", () => {
    const made = rounds("aAAKKk");
    const draft = draftSchema.parse(draftOf(settings, made));
    expect(roundsOf(draft)).toEqual(made);
  });
  it("is named after what happened in it", () => {
    const name = (plan: string) => nameOf(draftOf(settings, rounds(plan)).history);
    expect(name("aaaaaa")).toBe("FedAvg");
    expect(name("AAAAAA")).toBe("FedAvg, poisoned");
    expect(name("aAAKKK")).toBe("FedAvg, then Multi-Krum, poisoned from round 2");
    expect(name("aAAkkk")).toBe("FedAvg, then Multi-Krum, poisoned in rounds 2 to 3");
    expect(name("akakak")).toBe("FedAvg, changed 5 times, then Multi-Krum");
  });
  it("is refused with rounds missing, out of order or without an error", () => {
    const { history, ...rest } = draftOf(settings, rounds("aaaaaa"));
    expect(draftSchema.safeParse({ ...rest, history }).success).toBe(true);
    expect(draftSchema.safeParse({ ...rest, history: history.slice(1) }).success).toBe(false);
    expect(draftSchema.safeParse({ ...rest, history: [...history].reverse() }).success).toBe(false);
    expect(draftSchema.safeParse({ ...rest, history: history.map((p) => ({ ...p, fedAvgRmse: undefined })) }).success).toBe(false);
    expect(draftSchema.safeParse({ ...rest, history: history.map((p) => ({ ...p, fedAvgRmse: Infinity })) }).success).toBe(false);
  });
});

describe("the LaTeX export", () => {
  const { history } = draftOf(settings, rounds("aaaaaa"));
  const run: SavedRun = { id: "", name: "100% & \\input{x}_1", method: "FED_AVG", rounds: 6, epsilon: 4, attacked: false, quarantined: null, rmse: 0.84, localRmse: 0.8, oracleRmse: 0.75, bandwidthSavedPct: 90, history, seed: 7, at: "" };
  it("lets no name act as a command", () => {
    expect(escaped("a_b & 5% {x} $y$ #1 ~ ^ \\input")).toBe("a\\_b \\& 5\\% \\{x\\} \\$y\\$ \\#1 \\textasciitilde{} \\textasciicircum{} \\textbackslash{}input");
    expect(tablesOf({ lab: buildLab("ZRH"), runs: [run] })).toContain("100\\% \\& \\textbackslash{}input\\{x\\}\\_1");
  });
  it.each(["ZRH", "JOG"] as const)("closes every environment, fills every column and holds the numbers of %s", (code) => {
    const lab = buildLab(code);
    const text = documentOf({ lab, runs: [run] });
    for (const name of ["table", "tabular", "document", "equation"]) expect(text.split(`\\begin{${name}}`).length).toBe(text.split(`\\end{${name}}`).length);
    for (const part of text.split("\\begin{tabular}").slice(1)) {
      const body = part.slice(part.indexOf("\\toprule"), part.indexOf("\\end{tabular}"));
      const widths = body.split("\n").filter((l) => l.endsWith("\\\\")).map((l) => l.split(/(?<!\\)&/).length);
      expect(new Set(widths).size).toBe(1);
    }
    expect(text).not.toMatch(/undefined|NaN|\[object/);
    expect(text).toContain(lab.runs.find((r) => r.method === "MULTI_KRUM")!.rmse.toFixed(3));
    for (const [, label] of text.matchAll(/\\ref\{([^}]+)\}/g)) expect(text).toContain(`\\label{${label}}`);
  });
});
