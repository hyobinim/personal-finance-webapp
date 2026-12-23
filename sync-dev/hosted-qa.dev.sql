-- ONLY MoneyCal-sync-dev when it has zero users AND zero ledger rows.
-- PostgreSQL role/JWT-claim simulation, not a real Supabase Auth login.
-- All synthetic INSERT/UPDATE activity occurs in a subtransaction which is
-- deliberately rolled back by a custom exception, even on success.
-- Any failed assertion aborts the statement. No schema change, no COMMIT.
do $qa$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  first_batch uuid := gen_random_uuid();
  first_op jsonb := '[{"key":"entry:e_hostedqa","baseVersion":0,"deleted":false,"value":{"id":"e_hostedqa","date":"2026-12-23","memo":"SYNTHETIC QA","category":"음식","method":"가상","amount":1000}}]'::jsonb;
  second_op jsonb;
  result jsonb;
  retry_result jsonb;
  passed text[] := array[]::text[];
begin
  if (select count(*) from auth.users) <> 0
    or (select count(*) from public.mc_sync_records) <> 0
    or (select count(*) from moneycal_private.heads) <> 0
    or (select count(*) from moneycal_private.receipts) <> 0 then
    raise exception 'Refusing hosted QA: project is not empty';
  end if;
  begin
    insert into auth.users(id,email,aud,role)
      values(a,'mc-qa-'||a::text||'@example.invalid','authenticated','authenticated'),
            (b,'mc-qa-'||b::text||'@example.invalid','authenticated','authenticated');

    execute 'set local role anon';
    perform set_config('request.jwt.claim.sub','',true);
    perform set_config('request.jwt.claims','{"role":"anon"}',true);
    begin
      perform public.mc_pull_snapshot();
      raise exception 'Anonymous pull unexpectedly succeeded';
    exception when insufficient_privilege then
      passed := array_append(passed,'anonymous pull denied');
    end;
    begin
      perform public.mc_apply_batch(gen_random_uuid(),first_op);
      raise exception 'Anonymous apply unexpectedly succeeded';
    exception when insufficient_privilege then
      passed := array_append(passed,'anonymous apply denied');
    end;
    begin
      perform count(*) from public.mc_sync_records;
      raise exception 'Anonymous direct table read unexpectedly succeeded';
    exception when insufficient_privilege then
      passed := array_append(passed,'anonymous direct read denied');
    end;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub',a::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
    if auth.uid() is distinct from a then raise exception 'Auth claim mismatch A'; end if;
    result := public.mc_apply_batch(first_batch,first_op);
    if result->>'status' is distinct from 'applied' or (result->>'revision')::int is distinct from 1 then
      raise exception 'First write failed: %', result;
    end if;
    if (select count(*) from public.mc_sync_records where user_id=a and record_key='entry:e_hostedqa' and version=1)<>1 then
      raise exception 'Owner A row missing after write';
    end if;
    passed := array_append(passed,'authenticated A inserts own row and reads it');
    retry_result := public.mc_apply_batch(first_batch,first_op);
    if retry_result is distinct from result or (select count(*) from public.mc_sync_records)<>1 then
      raise exception 'Idempotent retry failed';
    end if;
    passed := array_append(passed,'exact retry is idempotent');
    second_op:=jsonb_set(first_op,'{0,value,amount}','2000'::jsonb);
    begin
      perform public.mc_apply_batch(first_batch,second_op);
      raise exception 'Different payload with same batch ID accepted';
    exception when raise_exception then
      if sqlerrm not like 'batch ID reused with different payload%' then raise; end if;
      passed := array_append(passed,'reused batch ID with changed payload rejected');
    end;
    begin
      update public.mc_sync_records set version=999 where user_id=a;
      raise exception 'Direct table update unexpectedly succeeded';
    exception when insufficient_privilege then
      passed := array_append(passed,'authenticated direct update denied');
    end;
    begin
      insert into public.mc_sync_records(user_id,record_key,version,is_deleted,payload)
      values(b,'entry:e_spoof',1,false,'{}'::jsonb);
      raise exception 'Direct spoofed owner insert unexpectedly succeeded';
    exception when insufficient_privilege then
      passed := array_append(passed,'spoofed owner direct insert denied');
    end;
    begin
      perform count(*) from moneycal_private.receipts;
      raise exception 'Private receipts accessible';
    exception when insufficient_privilege then
      passed := array_append(passed,'private receipts direct read denied');
    end;

    perform set_config('request.jwt.claim.sub',b::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
    if auth.uid() is distinct from b then raise exception 'Auth claim mismatch B'; end if;
    if (select count(*) from public.mc_sync_records)<>0 or
       jsonb_array_length(public.mc_pull_snapshot()->'rows')<>0 then raise exception 'A data leaked to B'; end if;
    passed := array_append(passed,'B cannot see A via RLS or pull RPC');
    result:=public.mc_apply_batch(first_batch,second_op);
    if result->>'status' is distinct from 'applied' or
       (public.mc_pull_snapshot()->'rows'->0->'value'->>'amount')::int is distinct from 2000 then
       raise exception 'B independent write failed';
    end if;
    passed:=array_append(passed,'same record and batch IDs are independently scoped per user');

    perform set_config('request.jwt.claim.sub',a::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
    if (public.mc_pull_snapshot()->'rows'->0->'value'->>'amount')::int is distinct from 1000 then
      raise exception 'B modification changed A';
    end if;
    passed:=array_append(passed,'A retains own original record after B write');
    result:=public.mc_apply_batch(gen_random_uuid(),second_op||'[{"key":"config:budgets","baseVersion":0,"deleted":false,"value":{}}]'::jsonb);
    if result->>'status' is distinct from 'conflict' or (select count(*) from public.mc_sync_records)<>1 then
      raise exception 'Stale CAS batch not atomic';
    end if;
    passed:=array_append(passed,'stale version rejects entire mixed batch');
    begin
      perform public.mc_apply_batch(gen_random_uuid(),
        '[{"key":"entry:e_invalid","baseVersion":0,"deleted":false,"value":{"id":"e_invalid","amount":"not_a_number"}}]'::jsonb);
      raise exception 'Malformed payload accepted';
    exception when raise_exception then
      if sqlerrm not like 'invalid entry payload%' then raise; end if;
      passed:=array_append(passed,'malformed transaction payload rejected');
    end;
    result:=public.mc_apply_batch(gen_random_uuid(),
      '[{"key":"entry:e_hostedqa","baseVersion":1,"deleted":true,"value":null}]'::jsonb);
    if result->>'status' is distinct from 'applied' or
        (public.mc_pull_snapshot()->'rows'->0->>'deleted')::boolean is distinct from true then
      raise exception 'Tombstone write failed';
    end if;
    passed:=array_append(passed,'deletion creates versioned tombstone');
    result:=public.mc_apply_batch(gen_random_uuid(),jsonb_set(first_op,'{0,baseVersion}','2'::jsonb));
    if result->>'status' is distinct from 'conflict' then raise exception 'Resurrection accepted'; end if;
    passed:=array_append(passed,'deleted record cannot be silently resurrected');

    -- Raise the sentinel only after every check. Exception handler rolls back
    -- ALL writes in this nested block, including the two temporary auth rows.
    raise exception using errcode='MC001',message='intentional rollback of synthetic hosted QA';
  exception when sqlstate 'MC001' then
    null;
  end;
  if current_user <> session_user then execute 'reset role'; end if;
  if (select count(*) from auth.users) <> 0
     or (select count(*) from public.mc_sync_records) <> 0
     or (select count(*) from moneycal_private.heads) <> 0
     or (select count(*) from moneycal_private.receipts) <> 0 then
     raise exception 'Rollback verification failed';
  end if;
  passed:=array_append(passed,'all synthetic auth and ledger rows rolled back');
  perform set_config('moneycal.qa.result',jsonb_build_object('status','PASS','count',cardinality(passed),'checks',passed)::text,true);
end
$qa$;
select current_setting('moneycal.qa.result',true)::jsonb as hosted_qa_result;
