-- Trainings that people keep. The browser made them and nobody checks them again: they are a person's own notes, not benchmarks.

-- The coordinate-wise median can be trained in the browser since phase 2.
alter table fedgeo.federated_runs drop constraint federated_runs_aggregation_method_check;
alter table fedgeo.federated_runs add constraint federated_runs_aggregation_method_check check (aggregation_method in ('FED_AVG', 'FED_PROX', 'MULTI_KRUM', 'MEDIAN'));
-- With it the same training can be run again.
alter table fedgeo.federated_runs add column seed integer check (seed between 1 and 1000000);
grant insert (seed) on fedgeo.federated_runs to authenticated;

-- 40 for each person or visitor. What visitors of the demo made is gone after a day.
create function fedgeo_private.limit_runs() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.is_benchmark then return new; end if;
  if new.session_key is not null then
    delete from fedgeo.federated_runs where owner_id = new.owner_id and session_key is not null and created_at < now() - interval '1 day';
    if (select count(*) from fedgeo.federated_runs where owner_id = new.owner_id) >= 1000 then raise exception 'No more runs can be kept' using errcode = '54000'; end if;
  end if;
  if (select count(*) from fedgeo.federated_runs where owner_id = new.owner_id and session_key is not distinct from new.session_key) >= 40 then
    raise exception 'No more runs can be kept' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger limit_runs before insert on fedgeo.federated_runs for each row execute function fedgeo_private.limit_runs();

create function fedgeo_private.run(f fedgeo.federated_runs) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'name', f.name, 'method', f.aggregation_method, 'rounds', f.rounds, 'epsilon', f.dp_epsilon, 'attacked', f.byzantine_attack_active, 'quarantined', f.quarantined_silo,
    'rmse', f.final_global_rmse, 'localRmse', f.local_baseline_rmse, 'oracleRmse', f.oracle_rmse, 'bandwidthSavedPct', f.bandwidth_saved_pct, 'history', f.convergence_history, 'seed', f.seed, 'at', f.created_at)
$$;
create function public.fedgeo_runs(p_code text) returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(fedgeo_private.run(f) order by f.created_at desc), '[]') from fedgeo.federated_runs f join fedgeo.regions r on r.id = f.region_id where r.code = p_code and not f.is_benchmark
$$;
create function public.fedgeo_save_run(p_code text, p_run jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare made fedgeo.federated_runs;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  insert into fedgeo.federated_runs (owner_id, session_key, region_id, name, aggregation_method, rounds, dp_epsilon, byzantine_attack_active, quarantined_silo, final_global_rmse, local_baseline_rmse, oracle_rmse, bandwidth_saved_pct, convergence_history, seed)
  select auth.uid(), fedgeo_private.visit(), r.id, p_run ->> 'name', p_run ->> 'method', (p_run ->> 'rounds')::integer, (p_run ->> 'epsilon')::float8, (p_run ->> 'attacked')::boolean, p_run ->> 'quarantined',
         (p_run ->> 'rmse')::float8, (p_run ->> 'localRmse')::float8, (p_run ->> 'oracleRmse')::float8, (p_run ->> 'bandwidthSavedPct')::float8, p_run -> 'history', (p_run ->> 'seed')::integer
  from fedgeo.regions r where r.code = p_code
  returning * into made;
  return fedgeo_private.run(made);
end $$;
-- True when there was such a run and it was the caller's own.
create function public.fedgeo_delete_run(p_id uuid) returns boolean language sql security invoker set search_path = '' as $$
  with gone as (delete from fedgeo.federated_runs where id = p_id returning 1) select exists (select 1 from gone)
$$;

revoke execute on function fedgeo_private.limit_runs(), fedgeo_private.run(fedgeo.federated_runs) from public;
revoke execute on function public.fedgeo_runs(text), public.fedgeo_save_run(text, jsonb), public.fedgeo_delete_run(uuid) from public, anon;
grant execute on function fedgeo_private.run(fedgeo.federated_runs), public.fedgeo_runs(text), public.fedgeo_save_run(text, jsonb), public.fedgeo_delete_run(uuid) to authenticated;
