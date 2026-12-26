-- FedGeo-ZK lives in its own two schemas, so it can share a Supabase project with other apps.
--   fedgeo          what the app reads and writes
--   fedgeo_private  helpers behind the policies
create schema fedgeo;
create schema fedgeo_private;

create table fedgeo.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  full_name  text not null check (length(full_name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table fedgeo.regions (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique check (code in ('ZRH', 'JOG')),
  name            text not null check (length(name) between 2 and 80),
  center_lat      double precision not null check (center_lat between -90 and 90),
  center_lng      double precision not null check (center_lng between -180 and 180),
  zoom_level      double precision not null check (zoom_level between 1 and 20),
  -- The green corridor: H3 cells of resolution 8. It is public, the cells of a trip are not.
  corridor_json   jsonb not null check (jsonb_typeof(corridor_json) = 'array' and jsonb_array_length(corridor_json) >= 1),
  -- Links between places of two operators. They belong to no operator.
  crossings_json  jsonb not null check (jsonb_typeof(crossings_json) = 'array'),
  -- What the benchmarks have in common: privacy curve, bandwidth, noise. The shape is RegionBenchmark in src/lib/benchmark/types.ts.
  reference_json  jsonb not null check (reference_json ?& array['usualRmse', 'privacy', 'bandwidth', 'seeds']),
  -- Which build of the dataset is in the database. The seeder replaces older ones.
  dataset_version integer not null check (dataset_version > 0)
);

create table fedgeo.operator_silos (
  id           uuid primary key default gen_random_uuid(),
  region_id    uuid not null references fedgeo.regions (id) on delete cascade,
  silo_code    text not null check (silo_code ~ '^[A-Z][A-Z_]{2,39}$'),
  name         text not null check (length(name) between 2 and 80),
  modality     text not null check (modality in ('RAIL', 'MICROMOBILITY', 'ROAD_SENSOR')),
  accent_color text not null check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  hub_lat      double precision not null check (hub_lat between -90 and 90),
  hub_lng      double precision not null check (hub_lng between -180 and 180),
  -- Three districts, each one federated client. The nodes name theirs.
  districts    jsonb not null check (jsonb_typeof(districts) = 'array' and jsonb_array_length(districts) = 3),
  nodes_json   jsonb not null check (jsonb_typeof(nodes_json) = 'array' and jsonb_array_length(nodes_json) >= 3),
  edges_json   jsonb not null check (jsonb_typeof(edges_json) = 'array'),
  unique (region_id, silo_code),
  unique (region_id, modality)
);

create table fedgeo.federated_runs (
  id                      uuid primary key default gen_random_uuid(),
  -- Null for the built-in benchmarks, which belong to nobody.
  owner_id                uuid references fedgeo.profiles (id) on delete cascade,
  region_id               uuid not null references fedgeo.regions (id) on delete cascade,
  name                    text not null check (length(name) between 2 and 120),
  aggregation_method      text not null check (aggregation_method in ('FED_AVG', 'FED_PROX', 'MULTI_KRUM')),
  rounds                  integer not null check (rounds between 1 and 50),
  -- Null when a run was made without privacy noise.
  dp_epsilon              double precision check (dp_epsilon between 0.1 and 100),
  byzantine_attack_active boolean not null,
  quarantined_silo        text,
  -- Errors are in standard deviations of each node, so that trains and bikes count alike. 1 is about as good as knowing the usual week.
  final_global_rmse       double precision not null check (final_global_rmse >= 0),
  local_baseline_rmse     double precision not null check (local_baseline_rmse >= 0),
  oracle_rmse             double precision not null check (oracle_rmse >= 0),
  bandwidth_saved_pct     double precision not null check (bandwidth_saved_pct <= 100),
  convergence_history     jsonb not null check (jsonb_typeof(convergence_history) = 'array' and jsonb_array_length(convergence_history) between 2 and 51 and octet_length(convergence_history::text) <= 40000),
  is_benchmark            boolean not null default false,
  -- Which visitor of the shared demo account made it. Null for everyone else.
  session_key             text check (length(session_key) between 1 and 80),
  created_at              timestamptz not null default now(),
  check (is_benchmark = (owner_id is null)),
  check (not (is_benchmark and session_key is not null)),
  -- Only the defence can put an operator into quarantine.
  check (quarantined_silo is null or aggregation_method = 'MULTI_KRUM')
);
create unique index federated_runs_one_benchmark on fedgeo.federated_runs (region_id, aggregation_method, byzantine_attack_active) where is_benchmark;
create index federated_runs_owner on fedgeo.federated_runs (owner_id, created_at desc);
create index federated_runs_region on fedgeo.federated_runs (region_id);

-- Whether a proof would give away where someone was: a key that names a place, or an H3 cell in the clear. An index of 15 hexadecimal
-- digits is as good as a pair of coordinates, and a bare hash of one is hardly better, because a city has only a few hundred cells.
create function fedgeo_private.names_a_place(p jsonb) returns boolean language sql immutable set search_path = '' as $$
  select p::text ~* '"(lat|lng|lon|long|latitude|longitude|coords?|coordinates?|geometry|position|gps|h3|cells?|hex(es|agons?)?|origin|destination|home|work)"\s*:'
      or p::text ~* '"8[0-9a-f]{14}"'
$$;

create table fedgeo.zk_mobility_proofs (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null references fedgeo.profiles (id) on delete cascade,
  region_id           uuid not null references fedgeo.regions (id) on delete cascade,
  commuter_alias      text not null check (length(commuter_alias) between 2 and 40),
  modality_chain      text not null check (length(modality_chain) between 2 and 120),
  claimed_distance_km double precision not null check (claimed_distance_km > 0 and claimed_distance_km <= 500),
  co2_saved_kg        double precision not null check (co2_saved_kg >= 0 and co2_saved_kg <= 200),
  h3_hex_count        integer not null check (h3_hex_count between 1 and 2000),
  merkle_root         text not null check (merkle_root ~ '^[0-9a-f]{64}$'),
  commitment_hash     text not null check (commitment_hash ~ '^[0-9a-f]{64}$'),
  proof_payload       jsonb not null check (jsonb_typeof(proof_payload) = 'object' and octet_length(proof_payload::text) <= 200000),
  verification_status text not null check (verification_status in ('VERIFIED', 'TAMPERED_REJECTED')),
  session_key         text check (length(session_key) between 1 and 80),
  created_at          timestamptz not null default now(),
  constraint proof_names_no_place check (not fedgeo_private.names_a_place(proof_payload))
);
create index zk_mobility_proofs_owner on fedgeo.zk_mobility_proofs (owner_id, created_at desc);
create index zk_mobility_proofs_region on fedgeo.zk_mobility_proofs (region_id);
