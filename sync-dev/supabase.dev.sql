-- DEV ONLY: apply to a NEW, synthetic-only Supabase project after review.
-- Not run against Supabase yet. Do not run against production or real financial data.
-- Do NOT expose moneycal_private in Settings > Data API > Exposed schemas.
-- Uses authenticated Supabase UID, explicit grants, owner isolation and atomic CAS batches.
begin;
create schema moneycal_private;
revoke all on schema moneycal_private from public, anon, authenticated;
grant usage on schema moneycal_private to authenticated;

create table public.mc_sync_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  record_key text not null check(length(record_key) between 7 and 200),
  version bigint not null check(version>0),
  is_deleted boolean not null default false,
  payload jsonb,
  changed_at timestamptz not null default now(),
  primary key(user_id,record_key),
  check((is_deleted and payload is null) or (not is_deleted and payload is not null))
);
alter table public.mc_sync_records enable row level security;
revoke all on public.mc_sync_records from public, anon, authenticated;
grant select on public.mc_sync_records to authenticated;
create policy mc_owner_read on public.mc_sync_records
  for select to authenticated using ((select auth.uid())=user_id);

create table moneycal_private.heads (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0
);
create table moneycal_private.receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  batch_id uuid not null,
  payload_hash text not null,
  revision bigint not null,
  recorded_at timestamptz not null default now(),
  primary key(user_id,batch_id)
);
alter table moneycal_private.heads enable row level security;
alter table moneycal_private.receipts enable row level security;
revoke all on moneycal_private.heads, moneycal_private.receipts from public, anon, authenticated;

create function moneycal_private.apply_batch(p_batch_id uuid,p_ops jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  op jsonb;
  k text;
  b bigint;
  d boolean;
  v jsonb;
  current_row public.mc_sync_records%rowtype;
  seen text[] := array[]::text[];
  conflicts jsonb := '[]'::jsonb;
  revision_now bigint;
  receipt moneycal_private.receipts%rowtype;
  fingerprint text;
begin
  if uid is null then raise exception 'authentication required' using errcode='42501'; end if;
  if p_batch_id is null or p_ops is null or pg_catalog.jsonb_typeof(p_ops) <> 'array'
    or pg_catalog.pg_column_size(p_ops)>2000000 then raise exception 'invalid batch'; end if;
  if pg_catalog.jsonb_array_length(p_ops)>1000 then raise exception 'batch too large'; end if;
  fingerprint := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_ops::text,'UTF8')),'hex');
  insert into moneycal_private.heads(user_id) values(uid) on conflict(user_id) do nothing;
  select h.revision into revision_now from moneycal_private.heads h where h.user_id=uid for update;
  select * into receipt from moneycal_private.receipts r where r.user_id=uid and r.batch_id=p_batch_id;
  if found then
    if receipt.payload_hash <> fingerprint then raise exception 'batch ID reused with different payload'; end if;
    return pg_catalog.jsonb_build_object('status','applied','revision',receipt.revision);
  end if;

  for op in select value from pg_catalog.jsonb_array_elements(p_ops) loop
    k := op->>'key'; v := op->'value';
    if pg_catalog.jsonb_typeof(op) <> 'object' or k is null or pg_catalog.length(k)>200
      or not (k like 'entry:_%' or k in ('config:months','config:categories','config:investTypes','config:paymentMethods','config:settings','config:budgets'))
      or k=any(seen) or pg_catalog.jsonb_typeof(op->'baseVersion') is distinct from 'number'
      or (op->>'baseVersion') !~ '^[0-9]{1,15}$'
      or pg_catalog.jsonb_typeof(op->'deleted') is distinct from 'boolean'
      or not (op ? 'value') then raise exception 'invalid operation'; end if;
    seen := pg_catalog.array_append(seen,k);
    b := (op->>'baseVersion')::bigint; d := (op->>'deleted')::boolean;
    if d then
      if k not like 'entry:%' or v <> 'null'::jsonb then raise exception 'invalid deletion'; end if;
    elsif k like 'entry:%' then
      if pg_catalog.jsonb_typeof(v) is distinct from 'object'
        or (v->>'id') is distinct from pg_catalog.substr(k,7)
        or pg_catalog.jsonb_typeof(v->'date') is distinct from 'string'
        or (v->>'date') !~ '^\d{4}-\d{2}-\d{2}$'
        or pg_catalog.jsonb_typeof(v->'amount') is distinct from 'number'
        or (v->>'amount') !~ '^-?[0-9]{1,15}$'
        or pg_catalog.jsonb_typeof(v->'memo') is distinct from 'string'
        or pg_catalog.jsonb_typeof(v->'method') is distinct from 'string'
        or pg_catalog.jsonb_typeof(v->'category') is distinct from 'string'
        or pg_catalog.pg_column_size(v)>65536 then raise exception 'invalid entry payload'; end if;
    else
      if (k in ('config:months','config:categories','config:investTypes','config:paymentMethods') and pg_catalog.jsonb_typeof(v) is distinct from 'array')
        or (k in ('config:settings','config:budgets') and pg_catalog.jsonb_typeof(v) is distinct from 'object')
        or pg_catalog.pg_column_size(v)>262144 then raise exception 'invalid configuration payload'; end if;
    end if;

    select * into current_row from public.mc_sync_records r where r.user_id=uid and r.record_key=k;
    if coalesce(current_row.version,0)<>b or coalesce(current_row.is_deleted,false) or (d and current_row.version is null) then
      conflicts := conflicts || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('key',k,'local',op,'remote',
          case when current_row.version is null then null else pg_catalog.jsonb_build_object('key',k,'version',current_row.version,'deleted',current_row.is_deleted,'value',current_row.payload) end));
    end if;
  end loop;
  if pg_catalog.jsonb_array_length(conflicts)>0 then return pg_catalog.jsonb_build_object('status','conflict','conflicts',conflicts); end if;

  for op in select value from pg_catalog.jsonb_array_elements(p_ops) loop
    k := op->>'key'; b := (op->>'baseVersion')::bigint; d := (op->>'deleted')::boolean;
    insert into public.mc_sync_records(user_id,record_key,version,is_deleted,payload)
      values(uid,k,b+1,d,case when d then null else op->'value' end)
      on conflict(user_id,record_key) do update set version=excluded.version,is_deleted=excluded.is_deleted,payload=excluded.payload,changed_at=pg_catalog.now();
  end loop;
  if pg_catalog.jsonb_array_length(p_ops)>0 then
    update moneycal_private.heads h set revision=h.revision+1 where h.user_id=uid returning h.revision into revision_now;
  end if;
  -- Compact receipt; on ACK, client pulls current rows rather than retaining full transaction history here.
  insert into moneycal_private.receipts(user_id,batch_id,payload_hash,revision) values(uid,p_batch_id,fingerprint,revision_now);
  return pg_catalog.jsonb_build_object('status','applied','revision',revision_now);
end;
$$;
revoke execute on function moneycal_private.apply_batch(uuid,jsonb) from public, anon, authenticated;
grant execute on function moneycal_private.apply_batch(uuid,jsonb) to authenticated;

-- Exposed wrapper has invoker privileges; the definer function is in a non-exposed schema.
create function public.mc_apply_batch(p_batch_id uuid,p_ops jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select moneycal_private.apply_batch(p_batch_id,p_ops); $$;
revoke execute on function public.mc_apply_batch(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.mc_apply_batch(uuid,jsonb) to authenticated;
-- Initial small-ledger snapshot. One SQL statement gives a consistent snapshot;
-- RLS ensures only the authenticated user's rows. Reject oversize rather than truncate.
create function public.mc_pull_snapshot()
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select case when pg_catalog.count(*)>10000
    or coalesce(pg_catalog.sum(pg_catalog.pg_column_size(r.payload)),0)>8000000
    then pg_catalog.jsonb_build_object('status','too_large')
    else pg_catalog.jsonb_build_object('status','ok','rows',
      coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key',r.record_key,'version',r.version,'deleted',r.is_deleted,'value',r.payload) order by r.record_key),'[]'::jsonb))
    end from public.mc_sync_records r
    where r.user_id=auth.uid();
$$;
revoke execute on function public.mc_pull_snapshot() from public, anon, authenticated;
grant execute on function public.mc_pull_snapshot() to authenticated;
commit;
