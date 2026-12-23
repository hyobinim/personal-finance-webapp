-- Read-only hosted verification, to be executed in MoneyCal-sync-dev only.
-- This checks metadata (no financial rows). It is not a substitute for two real auth sessions.
select
  to_regclass('public.mc_sync_records') is not null as records_present,
  to_regclass('moneycal_private.heads') is not null as heads_present,
  to_regclass('moneycal_private.receipts') is not null as receipts_present,
  to_regprocedure('public.mc_apply_batch(uuid,jsonb)') is not null as apply_present,
  to_regprocedure('public.mc_pull_snapshot()') is not null as pull_present;
select n.nspname as schema_name,c.relname as table_name,c.relrowsecurity as rls_enabled
from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
where (n.nspname='public' and c.relname='mc_sync_records')
or (n.nspname='moneycal_private' and c.relname in ('heads','receipts'));
select
  has_table_privilege('anon','public.mc_sync_records','SELECT') as anon_can_read_expect_false,
  has_table_privilege('authenticated','public.mc_sync_records','SELECT') as auth_can_read_via_rls_expect_true,
  has_table_privilege('authenticated','public.mc_sync_records','INSERT,UPDATE,DELETE') as auth_can_write_direct_expect_false,
  has_function_privilege('anon','public.mc_apply_batch(uuid,jsonb)','EXECUTE') as anon_rpc_expect_false,
  has_function_privilege('authenticated','public.mc_apply_batch(uuid,jsonb)','EXECUTE') as auth_rpc_expect_true;
select schemaname,tablename,policyname,roles,cmd,qual
from pg_catalog.pg_policies where schemaname='public' and tablename='mc_sync_records';
