"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { cellToBoundary } from "h3-js";
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibre } from "maplibre-gl";
import * as maplibregl from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { Building2, Map as MapIcon, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { LngLat } from "@/lib/geo";
import type { Lab } from "@/lib/lab-types";
import { addNames, CALM, CITY_STYLE, WIDE } from "./city-style";
import { captionOf, columnLayers, pillarsOf, type Pillar } from "./columns";
import { FlatMap } from "./flat-map";
import { captionOfHeap, densityLayer, hexagonLayer, type Heap } from "./hexagons";
import { airLayers, CRIMSON, FLIGHT_MS, RING_MS, stageOf, VIOLET, type Packet } from "./stage";
import { ASIDE, type LabMapProps } from "./types";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

const LANE = [0, -3, 3] as const;
const EMPTY = { type: "FeatureCollection" as const, features: [] };
const TIP = { background: "#0f1520", color: "#eef1f8", border: "1px solid rgb(255 255 255 / 0.12)", borderRadius: "10px", padding: "8px 12px", fontSize: "14px", whiteSpace: "pre" };
const round = { "line-cap": "round", "line-join": "round" } as const;

const cells = (list: readonly string[]) => ({
  type: "FeatureCollection" as const,
  features: list.map((c) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [cellToBoundary(c, true)] } })),
});
const paddingOf = (wide: boolean) => (wide ? { top: 90, right: 40, bottom: 40, left: 420 } : { top: 124, right: 16, bottom: window.innerHeight * 0.48, left: 16 });

function draw(map: MapLibre, lab: Lab) {
  const nodes = lab.silos.flatMap((s) => s.nodes);
  map.addSource("corridor", { type: "geojson", data: cells(lab.corridor) });
  map.addLayer({ id: "corridor-fill", type: "fill", source: "corridor", paint: { "fill-color": "#34d399", "fill-opacity": 0 } });
  map.addLayer({ id: "corridor-line", type: "line", source: "corridor", paint: { "line-color": "#34d399", "line-width": 1, "line-opacity": 0 } });
  map.addSource("crossings", { type: "geojson", data: { type: "FeatureCollection", features: lab.crossings.filter((c) => c.meters > 0).map((c) => ({ type: "Feature", properties: { from: c.from, to: c.to }, geometry: { type: "LineString", coordinates: [nodes[c.from]!.at, nodes[c.to]!.at] as [number, number][] } })) } });
  map.addLayer({ id: "crossings", type: "line", source: "crossings", paint: { "line-color": "#eef1f8", "line-width": 1.2, "line-dasharray": [2, 2.5], "line-opacity": 0.45 } });
  lab.silos.forEach((s, i) => {
    map.addSource(`edges-${i}`, { type: "geojson", data: { type: "FeatureCollection", features: s.edges.map((e) => ({ type: "Feature", properties: { from: e.from, to: e.to }, geometry: { type: "LineString", coordinates: e.line as [number, number][] } })) } });
    map.addLayer({ id: `glow-${i}`, type: "line", source: `edges-${i}`, layout: round, paint: { "line-color": s.color, "line-width": 11, "line-blur": 11, "line-opacity": 0.28, "line-offset": LANE[i]! } });
    map.addLayer({ id: `edges-${i}`, type: "line", source: `edges-${i}`, layout: round, paint: { "line-color": s.color, "line-width": 2, "line-opacity": 0.75, "line-offset": LANE[i]! } });
  });
  map.addSource("trip", { type: "geojson", data: EMPTY });
  map.addLayer({ id: "trip-glow", type: "line", source: "trip", layout: round, paint: { "line-color": "#a5b4fc", "line-width": 14, "line-blur": 12, "line-opacity": 0.5 } });
  map.addLayer({ id: "trip-line", type: "line", source: "trip", layout: round, paint: { "line-color": "#eef1f8", "line-width": 3 } });
  addNames(map);
  // The largest node of an operator is three times as wide as its smallest, whatever is counted.
  lab.silos.forEach((s, i) => {
    const size = s.nodes.map((n) => Math.sqrt(n.week.reduce((a, b) => a + b, 0)));
    const [least, most] = [Math.min(...size), Math.max(...size)];
    map.addSource(`nodes-${i}`, { type: "geojson", data: { type: "FeatureCollection", features: s.nodes.map((n, k) => ({ type: "Feature", properties: { index: n.index, radius: 4 + (6 * (size[k]! - least)) / (most - least || 1) }, geometry: { type: "Point", coordinates: n.at as [number, number] } })) } });
    const at = { "circle-translate": ASIDE[i]! } as const;
    map.addLayer({ id: `halo-${i}`, type: "circle", source: `nodes-${i}`, paint: { ...at, "circle-color": s.color, "circle-radius": ["*", 2.6, ["get", "radius"]], "circle-blur": 1, "circle-opacity": 0.4 } });
    map.addLayer({ id: `nodes-${i}`, type: "circle", source: `nodes-${i}`, paint: { ...at, "circle-color": s.color, "circle-radius": ["get", "radius"], "circle-stroke-color": "#05070c", "circle-stroke-width": 1.5 } });
    map.addLayer({ id: `chosen-${i}`, type: "circle", source: `nodes-${i}`, filter: ["==", ["get", "index"], -1], paint: { ...at, "circle-color": "transparent", "circle-radius": ["+", 5, ["get", "radius"]], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
  });
}

/** Loaded only in the browser, so it can ask at once. */
export default function LabMap(props: LabMapProps) {
  const [able] = useState(() => document.createElement("canvas").getContext("webgl2") !== null);
  return able ? <CityMap {...props} /> : <FlatMap {...props} />;
}

function CityMap({ lab, mode, node, onNode, trip, proof, spill, visit, dense, hostile, signals, running }: LabMapProps) {
  const [close, setClose] = useState(false);
  const { side, verdict } = proof;
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [air, setAir] = useState<MapboxOverlay | null>(null);
  const pick = useRef(onNode);
  useEffect(() => { pick.current = onNode; });

  useEffect(() => {
    const wide = window.matchMedia(WIDE).matches;
    const made = new maplibregl.Map({ container: box.current!, style: CITY_STYLE, center: lab.center as [number, number], zoom: lab.zoom - (wide ? 0 : 1), pitch: wide ? 56 : 48, bearing: 0, maxPitch: 75, minZoom: 9, maxZoom: 18, canvasContextAttributes: { antialias: true }, attributionControl: false });
    made.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: "Network © OpenStreetMap contributors" }), wide ? "bottom-right" : "top-right");
    made.setPadding(paddingOf(wide));
    // Missing tiles are no reason to fill the console: what matters does not depend on them.
    made.on("error", () => {});
    const layers = lab.silos.map((_, i) => `nodes-${i}`);
    made.on("style.load", () => {
      draw(made, lab);
      if (!wide) box.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      for (const id of layers) {
        made.on("mouseenter", id, () => { made.getCanvas().style.cursor = "pointer"; });
        made.on("mouseleave", id, () => { made.getCanvas().style.cursor = ""; });
      }
      // In a canvas of its own above the map: what flies is never hidden by a house.
      const overlay = new MapboxOverlay({ interleaved: false, layers: [], parameters: { depthCompare: "always", depthWriteEnabled: false } });
      made.addControl(overlay);
      setAir(overlay);
      setMap(made);
    });
    made.on("click", ({ point: { x, y } }) => {
      if (!made.getLayer(layers[0]!)) return;
      // A finger is wider than a dot.
      const hit = made.queryRenderedFeatures([[x - 8, y - 8], [x + 8, y + 8]], { layers })[0];
      if (hit) pick.current(hit.properties.index as number);
    });
    return () => { setMap(null); setAir(null); made.remove(); };
  }, [lab]);

  useEffect(() => {
    if (!map) return;
    const trips = mode === "trips";
    // What is one's own stands alone. The network is only a hint below it.
    const quiet = trips || mode === "data";
    map.setPaintProperty("corridor-fill", "fill-opacity", trips ? 0.1 : 0);
    map.setPaintProperty("corridor-line", "line-opacity", trips ? 0.55 : 0);
    map.setLayoutProperty("crossings", "visibility", quiet ? "none" : "visible");
    lab.silos.forEach((s, i) => {
      const color = s.code === hostile ? "#fb7185" : s.color;
      const near: ExpressionSpecification = ["any", ["==", ["get", "from"], node ?? -1], ["==", ["get", "to"], node ?? -1]];
      const picked = mode === "flows" && node !== null;
      map.setPaintProperty(`edges-${i}`, "line-color", color);
      map.setPaintProperty(`glow-${i}`, "line-color", color);
      map.setPaintProperty(`edges-${i}`, "line-opacity", quiet ? 0.12 : picked ? ["case", near, 1, 0.22] : 0.75);
      map.setPaintProperty(`glow-${i}`, "line-opacity", quiet ? 0 : picked ? ["case", near, 0.5, 0.06] : 0.28);
      map.setPaintProperty(`nodes-${i}`, "circle-color", color);
      map.setPaintProperty(`halo-${i}`, "circle-color", color);
      for (const id of [`nodes-${i}`, `halo-${i}`, `chosen-${i}`]) map.setLayoutProperty(id, "visibility", quiet ? "none" : "visible");
      map.setFilter(`chosen-${i}`, ["==", ["get", "index"], mode === "flows" ? (node ?? -1) : -1]);
    });
  }, [map, lab, mode, node, hostile]);

  useEffect(() => {
    if (!map) return;
    // The auditor never gets the route, so the map does not draw it either.
    const shown = mode === "trips" && side === "wallet" ? trip : null;
    (map.getSource("trip") as GeoJSONSource).setData(shown ? { type: "FeatureCollection", features: shown.legs.map((l) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: l.line as [number, number][] } })) } : EMPTY);
    if (mode !== "trips") return;
    const bounds = new maplibregl.LngLatBounds();
    for (const p of shown ? shown.fixes.map((f) => f.position) : lab.corridor.flatMap((c) => cellToBoundary(c, true))) bounds.extend(p as [number, number]);
    // The auditor's panel takes the right edge.
    const right = window.matchMedia(WIDE).matches ? (window.innerWidth >= 1280 ? 390 : 320) : 10;
    map.fitBounds(bounds, { padding: { top: 30, bottom: 30, left: 10, right }, maxZoom: 13.4, pitch: map.getPitch(), duration: window.matchMedia(CALM).matches ? 0 : 900 });
  }, [map, lab, mode, trip, side]);

  const stage = useMemo(() => stageOf(lab, window.matchMedia(WIDE).matches ? "wide" : "narrow"), [lab]);
  useEffect(() => {
    if (!air) return;
    const calm = window.matchMedia(CALM).matches;
    if (mode === "trips") { air.setProps({ layers: [hexagonLayer(trip, lab.corridor, { side, verdict }, calm)] }); return; }
    if (mode === "flows" || mode === "data") return;
    const enemy = hostile === null ? null : lab.silos.findIndex((s) => s.code === hostile);
    let packets: Packet[] = [];
    let rings: { at: [number, number, number]; from: number; color: typeof VIOLET; meters: number }[] = [];
    let frame = 0;
    let landing = 0;
    const draw = (now: number) => {
      packets = packets.filter((p) => now - p.from < FLIGHT_MS);
      rings = rings.filter((r) => now - r.from < RING_MS);
      air.setProps({ layers: airLayers({ stage, now, packets, rings, hostile: enemy, running }) });
      // It rests while nothing flies.
      frame = packets.length || rings.length ? requestAnimationFrame(draw) : 0;
    };
    const wake = () => { if (!frame) frame = requestAnimationFrame(draw); };
    wake();
    const leave = signals.subscribe((signal) => {
      if (calm) return;
      const now = performance.now();
      if (signal.kind === "client") {
        const isHostile = Math.floor(signal.client / 3) === enemy;
        const [lng, lat] = stage.doors[signal.client]!;
        packets.push({ client: signal.client, way: "up", from: now, hostile: isHostile });
        rings.push({ at: [lng, lat, 0], from: now, color: isHostile ? CRIMSON : VIOLET, meters: 420 });
        landing = now + FLIGHT_MS;
      } else {
        // The answer leaves when the last update has arrived.
        const from = Math.max(now, landing);
        rings.push({ at: stage.server, from, color: signal.rejected.length ? CRIMSON : VIOLET, meters: 1100 });
        for (let client = 0; client < 9; client++) packets.push({ client, way: "down", from, hostile: false });
        for (const client of signal.rejected) packets.push({ client, way: "refused", from, hostile: true });
      }
      wake();
    });
    return () => { leave(); cancelAnimationFrame(frame); };
  }, [air, lab, stage, mode, node, hostile, signals, running, trip, side, verdict]);

  const pillars = useMemo(() => (spill ? pillarsOf(lab, { week: spill.week }, close) : null), [lab, spill?.week, close]); // eslint-disable-line react-hooks/exhaustive-deps -- the clock ticks, the places stay
  useEffect(() => {
    if (!air || mode !== "flows") return;
    air.setProps({ layers: spill && pillars && node !== null ? columnLayers(lab, spill, pillars, node, { calm: window.matchMedia(CALM).matches, close }) : [],
      getTooltip: ({ object }) => (spill && object && "peak" in object ? { text: captionOf(spill, object as Pillar), style: TIP } : null) });
  }, [air, lab, mode, node, spill, pillars, close]);
  useEffect(() => {
    if (!air || mode !== "data") return;
    air.setProps({ layers: dense ? [densityLayer(dense, lab.code === "ZRH" ? 2400 : 3200, window.matchMedia(CALM).matches)] : [], getTooltip: ({ object }) => (dense && object && (object as Heap).value ? { text: captionOfHeap(object as Heap, dense.unit), style: TIP } : null) });
  }, [air, lab, mode, dense]);
  // The camera goes to where most of an import lies, once for each set of hexagons.
  const spots = dense?.cells;
  const weights = dense?.total;
  useEffect(() => {
    if (!map || mode !== "data" || !spots?.length || !weights) return;
    const all = weights.reduce((a, b) => a + b, 0);
    const bounds = new maplibregl.LngLatBounds();
    let sum = 0;
    // They come with the fullest first.
    for (let i = 0; i < spots.length && (sum < 0.42 * all || i < 3); i++) { sum += weights[i]!; for (const p of cellToBoundary(spots[i]!, true)) bounds.extend(p as [number, number]); }
    map.fitBounds(bounds, { padding: 10, maxZoom: 12.4, pitch: window.matchMedia(WIDE).matches ? 60 : 50, bearing: -12, duration: window.matchMedia(CALM).matches ? 0 : 1400 });
  }, [map, mode, spots, weights]);
  useEffect(() => {
    if (!air) return;
    // The columns hide the dots below them, so they can be pressed as well.
    air.setProps({ onClick: ({ object, layer }) => { if (layer?.id.startsWith("columns-") && object && "peak" in object) pick.current((object as Pillar).index); }, getCursor: ({ isHovering }) => (isHovering ? "pointer" : "grab") });
  }, [air]);

  const fly = (to: { center: LngLat; zoom: number; pitch: number; bearing: number }) => map?.flyTo({ ...to, center: to.center as [number, number], duration: window.matchMedia(CALM).matches ? 0 : 1800, essential: true });
  const home = () => { const wide = window.matchMedia(WIDE).matches; fly({ center: lab.center, zoom: lab.zoom - (wide ? 0 : 1), pitch: wide ? 58 : 50, bearing: 0 }); setClose(false); };
  const near = (index: number) => { fly({ center: lab.silos.flatMap((s) => s.nodes)[index]!.at, zoom: 15.6, pitch: 64, bearing: -24 }); setClose(true); };
  const loaded = useRef(false);
  useEffect(() => { loaded.current = !!spots?.length; }, [spots]);
  // Each view has a camera of its own. Green proofs fit the trip, which happens above.
  useEffect(() => {
    if (!map || mode === "trips" || (mode === "data" && loaded.current)) return;
    const wide = window.matchMedia(WIDE).matches;
    const still = window.matchMedia(CALM).matches;
    const seen = visit && mode === "flows" ? lab.silos.flatMap((s) => s.nodes)[visit.node]! : null;
    map.flyTo({ center: (seen?.at ?? lab.center) as [number, number], zoom: seen ? (wide ? 12.7 : 11.8) : lab.zoom - (wide ? 0 : 1), pitch: wide ? (mode === "flows" ? 62 : 56) : 50, bearing: seen ? -18 : 0, duration: still ? 0 : 1600, essential: true });
    setClose(false);
  }, [map, lab, mode, visit]);
  const tool = "grid size-10 place-items-center text-muted transition-colors hover:bg-white/8 hover:text-ink [&_svg]:size-4.5";

  // The map's own styles make its box "relative", so the size comes from the one around it.
  return (
    <>
      <div className="lab-map absolute inset-0 isolate z-0"><div ref={box} className="size-full" role="region" aria-label={`Map of ${lab.name} with the places of the three operators`} /></div>
      {map && (
        <div role="group" aria-label="Camera" className={cn("glass absolute top-34 left-3 flex flex-col overflow-hidden rounded-2xl lg:top-auto lg:bottom-4", mode === "trips" ? "lg:left-[21.5rem] xl:left-[25.5rem]" : "lg:left-[25.5rem]")}>
          <button type="button" className={tool} aria-label={close ? "Back to the whole city" : "Close-up with buildings"} title={close ? "Whole city" : "Buildings in 3D"} onClick={() => (close ? home() : near(node ?? 0))}>{close ? <MapIcon aria-hidden /> : <Building2 aria-hidden />}</button>
          <button type="button" className={cn(tool, "max-lg:hidden")} aria-label="Closer" onClick={() => map.zoomIn()}><Plus aria-hidden /></button>
          <button type="button" className={cn(tool, "max-lg:hidden")} aria-label="Further away" onClick={() => map.zoomOut()}><Minus aria-hidden /></button>
        </div>
      )}
    </>
  );
}
