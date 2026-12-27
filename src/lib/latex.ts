import { AUTHOR } from "./author";
import type { Modality } from "./city/types";
import type { Lab, LabNode } from "./lab-types";
import { SIMPLE_RMSE } from "./benchmark/simple";
import { METHOD_NAMES } from "./names";
import type { SavedRun } from "./runs";
import { AHEAD } from "./spillover-types";

const SPECIAL: Record<string, string> = { "\\": "\\textbackslash{}", "&": "\\&", "%": "\\%", $: "\\$", "#": "\\#", _: "\\_", "{": "\\{", "}": "\\}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}" };
/** Names come from the database and from maps, so nothing in them may act as a command. */
export const escaped = (text: string) => text.replace(/[\\&%$#_{}~^]/g, (c) => SPECIAL[c]!);

const error = (x: number) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : (Math.round(Number((x * 1000).toFixed(6))) / 1000).toFixed(3));
const SHORT: Record<Modality, string> = { RAIL: "rail", MICROMOBILITY: "bikes", ROAD_SENSOR: "road" };
const signed = (x: number) => `$${x < 0 ? "-" : "+"}${Math.abs(x).toFixed(3)}$`;
const mb = (bytes: number) => (bytes / 1e6).toFixed(bytes < 1e5 ? 3 : 2);
const rows = (list: readonly (readonly string[])[]) => list.map((r) => `    ${r.join(" & ")} \\\\`).join("\n");

function table({ caption, label, columns, head, body, note }: { caption: string; label: string; columns: string; head: readonly string[]; body: readonly (readonly (readonly string[])[])[]; note?: string }) {
  return `\\begin{table}[htbp]
  \\centering
  \\caption{${caption}}
  \\label{tab:${label}}
  \\vspace{5pt}
  \\begin{tabular}{${columns}}
    \\toprule
${rows([head])}
    \\midrule
${body.filter((part) => part.length).map(rows).join("\n    \\midrule\n")}
    \\bottomrule
  \\end{tabular}${note ? `\n\n  \\smallskip\n  \\parbox{0.92\\linewidth}{\\footnotesize ${note}}` : ""}
\\end{table}`;
}

export type LatexSource = { lab: Lab; runs: readonly SavedRun[] };

/** The tables of one city. They need \usepackage{booktabs}. */
export function tablesOf({ lab, runs }: LatexSource): string {
  const { reference: ref } = lab;
  const city = escaped(lab.name);
  const slug = lab.code.toLowerCase();
  const nodes = lab.silos.flatMap((s) => s.nodes.map((n): LabNode & { operator: string } => ({ ...n, operator: SHORT[s.modality] })));
  const stored = (method: string, attacked: boolean) => lab.runs.find((r) => r.method === method && r.attacked === attacked)!;
  const any = lab.runs[0]!;

  const errors = table({
    caption: `Forecast error in ${city}, 15 to 60 minutes ahead in an unseen week, as RMSE in standard deviations of each place. Means of ${ref.seeds} trainings with ${ref.rounds} rounds, federated ones at $\\varepsilon = ${ref.epsilon}$, $\\delta = 10^{-5}$.`,
    label: `error-${slug}`, columns: "lrr", head: ["Model", "No attacker", "One operator poisoned"],
    body: [[["Usual week, no model", error(ref.usualRmse), "--"], ["Moving average, no training", error(SIMPLE_RMSE[lab.code]), "--"], ["Each operator alone", error(any.localRmse), "--"], ["All data in one place", error(any.oracleRmse), "--"]],
      (["FED_AVG", "FED_PROX", "MULTI_KRUM"] as const).map((m) => [METHOD_NAMES[m], error(stored(m, false).rmse), error(stored(m, true).rmse)])],
    note: "All flows are synthetic.",
  });
  const own = runs.length === 0 ? null : table({
    caption: `Single trainings in ${city}, run in the browser.`, label: `runs-${slug}`, columns: "p{5.4cm}rrrrrr", head: ["Training", "Seed", "Rounds", "$\\varepsilon$", "Shared", "Alone", "All data"],
    body: [runs.map((r) => [escaped(r.name), String(r.seed), String(r.rounds), String(r.epsilon), error(r.rmse), error(r.localRmse), error(r.oracleRmse)])],
    note: "One training is one draw. Differences of a few thousandths between single trainings mean little.",
  });
  const { bandwidth: b } = ref;
  const traffic = table({
    caption: `What would be sent in ${city} for two days of records and ${ref.rounds} rounds.`, label: `traffic-${slug}`, columns: "lrr", head: ["Sent", "MB", "Against raw records"],
    body: [[["Raw records", mb(b.rawBytes), "--"], ["Model weights, both ways, nine clients", mb(b.federatedBytes), `$-${(100 * (1 - b.federatedBytes / b.rawBytes)).toFixed(1)}\\,\\%$`], ["Plain counts per quarter of an hour", mb(b.aggregateBytes), `$-${(100 * (1 - b.aggregateBytes / b.rawBytes)).toFixed(1)}\\,\\%$`]]],
  });
  const privacy = table({
    caption: `Error of FedAvg in ${city} against the privacy budget, at $\\delta = 10^{-5}$.`, label: `privacy-${slug}`, columns: `l${"r".repeat(ref.privacy.length)}`,
    head: ["$\\varepsilon$", ...ref.privacy.map((p) => (p.epsilon === null ? "no noise" : String(p.epsilon)))], body: [[["RMSE", ...ref.privacy.map((p) => error(p.rmse))]]],
  });
  const links = [...lab.silos.flatMap((s) => s.edges), ...lab.crossings].flatMap((e) => [{ from: e.from, to: e.to, effect: e.forward.effect }, { from: e.to, to: e.from, effect: e.back.effect }]);
  const strongest = links.sort((x, y) => Math.abs(y.effect[1]) - Math.abs(x.effect[1])).slice(0, 8);
  const place = (i: number) => `${escaped(nodes[i]!.name)} (${nodes[i]!.operator})`;
  const spill = table({
    caption: `The eight strongest links that the reference model learned in ${city}: change of the forecast at the second place, in its standard deviations, when the first ran one standard deviation below usual for half an hour.`,
    label: `spillover-${slug}`, columns: "llrrr", head: ["Trouble at", "Forecast at", ...AHEAD.map((m) => `$+${m}$`)], body: [strongest.map((l) => [place(l.from), place(l.to), ...l.effect.map(signed)])],
  });
  return [errors, own, traffic, privacy, spill].filter(Boolean).join("\n\n");
}

/** A complete document that compiles as it is, with the method in formulas and what the numbers do not show. */
export function documentOf(source: LatexSource): string {
  const { lab } = source;
  const { reference: ref } = lab;
  const slug = lab.code.toLowerCase();
  const run = (method: string, attacked: boolean) => lab.runs.find((r) => r.method === method && r.attacked === attacked)!.rmse;
  const gain = 100 * (1 - run("FED_AVG", false) / lab.runs[0]!.localRmse);
  return `% Made by FedGeo-ZK, https://fedgeo-zk.vercel.app
\\documentclass[11pt,a4paper]{article}
\\usepackage[T1]{fontenc}
\\usepackage[utf8]{inputenc}
\\usepackage[margin=2.5cm]{geometry}
\\usepackage{amsmath,amssymb,booktabs}
\\usepackage[hidelinks]{hyperref}
\\title{Federated traffic forecasting across mobility operators:\\\\results for ${escaped(lab.name)}}
\\author{${escaped(AUTHOR.name)}}
\\date{\\today}
\\begin{document}
\\maketitle

\\section{Setting}
Three operators (${lab.silos.map((s) => escaped(s.name)).join(", ")}) with nine places each forecast deviations from their usual week 15, 30 and 60 minutes ahead. Each takes part as three districts, so there are $n = 9$ clients. The model is a spatio-temporal graph network with attention and ${ref.bandwidth.parameters} weights. All flows are synthetic, with a planted way in which disturbances spread. The results compare methods and say nothing about real operators.

\\section{Method}
Client $k$ starts each round from the shared weights $w$, takes 12 gradient steps and sends its change $\\Delta_k$. FedAvg applies the mean of all $\\Delta_k$. FedProx adds $\\frac{\\mu}{2}\\lVert w_k - w\\rVert^2$ to the local loss, with $\\mu = 0.1$. Multi-Krum scores each update by its distances to its $n-f-2$ nearest others $\\mathcal N_k$,
\\begin{equation}
  s(k) = \\sum_{l \\in \\mathcal N_k} \\lVert \\Delta_k - \\Delta_l \\rVert^2 ,
\\end{equation}
and averages the $n-f$ best, here with $f = 3$. In every step, moments are drawn at random, their gradients clipped to $\\lVert g_t \\rVert_2 \\le C$, and noise is added:
\\begin{equation}
  \\tilde g = \\frac{1}{B}\\Bigl(\\sum_t g_t + \\mathcal N(0, \\sigma^2 C^2 I)\\Bigr), \\qquad \\sigma = ${ref.sigma} \\text{ for } \\varepsilon = ${ref.epsilon} \\text{ and ${ref.rounds} rounds}.
\\end{equation}
What is protected is one quarter of an hour in the records of one district, not everything a single person did. The attacker sends $-4\\Delta_k$ with a little noise from all three districts of one operator.

\\section{Results}
Table~\\ref{tab:error-${slug}} compares the methods. ${gain > 0 ? `Learning together lowered the error by ${gain.toFixed(1)}\\,\\% against each operator alone.` : `Learning together did not pay: the error was ${(-gain).toFixed(1)}\\,\\% higher than for each operator alone.`} A moving average of each place's own last steps, without any training or noise, reached ${error(SIMPLE_RMSE[lab.code])}. With one operator poisoned, FedAvg ended at ${error(run("FED_AVG", true))} and Multi-Krum at ${error(run("MULTI_KRUM", true))}. ${source.runs.length ? `Table~\\ref{tab:runs-${slug}} lists single trainings. ` : ""}Table~\\ref{tab:traffic-${slug}} shows what is sent, Table~\\ref{tab:privacy-${slug}} the price of privacy, and Table~\\ref{tab:spillover-${slug}} how trouble at one place bears on the forecast at another.

${tablesOf(source)}

\\section{Limits}
The attack is a crude one. Subtler attacks that stay close to the honest updates can get past Multi-Krum. The baselines without noise are not private. The effects in Table~\\ref{tab:spillover-${slug}} describe the model, not causes in a real city.

\\end{document}
`;
}
