import { haversine, type LngLat } from "../geo";
import source from "./network.json";
import { MODALITIES, REGIONS, type FlowEdge, type FlowNode, type Modality, type Region, type RegionCode, type Silo } from "./types";

type Link = { code: string; name: string; type: string; access: string; from: string; to: string; lengthM: number; line: LngLat[] };
type City = { nodes: Record<string, { name: string; at: LngLat; uses?: [string, number][] }>; links: Link[] };
/** Streets, rails and stations: © OpenStreetMap contributors, ODbL. */
export const NETWORK = source as unknown as Record<RegionCode, City>;

/**
 * Which places each operator watches. An operator is one trust boundary: its data never leaves it. Its three districts train as separate
 * federated clients. That makes nine clients, the least with which Multi-Krum can survive one operator turning hostile: with f bad
 * clients it needs 2f + 2 < n, and three clients would leave f = 0.
 */
const OPERATORS: Record<RegionCode, readonly { code: string; name: string; districts: readonly (readonly [name: string, places: readonly string[]])[] }[]> = {
  ZRH: [
    { code: "SBB_RAIL", name: "Rail (SBB and S-Bahn)", districts: [["Core", ["hb", "bellevue", "hardbruecke"]], ["North and west", ["oerlikon", "altstetten", "wiedikon"]], ["South", ["enge", "triemli", "uetliberg"]]] },
    { code: "PUBLIBIKE", name: "PubliBike", districts: [["Centre", ["hb", "eth", "central"]], ["North-west", ["oerlikon", "escher-wyss", "limmatplatz"]], ["Lake", ["bellevue", "seefeld", "stauffacher"]]] },
    { code: "ZRH_ROAD", name: "Arterial road sensors", districts: [["North", ["milchbuck", "bucheggplatz", "schaffhauserplatz"]], ["West", ["hardbruecke", "albisriederplatz", "altstetten"]], ["Lake", ["buerkliplatz", "bellevue", "klusplatz"]]] },
  ],
  JOG: [
    { code: "KAI_TRANSJOGJA", name: "KAI and TransJogja", districts: [["Rail line", ["station", "lempuyangan", "maguwo"]], ["North", ["ugm-south", "condongcatur", "jombor"]], ["South", ["malioboro", "kilometre-zero", "giwangan"]]] },
    { code: "JOG_MICRO", name: "Smart micromobility", districts: [["Campus", ["ugm-south", "ugm-north", "gejayan"]], ["Malioboro", ["malioboro", "kilometre-zero", "kraton"]], ["Tugu", ["tugu", "kotabaru", "lempuyangan"]]] },
    { code: "UGM_MALIOBORO_ROAD", name: "UGM–Malioboro road sensors", districts: [["Sudirman", ["tugu", "galeria", "demangan"]], ["Ring road", ["kentungan", "monjali", "condongcatur"]], ["South", ["wirobrajan", "umbulharjo", "janti"]]] },
  ],
};
const ABOUT: Record<RegionCode, Pick<Region, "name" | "lab" | "center" | "zoom">> = {
  ZRH: { name: "Zurich", lab: "Zurich multimodal network", center: [8.525, 47.38], zoom: 12.1 },
  JOG: { name: "Yogyakarta", lab: "Yogyakarta mixed-mobility network", center: [110.385, -7.778], zoom: 12.2 },
};
/** What a modality may use: letters as in network.json, for motor vehicles, transit, bicycles and people on foot. */
const usable = (region: RegionCode, modality: Modality) => (l: Link) =>
  modality === "RAIL" ? (region === "ZRH" ? l.type === "RAIL" : l.access.includes("T")) : l.access.includes(modality === "MICROMOBILITY" ? "B" : "M");

/** Two operators feel each other's trouble where their nodes are within a short walk. */
const WALK_M = 900;
/** A place is next to its two nearest places of the same operator, unless the way there is a long detour. Rails go where they go. */
const NEAREST = 2;
const DETOUR = 1.9;

/** Shortest ways from one place, stopping at the operator's other places: those are its neighbours. */
function neighbours(from: string, links: readonly Link[], own: ReadonlySet<string>): { to: string; meters: number; line: LngLat[] }[] {
  const best = new Map([[from, { meters: 0, line: [] as LngLat[] }]]);
  const open = new Set([from]);
  const found: { to: string; meters: number; line: LngLat[] }[] = [];
  while (open.size) {
    const at = [...open].reduce((a, b) => (best.get(b)!.meters < best.get(a)!.meters ? b : a));
    open.delete(at);
    const here = best.get(at)!;
    if (at !== from && own.has(at)) { found.push({ to: at, ...here }); continue; }
    for (const l of links) {
      if (l.from !== at && l.to !== at) continue;
      const to = l.from === at ? l.to : l.from;
      const meters = here.meters + l.lengthM;
      if (meters >= (best.get(to)?.meters ?? Infinity)) continue;
      const line = l.from === at ? l.line : l.line.toReversed();
      best.set(to, { meters, line: [...here.line, ...(here.line.length ? line.slice(1) : line)] });
      open.add(to);
    }
  }
  return found;
}

function build(code: RegionCode): Region {
  const { nodes: places, links } = NETWORK[code];
  const nodes: FlowNode[] = [];
  const silos: Silo[] = OPERATORS[code].map((o, silo) => {
    o.districts.forEach(([, keys], district) => {
      for (const place of keys) {
        const p = places[place]!;
        nodes.push({ index: nodes.length, id: `${o.code}:${place}`, place, name: p.name, at: p.at, silo, client: silo * 3 + district, uses: p.uses ?? [] });
      }
    });
    return { index: silo, code: o.code, name: o.name, modality: MODALITIES[silo]!, districts: o.districts.map(([name]) => name), hub: places[o.districts[0]![1][0]!]!.at };
  });

  const edges: FlowEdge[] = [];
  for (const { index, modality } of silos) {
    const mine = nodes.filter((n) => n.silo === index);
    const own = new Set(mine.map((n) => n.place));
    const allowed = links.filter(usable(code, modality));
    const known = new Set<string>();
    for (const a of mine) {
      const near = neighbours(a.place, allowed, own).map((x) => ({ ...x, b: mine.find((n) => n.place === x.to)! }))
        .filter(({ meters, b }) => modality === "RAIL" || meters <= DETOUR * haversine(a.at, b.at)).sort((x, y) => x.meters - y.meters).slice(0, NEAREST);
      for (const { b, meters, line } of near) {
        const forward = a.index < b.index;
        const [from, to] = forward ? [a.index, b.index] : [b.index, a.index];
        if (known.has(`${from}-${to}`)) continue;
        known.add(`${from}-${to}`);
        edges.push({ from, to, meters: Math.round(meters), crossing: false, line: forward ? line : line.toReversed() });
      }
    }
  }
  for (const a of nodes) for (const b of nodes) {
    if (a.silo >= b.silo) continue;
    const meters = Math.round(haversine(a.at, b.at));
    if (meters <= WALK_M) edges.push({ from: a.index, to: b.index, meters, crossing: true, line: [a.at, b.at] });
  }
  return { code, ...ABOUT[code], silos, nodes, edges };
}

export const REGION = Object.fromEntries(REGIONS.map((c) => [c, build(c)])) as Record<RegionCode, Region>;
