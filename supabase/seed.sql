-- Loads seed.json from the public site, for a project whose password is not at hand. Run it as the owner of the database,
-- after the migrations. It does nothing unless the file is the expected one. `npm run seed` does the same over a direct connection.
create extension if not exists http with schema extensions;
do $$
declare
  body text := (select content from extensions.http_get('https://fedgeo-zk.vercel.app/seed.json'));
  file jsonb;
begin
  if md5(body) <> 'ab75a201ee8bbc34ffb2bcf5111962e1' then raise exception 'seed.json is not the expected file'; end if;
  file := body::jsonb;
  insert into fedgeo.regions select * from jsonb_populate_recordset(null::fedgeo.regions, file -> 'regions')
  on conflict (code) do update set name = excluded.name, center_lat = excluded.center_lat, center_lng = excluded.center_lng, zoom_level = excluded.zoom_level,
    corridor_json = excluded.corridor_json, crossings_json = excluded.crossings_json, reference_json = excluded.reference_json, dataset_version = excluded.dataset_version;
  delete from fedgeo.operator_silos;
  insert into fedgeo.operator_silos select * from jsonb_populate_recordset(null::fedgeo.operator_silos, file -> 'operator_silos');
  delete from fedgeo.federated_runs where is_benchmark;
  insert into fedgeo.federated_runs select (jsonb_populate_record(null::fedgeo.federated_runs, r || jsonb_build_object('created_at', now()))).* from jsonb_array_elements(file -> 'federated_runs') r;
end $$;
drop extension http;
