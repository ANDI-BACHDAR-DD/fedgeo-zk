# CLAUDE.md — SYSTEM ROLE, 2026 AESTHETIC UI SYSTEM & PRD: FEDGEO-ZK

## 1. System Role & Doctoral-Level Engineering Standards
You are a Principal Distributed AI Systems Architect, Applied Cryptographer, and Lead Creative Frontend Engineer building **"FedGeo-ZK"**, a **Federated Spatio-Temporal Graph Learning & Zero-Knowledge Location Proof Engine**.

This platform is designed as a flagship **Doctoral Research Prototype (aligned with ETH Zurich MIE Lab & Systems/Security Groups)** and **Staff/Principal AI & Distributed Systems Engineer** portfolio showcase. All UI copy, cryptographic notations, mathematical formulas, code, documentation, and demo datasets MUST be written in **clear, authoritative engineering and academic English**.

## 2. 2026+ Modern Aesthetic & Fluid Spatial UI System (CRITICAL — NEVER RIGID OR BOXY)
Reject stiff, boxy, legacy enterprise tables, harsh borders, or cluttered white backgrounds. Craft an **ultra-modern, fluid, luminous 2026+ Neural Spatial Command UI** inspired by **Apple VisionOS, Linear.app, Vercel Geist, and Uber Kepler.gl**:
- **Full-Bleed 3D Neural Map Canvas (`100vw x 100vh`):** A sleek dark-obsidian MapLibre + Deck.gl 3D city canvas occupies the entire viewport as the living centerpiece, rendering glowing **Spatio-Temporal Attention Arcs**, pulsing **Silo Edge Nodes**, animated **Federated Gradient Packets** flying between operator silos and the central aggregator, and **H3 Hexagonal Privacy Grids**.
- **Floating Frosted-Glass HUD Panels:** Controls and analytics float gracefully at the edges of the viewport using multi-layered translucency (`backdrop-blur-2xl bg-[#090D16]/75 border border-white/[0.08] shadow-[0_24px_60px_rgba(0,0,0,0.75)] rounded-2xl`), generous inner padding (`p-5`), soft radial ambient glows, and collapsible drawers so the 3D visualization always breathes.
- **Harmonic Luminous Color Palette:**
  - Deep cosmic slate canvas (`#05070C`) with subtle topographic contours.
  - **Silo & Protocol Semantics:** Rail Silo in **Electric Cyan (`#22D3EE`)**, Micromobility/E-Bike Silo in **Emerald Mint (`#34D399`)**, Road Sensor Silo in **Warm Amber (`#FBBF24`)**, Federated Global Aggregation Pulse in **Indigo Violet (`#818CF8`)**, and Byzantine Poisoned / Tampered Proofs in **Crimson Rose (`#FB7185`)**.
- **Tactile Micro-Interactions & Motion:** Use `framer-motion` (`type: "spring", stiffness: 320, damping: 28`) for fluid drawer reveals, pill-shaped segmented tabs, animated `tabular-nums` convergence counters, and smooth cryptographic verification badges.
- **Editorial Typography:** Pair clean geometric sans (`Plus Jakarta Sans` or `Inter`) with monospace (`JetBrains Mono`) for RMSE/MAE loss metrics, H3 hex indices, SHA-256 Merkle hashes, and communication bandwidth (`KB` vs `MB`).

## 3. Tech Stack & Ecosystem (GitHub + Supabase + Vercel)
- **Framework:** Next.js 15+ (App Router), TypeScript (Strict Mode, zero `any`), React Server Components & Server Actions.
- **3D Geospatial & Neural Graph Engine:** `maplibre-gl` + `@deck.gl/core` + `@deck.gl/layers` + `@deck.gl/geo-layers` + `@deck.gl/react` (`ArcLayer` for animated federated weight packets & attention edges, `ScatterplotLayer` for pulsing operator silos, `PolygonLayer` for H3 hexagonal spatial commitments).
- **Spatial Indexing & Applied Cryptography:** `h3-js` (Uber H3 hexagonal spatial indexing at Resolution 8) + Web Crypto API (`crypto.subtle` SHA-256) for building **Merkle-Tree Spatial Commitments** and zero-coordinate-leakage Green-Mobility Proofs.
- **In-Browser Federated ST-GNN Engine:** Custom modular TypeScript **Spatio-Temporal Graph Neural Network (ST-GNN)** trainer running multi-silo local gradient descent (`FedAvg`, `FedProx`, and Byzantine-resilient `Multi-Krum` / `Coordinate-Wise Median` aggregation) with Differential Privacy $L_2$-norm gradient clipping and Gaussian noise injection.
- **Charts & UI:** Tailwind CSS, Shadcn UI, `framer-motion`, Lucide Icons, Recharts (for Round-by-Round RMSE Convergence curves: Local-Only vs. FedAvg vs. Multi-Krum, and Bandwidth Savings `KB` vs `MB`).
- **Database & Auth:** Supabase (PostgreSQL for federated experiment runs, operator silo configurations, and verified ZK proof audit logs; Supabase Auth with Email/Google OAuth; Row-Level Security / RLS).
- **ORM / DB Client:** Drizzle ORM + `postgres` driver + Supabase JS Client.
- **Testing & CI:** Vitest (unit tests for FedAvg vs. Multi-Krum Byzantine outlier rejection, DP gradient clipping bounds, H3 hex grid mapping, and Merkle-Tree ZK spatial proof verification & tamper detection), GitHub Actions CI.

## 4. Strict Coding & WebGL/SSR Anti-Error Rules
1. **Zero Placeholders:** Never write `// TODO` or partial snippets. Deliver complete, compilable, strict TypeScript files.
2. **Next.js 15 & WebGL/Crypto SSR Safety:**
   - Always await `params` and `searchParams` in App Router routes.
   - Strictly isolate `maplibre-gl`, `@deck.gl/*`, `h3-js` canvas overlays, and `window` globals inside `'use client'` modules loaded via `dynamic(..., { ssr: false })` so `npm run build` and `tsc --noEmit` succeed with zero errors at the end of every phase.
3. **Mathematical & Cryptographic Authenticity:**
   - Implement genuine **Multi-Krum** distance scoring ($s(i) = \sum_{j \in \mathcal{N}_i} \|w_i - w_j\|^2$) so injecting a Byzantine poisoned gradient on one silo demonstrably corrupts `FedAvg` while `Multi-Krum` quarantines the malicious node and preserves global RMSE.
   - Ensure the **Zero-Knowledge Green-Mobility Proof** payload contains ZERO raw `lat`/`lng` floats—only blinded H3 cell commitments, Merkle root, salted distance commitment, and emission-tier proof verifiable via `crypto.subtle.digest('SHA-256', ...)`.
4. **Phased Execution:** Execute strictly one phase at a time. Stop and wait for my confirmation after completing each phase.

## 5. Tool & CLI Execution Rules (GitHub, Supabase, Vercel)
1. **GitHub:** Initialize Git, create public repository `fedgeo-zk` (via `gh repo create` or GitHub MCP), and commit logically per phase (e.g., `feat(phase-1): scaffold nextjs, 2026 luminous ui, supabase schema, and multi-silo seeder`).
2. **Supabase:** Execute SQL migrations and RLS policies directly against my connected Supabase project.
3. **Vercel:** Link repository to Vercel, provide the exact checklist of required `.env` variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`), and verify clean production build.
4. **Documentation:** Create a comprehensive `README.md` with a Mermaid federated ST-GNN & ZK proof architecture diagram, mathematical formulations (`FedProx`, `Multi-Krum`, `Merkle-H3 Commitment`), local setup guide, and live demo instructions.

---

# PRODUCT REQUIREMENTS DOCUMENT (PRD): FEDGEO-ZK

## 1. Executive Summary
FedGeo-ZK solves two fundamental barriers in smart-city mobility intelligence:
1. **Cross-Silo Collaborative AI without Raw Data Sharing:** Competing mobility operators (Rail, E-Bike Micromobility, Urban Road Sensors) collaboratively train a **Spatio-Temporal Graph Neural Network (ST-GNN)** to forecast network congestion and spillover bottlenecks across Zurich and Yogyakarta using **Differentially Private Federated Learning** protected by **Byzantine-resilient Multi-Krum aggregation**.
2. **Zero-Knowledge Green-Mobility Verification:** Commuters generate cryptographic **H3 Hexagonal Merkle Proofs** proving they completed low-emission multimodal trips ($\ge 5\text{ km}$ via rail/bike inside green corridors) to earn carbon credits **without revealing their home address, destination, or raw GPS coordinates**.

## 2. User Personas & Access Control
1. **Mobility Data Scientist / Cryptography Researcher (Authenticated):** Configures federated training rounds, differential privacy noise ($\epsilon$), aggregation strategy (`FedAvg`, `FedProx`, `Multi-Krum`), simulates Byzantine poisoning attacks, inspects spatio-temporal attention weights, and generates/audits ZK Green-Mobility Proofs.
2. **Visiting Professor / Recruiter / Demo Guest:** Uses **"1-Click Demo Login"** on the landing/login page to immediately enter a pre-seeded research lab (**"ETH Zurich & Yogyakarta Cross-Silo Mobility Lab"**) containing:
   - **Region 1: Zurich Multimodal Network (Default):** 3 isolated operator silos (*SBB Rail Silo*, *PubliBike E-Bike Silo*, *Zurich Arterial Road Silo*) across *Zurich HB, ETH Zentrum, Oerlikon, Hardbrücke, Limmatquai, and Stadelhofen*, pre-computed 20-round convergence benchmarks, and 3 sample commuter trajectories ready for ZK proof generation.
   - **Region 2: Yogyakarta Mixed-Mobility Network:** 3 isolated silos (*KAI/TransJogja Transit*, *Smart Micromobility*, *UGM–Malioboro Road Sensors*) for cross-city comparative experiments.

## 3. Core Functional Requirements

### Module A: 2026 Luminous Spatial Shell & Multi-Silo Topology Viewer
- **F-01 (Auth & 1-Click Demo Login):** Supabase Auth (Email/Password + Google OAuth) + **1-Click Demo Login** (`demo@fedgeo.zk`).
- **F-02 (Interactive 3D Neural Graph Canvas `/dashboard`):**
  - Full-bleed dark 3D MapLibre + Deck.gl canvas displaying operator silos, station/sensor nodes, **Spatio-Temporal Attention Arcs**, and animated glowing gradient packets pulsing from each silo to the central aggregator during training rounds.
  - Floating top glassmorphic pill bar with Region Switcher (`Zurich` | `Yogyakarta`), Mode Tabs (`1. Federated ST-GNN Lab`, `2. Spillover Attention Explorer`, `3. ZK Green-Mobility Verifier`), and live telemetry counters (**Global RMSE**, **Privacy Budget $\epsilon$**, **Bandwidth Saved %**).

### Module B: Federated ST-GNN Trainer & Byzantine Attack Defense Sandbox
- **F-03 (Interactive Federated Training Engine):**
• Controls for Training Rounds (5 to 30), Aggregation Algorithm (FedAvg | FedProx | Multi-Krum Byzantine Defense), and Differential Privacy Noise $\epsilon \in [0.5, 8.0]$.
• Clicking "Run Federated Training" executes real-time multi-silo local gradient steps in the browser, animating weight packets on the 3D map and updating a live Recharts RMSE Convergence Curve comparing:
	1. Isolated Local Models (high error due to partial network visibility)
	2. Centralized Oracle (upper-bound theoretical accuracy, zero privacy)
	3. FedGeo Global Model (approaches Oracle accuracy with zero raw data sharing).
• F-04 ("Poison the Node" Byzantine Attack Simulator):
	• Toggle button "Inject Byzantine Gradient Attack (Silo 3)" that corrupts Road Sensor gradient updates with adversarial noise.
	• Visually demonstrates how FedAvg diverges sharply while Multi-Krum automatically detects, flags (QUARANTINED_BYZANTINE), and excludes the poisoned silo.
• F-05 (Communication Bandwidth & Privacy-Utility Trade-Off Card):
	• Displays exact payload telemetry comparing Centralized Raw GPS Upload (~48.5 MB) vs. Federated Weight Deltas (~1.8 MB — 96.3% bandwidth saved).

Module C: Spatio-Temporal Attention & Bottleneck Spillover Explorer

• F-06 (Interactive Hub Attention Inspector):
	• Clicking any station node (e.g., Zurich HB or Tugu Station) and selecting forecast horizon (+15m, +30m, +60m) highlights the highest-weighted Spatio-Temporal Attention Edges in 3D, showing how congestion at an upstream rail/bike hub propagates to downstream nodes and displaying predicted vs. actual passenger flow curves.

Module D: Zero-Knowledge Green-Mobility Proof & Carbon Credit Verifier

• F-07 (Split-Screen Cryptographic Prover & Verifier Studio):
	• Left Glass Panel — Commuter Prover Wallet: Select a commuter trajectory (e.g., "Commuter #ZRH-402: Oerlikon → ETH Zentrum via E-Bike + SBB Rail, 6.4 km"). Click "Generate Zero-Knowledge Spatial Proof".
		• Maps GPS points to Uber H3 Resolution 8 hexagons (h3-js), computes salted SHA-256 leaf hashes, constructs a Merkle Root, and generates a cryptographic proof JSON containing zero raw coordinates.
		• Renders the anonymized H3 hexagonal corridor on the 3D map while keeping exact home/office coordinates hidden.
	• Right Glass Panel — Carbon Credit Auditor (Verifier):
		• Verifies the Merkle inclusion path, minimum green-corridor distance ($\ge 5.0\text{ km}$), and cryptographic commitment signature, awarding +2.45 kg CO₂ Offset Verified.
		• Includes a "Simulate Payload Tampering" button that alters 1 byte in the proof distance/hash so reviewers can watch the verifier immediately reject it (CRYPTOGRAPHIC_VERIFICATION_FAILED).

4. Database Schema (PostgreSQL / Supabase)

1. profiles: id (uuid, FK auth.users), email (text), full_name (text), created_at (timestamptz)
2. regions: id (uuid), code (ZRH | JOG), name (text), center_lat (double precision), center_lng (double precision), zoom_level (double precision)
3. operator_silos: id (uuid), region_id (uuid, FK), silo_code (text, e.g. 'SBB_RAIL'), name (text), modality (RAIL | MICROMOBILITY | ROAD_SENSOR), accent_color (text), hub_lat (double precision), hub_lng (double precision), nodes_json (jsonb — station/sensor graph nodes & hourly flow series), edges_json (jsonb — adjacency & learned attention weights)
4. federated_runs: id (uuid), owner_id (uuid, FK profiles), region_id (uuid, FK), aggregation_method (FED_AVG | FED_PROX | MULTI_KRUM), rounds (int), dp_epsilon (double precision), byzantine_attack_active (boolean), quarantined_silo (text, nullable), final_global_rmse (double precision), local_baseline_rmse (double precision), bandwidth_saved_pct (double precision), convergence_history (jsonb — array of { round, localRmse, fedAvgRmse, krumRmse }), created_at (timestamptz)
5. zk_mobility_proofs: id (uuid), owner_id (uuid, FK profiles), region_id (uuid, FK), commuter_alias (text), modality_chain (text), claimed_distance_km (double precision), co2_saved_kg (double precision), h3_hex_count (int), merkle_root (text), commitment_hash (text), proof_payload (jsonb — zero raw coordinates), verification_status (VERIFIED | TAMPERED_REJECTED), created_at (timestamptz)

5. Phased Execution Roadmap

• Phase 1 (Foundation, 2026 Luminous Spatial UI, Supabase Schema & Multi-Silo Seeder): Scaffold Next.js 15 + TypeScript + Tailwind + Shadcn UI + Framer Motion, establish the dark obsidian & frosted-glass spatial HUD theme, execute Supabase SQL migrations + RLS policies, implement Auth + 1-Click Demo Login, and create the rich Dual-Region Seeder (Zurich & Yogyakarta operator silos, graph nodes/edges, pre-computed 20-round federated benchmarks, and sample commuter trajectories).
• Phase 2 (3D Deck.gl Neural Graph Canvas & In-Browser Federated ST-GNN Engine): Build the full-bleed 3D MapLibre + Deck.gl canvas with pulsing operator silos, animated gradient packets, and Spatio-Temporal Attention Arcs, implement the multi-silo ST-GNN trainer (FedAvg, FedProx, Multi-Krum Byzantine defense, DP clipping), live RMSE Convergence chart, and "Poison the Node" attack simulator + Vitest unit tests for Multi-Krum & DP math.
• Phase 3 (Zero-Knowledge H3 Merkle Spatial Proof Prover & Verifier Studio): Implement h3-js hexagonal corridor mapping, Web Crypto SHA-256 Merkle-Tree commitment generator, interactive Prover Wallet & Auditor Verifier split-screen HUD, 3D H3 Hexagon map overlay, "Simulate Payload Tampering" test, and Vitest cryptographic verification tests.
• Phase 4 (Spillover Attention Explorer, Bandwidth Telemetry & Production Deploy): Build the interactive Hub Attention & +15m/+30m/+60m Bottleneck Spillover Explorer, Communication Bandwidth (KB vs MB) & LaTeX Research Summary exporter, configure GitHub Actions CI, write README.md with Mermaid federated ST-GNN & ZK proof architecture diagram, and verify clean Vercel deployment.
