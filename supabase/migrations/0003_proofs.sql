-- The audit log of green-trip proofs. The app checks a proof on its server before it asks for an entry. PostgreSQL knows no elliptic curves
-- of this kind, so it cannot check one itself: what it guarantees is that an entry names no place, is never altered and earns one credit.

-- Read out of the proof, so the two cannot differ. The attestor gives a trip the same serial every time.
alter table fedgeo.zk_mobility_proofs add column trip_serial text generated always as (proof_payload #>> '{record,serial}') stored;
create unique index zk_mobility_proofs_one_credit on fedgeo.zk_mobility_proofs (owner_id, region_id, coalesce(session_key, ''), trip_serial) where verification_status = 'VERIFIED';

-- A proof takes some 70 kB. So 40 for each person or visitor, and what visitors of the demo made is gone after a day.
create function fedgeo_private.limit_proofs() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.session_key is not null then
    delete from fedgeo.zk_mobility_proofs where owner_id = new.owner_id and session_key is not null and created_at < now() - interval '1 day';
    if (select count(*) from fedgeo.zk_mobility_proofs where owner_id = new.owner_id) >= 300 then raise exception 'The audit log is full' using errcode = '54000'; end if;
  end if;
  if (select count(*) from fedgeo.zk_mobility_proofs where owner_id = new.owner_id and session_key is not distinct from new.session_key) >= 40 then
    raise exception 'The audit log is full' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger limit_proofs before insert on fedgeo.zk_mobility_proofs for each row execute function fedgeo_private.limit_proofs();

-- An entry without the proof itself, as the log shows it.
create function fedgeo_private.entry(p fedgeo.zk_mobility_proofs) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'alias', p.commuter_alias, 'km', p.claimed_distance_km, 'kg', p.co2_saved_kg, 'root', p.merkle_root, 'status', p.verification_status, 'at', p.created_at)
$$;

create function public.fedgeo_proofs(p_code text) returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(fedgeo_private.entry(p) order by p.created_at desc), '[]') from fedgeo.zk_mobility_proofs p join fedgeo.regions r on r.id = p.region_id where r.code = p_code
$$;
create function public.fedgeo_proof(p_id uuid) returns jsonb language sql stable security invoker set search_path = '' as $$
  select p.proof_payload from fedgeo.zk_mobility_proofs p where p.id = p_id
$$;

create function public.fedgeo_record_proof(p_proof jsonb, p_status text, p_commitment text) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare made fedgeo.zk_mobility_proofs;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  insert into fedgeo.zk_mobility_proofs (owner_id, session_key, region_id, commuter_alias, modality_chain, claimed_distance_km, co2_saved_kg, h3_hex_count, merkle_root, commitment_hash, proof_payload, verification_status)
  select auth.uid(), fedgeo_private.visit(), r.id, 'Traveller ' || left(p_proof #>> '{record,serial}', 6), 'LOW_EMISSION', (p_proof #>> '{claim,minMetres}')::float8 / 1000, (p_proof #>> '{claim,minGrams}')::float8 / 1000,
         jsonb_array_length(p_proof -> 'opened'), p_proof #>> '{record,root}', p_commitment, p_proof, p_status
  from fedgeo.regions r where r.code = p_proof ->> 'region'
  returning * into made;
  return fedgeo_private.entry(made);
end $$;

revoke execute on function fedgeo_private.limit_proofs(), fedgeo_private.entry(fedgeo.zk_mobility_proofs) from public;
revoke execute on function public.fedgeo_proofs(text), public.fedgeo_proof(uuid), public.fedgeo_record_proof(jsonb, text, text) from public, anon;
grant execute on function fedgeo_private.entry(fedgeo.zk_mobility_proofs), public.fedgeo_proofs(text), public.fedgeo_proof(uuid), public.fedgeo_record_proof(jsonb, text, text) to authenticated;
