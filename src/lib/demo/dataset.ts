import { createHash } from "node:crypto";
import { BENCHMARKS, mean } from "../benchmark";
import type { RegionBenchmark } from "../benchmark/types";
import { flowsOf } from "../city/flows";
import { REGION } from "../city/regions";
import type { Modality, RegionCode } from "../city/types";
import { METHODS } from "../fed/aggregate";
import { TRAIN_STEPS } from "../fed/data";
import { corridorOf } from "../green/corridor";
import type { Lab, LabCrossing, LabNode, LabRun, LabSilo } from "../lab-types";
import { METHOD_NAMES } from "../names";

/** Raise it when the data or the benchmarks change, and run the seeder again. */
export const DATASET_VERSION = 1;
export const SILO_COLOR: Record<Modality, string> = { RAIL: "#22D3EE", MICROMOBILITY: "#34D399", ROAD_SENSOR: "#FBBF24" };

/** The same id after every rebuild, so a link to a benchmark keeps working. Shaped like a version 4 UUID. */
export function stableId(name: string): string {
  const h = createHash("sha256").update(`fedgeo:${name}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Multi-Krum puts an operator into quarantine when it left out all three districts in most rounds. */
export function quarantined(code: RegionCode, rejections: readonly number[]): string | null {
  return REGION[code].silos.find((s) => [0, 1, 2].every((d) => rejections[s.index * 3 + d]! > 0.5))?.code ?? null;
}

function hours(code: RegionCode, node: number): Pick<LabNode, "week" | "usual"> {
  const { counts, usual, nodes } = flowsOf(code);
  const sum = (from: Float64Array) => Array.from({ length: 168 }, (_, h) => Math.round([0, 1, 2, 3].reduce((s, q) => s + from[(TRAIN_STEPS + h * 4 + q) * nodes + node]!, 0)));
  return { week: sum(counts), usual: sum(usual) };
}

/** One region with everything the seeder stores, straight from the code. */
export function buildLab(code: RegionCode): Lab {
  const region = REGION[code];
  const b = BENCHMARKS[code];
  const reading = (node: number, neighbour: number) => {
    const { attention, effect } = b.spillover.find((s) => s.node === node && s.neighbour === neighbour)!;
    return { attention, effect };
  };
  const learned = (from: number, to: number) => ({ forward: reading(to, from), back: reading(from, to) });
  const silos = region.silos.map((s): LabSilo => ({
    code: s.code, name: s.name, modality: s.modality, color: SILO_COLOR[s.modality], hub: s.hub, districts: s.districts,
    nodes: region.nodes.filter((n) => n.silo === s.index).map((n) => ({ index: n.index, place: n.place, name: n.name, at: n.at, client: n.client, ...hours(code, n.index) })),
    edges: region.edges.filter((e) => !e.crossing && region.nodes[e.from]!.silo === s.index).map(({ from, to, meters, line }) => ({ from, to, meters, line, ...learned(from, to) })),
  }));
  const crossings = region.edges.filter((e) => e.crossing).map(({ from, to, meters }): LabCrossing => ({ from, to, meters, ...learned(from, to) }));
  const saved = 100 * (1 - b.bandwidth.federatedBytes / b.bandwidth.rawBytes);
  const runs = [b.clean, b.attacked].flatMap((c) => METHODS.map((method): LabRun => ({
    id: stableId(`run:${code}:${method}:${c.attacked}`), name: `${METHOD_NAMES[method]}${c.attacked ? ", one operator poisoned" : ""}`, method, rounds: b.rounds, epsilon: b.epsilon, attacked: c.attacked,
    quarantined: method === "MULTI_KRUM" ? quarantined(code, c.rejections) : null,
    rmse: round(mean(c.final[method])), localRmse: round(mean(b.localFinal)), oracleRmse: round(mean(b.oracleFinal)), bandwidthSavedPct: Number(saved.toFixed(1)), history: c.history,
  })));
  return { person: "", code, name: region.name, center: region.center, zoom: region.zoom, corridor: corridorOf(code), crossings, reference: referenceOf(b), silos, runs };
}
const round = (x: number) => Number(x.toFixed(4));
const referenceOf = (b: RegionBenchmark): Lab["reference"] => ({ seeds: b.seeds, rounds: b.rounds, epsilon: b.epsilon, sigma: b.sigma, usualRmse: b.usualRmse, privacy: b.privacy, bandwidth: b.bandwidth, rejections: { clean: b.clean.rejections, attacked: b.attacked.rejections } });
