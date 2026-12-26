-- The app reads and writes through Supabase's Data API with the token of whoever is signed in, so the deployment holds no database
-- password and no service key. Everything a request may do is decided here. Seeding is done by the owner of the database.
--   anon           nothing
--   authenticated  the regions, the silos and the benchmarks to read; its own runs and proofs to write

-- Who is asking, from the signed token.
create function fedgeo_private.uid() returns uuid language sql stable set search_path = '' as $$ select auth.uid() $$;
-- Which visitor of the shared demo account this is. Null for everyone else.
create function fedgeo_private.visit() returns text language sql stable set search_path = '' as $$
  select case when auth.jwt() -> 'app_metadata' ->> 'app' = 'fedgeo' and auth.jwt() -> 'app_metadata' ->> 'demo' = 'true'
    then coalesce(auth.jwt() ->> 'session_id', 'shared') end
$$;
-- A person's own row, and in the demo account only what this visitor made.
create function fedgeo_private.mine(p_owner uuid, p_session text) returns boolean language sql stable set search_path = '' as $$
  select coalesce(p_owner = fedgeo_private.uid(), false) and p_session is not distinct from fedgeo_private.visit()
$$;

alter table fedgeo.profiles enable row level security;
alter table fedgeo.regions enable row level security;
alter table fedgeo.operator_silos enable row level security;
alter table fedgeo.federated_runs enable row level security;
alter table fedgeo.zk_mobility_proofs enable row level security;

revoke all on schema fedgeo, fedgeo_private from public;
grant usage on schema fedgeo, fedgeo_private to authenticated;

grant select, insert (id, email, full_name), update (full_name) on fedgeo.profiles to authenticated;
create policy own_read on fedgeo.profiles for select to authenticated using (id = (select fedgeo_private.uid()));
create policy own_insert on fedgeo.profiles for insert to authenticated with check (id = (select fedgeo_private.uid()));
-- The demo account is shared, so a visitor cannot rename it for the next one.
create policy own_update on fedgeo.profiles for update to authenticated
  using (id = (select fedgeo_private.uid()) and (select fedgeo_private.visit()) is null) with check (id = (select fedgeo_private.uid()));

grant select on fedgeo.regions, fedgeo.operator_silos to authenticated;
create policy member_read on fedgeo.regions for select to authenticated using ((select fedgeo_private.uid()) is not null);
create policy member_read on fedgeo.operator_silos for select to authenticated using ((select fedgeo_private.uid()) is not null);

-- is_benchmark is in no grant, so nobody can pass off a run as one. A run is a record of what was measured: only its name may change.
grant select, delete, update (name) on fedgeo.federated_runs to authenticated;
grant insert (id, owner_id, region_id, name, aggregation_method, rounds, dp_epsilon, byzantine_attack_active, quarantined_silo, final_global_rmse, local_baseline_rmse, oracle_rmse, bandwidth_saved_pct, convergence_history, session_key) on fedgeo.federated_runs to authenticated;
create policy member_read on fedgeo.federated_runs for select to authenticated using (is_benchmark or fedgeo_private.mine(owner_id, session_key));
create policy own_insert on fedgeo.federated_runs for insert to authenticated with check (not is_benchmark and fedgeo_private.mine(owner_id, session_key));
create policy own_update on fedgeo.federated_runs for update to authenticated using (fedgeo_private.mine(owner_id, session_key)) with check (fedgeo_private.mine(owner_id, session_key));
create policy own_delete on fedgeo.federated_runs for delete to authenticated using (fedgeo_private.mine(owner_id, session_key));

-- An audit log: a verified proof can be added and removed by its owner, never altered.
grant select, insert, delete on fedgeo.zk_mobility_proofs to authenticated;
create policy own_read on fedgeo.zk_mobility_proofs for select to authenticated using (fedgeo_private.mine(owner_id, session_key));
create policy own_insert on fedgeo.zk_mobility_proofs for insert to authenticated with check (fedgeo_private.mine(owner_id, session_key));
create policy own_delete on fedgeo.zk_mobility_proofs for delete to authenticated using (fedgeo_private.mine(owner_id, session_key));

-- Everyone who presses the demo button shares one account, and its password is public. Without this, a visitor could change its
-- password, email or name and lock out or mislead the next one.
create function fedgeo_private.protect_demo_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(old.raw_app_meta_data ->> 'app', '') = 'fedgeo' and coalesce(old.raw_app_meta_data ->> 'demo', '') = 'true' and (
       new.encrypted_password is distinct from old.encrypted_password
    or new.email              is distinct from old.email
    or new.raw_user_meta_data is distinct from old.raw_user_meta_data
    or coalesce(new.email_change, '') <> ''
    or coalesce(new.phone_change, '') <> '') then
    raise exception 'The demo account cannot be changed';
  end if;
  return new;
end $$;
create trigger fedgeo_protect_demo_user before update on auth.users
  for each row execute function fedgeo_private.protect_demo_user();

-- The one call behind the lab: makes the caller's profile on the first visit, and returns the region with its operators and benchmarks.
-- It lives in "public" because that is the schema the Data API serves. It runs with the caller's own rights, so the policies apply.
create function public.fedgeo_lab(p_code text) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  me     uuid := auth.uid();
  email  text := coalesce(auth.jwt() ->> 'email', '');
  meta   jsonb := auth.jwt() -> 'user_metadata';
  result jsonb;
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  insert into fedgeo.profiles (id, email, full_name)
  values (me, lower(email), left(coalesce(nullif(trim(meta ->> 'full_name'), ''), nullif(trim(meta ->> 'name'), ''), nullif(split_part(email, '@', 1), ''), 'Researcher'), 80))
  on conflict (id) do nothing;

  select jsonb_build_object(
    'person', (select p.full_name from fedgeo.profiles p where p.id = me),
    'code', r.code, 'name', r.name, 'center', jsonb_build_array(r.center_lng, r.center_lat), 'zoom', r.zoom_level,
    'corridor', r.corridor_json, 'crossings', r.crossings_json, 'reference', r.reference_json,
    'silos', (select jsonb_agg(jsonb_build_object('code', s.silo_code, 'name', s.name, 'modality', s.modality, 'color', s.accent_color, 'hub', jsonb_build_array(s.hub_lng, s.hub_lat),
      'districts', s.districts, 'nodes', s.nodes_json, 'edges', s.edges_json) order by array_position(array['RAIL', 'MICROMOBILITY', 'ROAD_SENSOR'], s.modality))
      from fedgeo.operator_silos s where s.region_id = r.id),
    'runs', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'method', f.aggregation_method, 'rounds', f.rounds, 'epsilon', f.dp_epsilon, 'attacked', f.byzantine_attack_active,
      'quarantined', f.quarantined_silo, 'rmse', f.final_global_rmse, 'localRmse', f.local_baseline_rmse, 'oracleRmse', f.oracle_rmse, 'bandwidthSavedPct', f.bandwidth_saved_pct, 'history', f.convergence_history)
      order by f.byzantine_attack_active, array_position(array['FED_AVG', 'FED_PROX', 'MULTI_KRUM'], f.aggregation_method)), '[]') from fedgeo.federated_runs f where f.region_id = r.id and f.is_benchmark))
  into result from fedgeo.regions r where r.code = p_code;
  return result;
end $$;

-- Functions are executable by everyone unless told otherwise.
revoke execute on all functions in schema fedgeo_private from public;
revoke execute on function public.fedgeo_lab(text) from public, anon;
grant execute on function fedgeo_private.uid(), fedgeo_private.visit(), fedgeo_private.mine(uuid, text), fedgeo_private.names_a_place(jsonb) to authenticated;
grant execute on function public.fedgeo_lab(text) to authenticated;
grant usage on schema fedgeo_private to supabase_auth_admin;
grant execute on function fedgeo_private.protect_demo_user() to supabase_auth_admin;
