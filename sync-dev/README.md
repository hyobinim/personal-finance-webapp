# MoneyCal cloud sync · development branch

**Status: design approved; synthetic proof of concept · not production-ready**  
2026-12-23 · `feature/cloud-sync-dev` · Cloudflare frontend + Supabase Free + email/password login (user-selected).

The original `blank.html`, `index.html`, current deployment, FLOW site and personal localStorage are not modified by this branch's new files. No real financial data, credentials or personal accounts are included. This is a separate engineering checkpoint, not a working cloud-connected MoneyCal UI.

## Existing structure and reason for change
The public blank HTML contains `state = {months, categories, investTypes, paymentMethods, settings, budgets, entries}`; `loadState()` and `saveState()` serialize the whole state to one origin-specific localStorage key. Startup currently persists local state; therefore a cloud integration must explicitly avoid initializing/overwriting a cloud account with local defaults. The public version exports CSV, not a confirmed full-state JSON backup. Inspect any user-supplied JSON schema locally before migration. Never use CSV alone to claim all settings and recurring groups were preserved.

Transaction IDs are timestamp-based (`e_...`) and groups preserve `inst_` / `rg_` semantics. Keep existing IDs when importing; use UUID-based new IDs to avoid simultaneous device collisions. Billing previews are derived and must NOT be inserted as separate transactions.

## Technology decision
- Cloudflare continues serving the static frontend. Supabase Auth provides email/password sessions; user identity derives from authenticated JWT, never a client-selected owner ID.
- Supabase Postgres provides owner-scoped records and atomic compare-and-swap (CAS). A private schema hosts the privileged function; an exposed invoker wrapper has authenticated-only execution. Direct frontend writes are denied; owner-only reads use RLS. Apply the SQL to a NEW test project only after review and run integration tests before any actual data.
- Firebase has built-in offline persistence but same-document last-write-wins requires conflict safeguards. D1 is generous on storage but requires more custom auth and sync API work. 
- Supabase Free database size is 500 MB per project, not per user. Free projects may pause with low activity. As measured from the public demo, 32 transactions + config serialize to 6,716 bytes; the entries array is 3,907 bytes (~122 bytes per entry). This is JSON size, NOT database disk consumption. Assuming 2 KB per transaction including overhead as an illustration, 100,000 transactions would be ~200 MB before other tables/receipts. Monitor actual table/index usage and avoid attaching receipts/photos in this version.

Official references:
- [Cloudflare D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Supabase pricing](https://supabase.com/pricing) · [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [API keys](https://supabase.com/docs/guides/getting-started/api-keys) · [database functions](https://supabase.com/docs/guides/database/functions)
- [Firestore pricing](https://firebase.google.com/docs/firestore/pricing) · [Firestore offline behavior](https://firebase.google.com/docs/firestore/manage-data/enable-offline)

## Proposed state and sync contract
- `mc_sync_records(user_id, record_key, version, is_deleted, payload, changed_at)`: one record per `entry:<existing-or-new-id>`; one config record for each of months, categories, investTypes, paymentMethods, settings, and budgets. Arrays remain ordered as in the existing app. Treat one config object as a conservative conflict unit; do not silently merge.
- `moneycal_private.heads`: revision and per-user serialized update lock.
- `moneycal_private.receipts`: unique (user_id, batch_id) + payload digest + acknowledged revision. Compact receipts avoid duplicating financial records in audit logs. No pruning of receipts/tombstones until a safe offline retention and migration policy exists.
- `mc_apply_batch`: every operation includes record key, prior version, payload, delete flag. Whole series edit is atomic; wrong version returns both local and server values for that user's records, commits none. Same batch ID and payload can be retried without duplication; different payload with same batch ID is rejected. Deleted IDs cannot be resurrected silently.
- `mc_pull_snapshot`: authenticated, RLS-protected consistent full snapshot for small demo ledgers; oversized responses are blocked, not truncated. Incremental pulls by cursor and a staged import protocol are required before large-ledger migration.
- Real integration: on first login pull before offering import. Never send default data automatically. For new accounts only after confirmation, stage a synthetic or empty initial state. On each local commit persist desired state and an outbox in a separate IndexedDB namespace; save exact UUID batch and payload before request; acknowledge after success. Pull again after a write, on focus, connection recovery, and initially modest foreground polling; tune and add private realtime notification later. Never cache API/auth responses in service worker.
- Offline: first login and first cloud load need network. On a trusted device an explicitly approved cache can support offline read/write after prior login. Browser storage can be evicted and app background execution is not guaranteed; sync resumes on reconnect while app active or reopening it. On conflict, freeze the conflicting batch and offer local/server values + intentional resolution (new batch against current server revision) without discarding other unsynced changes.
- JSON import: full state export at original origin first, independently store immutable backup, validate schema/duplicate IDs, show count and balances, dry-run against empty separate test account; retain all IDs and repeat groups. If schema unknown or IDs missing, stop rather than guess; do not de-duplicate by amount/date alone. Detect exact reimports, do not silently overwrite conflicts. Promote only after comparison of source/target entries and settings; keep original app and backup intact.

## Security and privacy gates
- Only project URL and browser publishable key in client config, never service role/secret key, DB password or account password in GitHub/chat. Password entered on authentication UI; no personal data in public repo. Disable open signup during beta; create two synthetic test accounts in test Supabase project. HTTPS, scoped auth sessions, RLS plus least privilege, validation, XSS/output encoding audit, CSP, no sensitive console/analytics logs. Client caches are not end-to-end encryption; trusted-device opt-in and explicit safe cache cleanup are required. Add MFA and independent backups before relying on it for real finances.
- IndexedDB account-key separation is a local organization mechanism, NOT an authentication boundary; a shared or compromised browser remains a risk. Sign out safely, prevent pending deletion, ask before local cleanup.
- This draft SQL was not executed against PostgreSQL/Supabase. Security policies are design and code only; test anonymous denial, cross-user reads and writes, RPC payload spoofing, malformed inputs, concurrent transactions, backups/restore in hosted dev before live use. Do not expose the private schema.

## Work completed and verified
- Existing public code inspected. Timestamp-based IDs, eager default save, CSV-only export and whole-state overwrite identified as migration risks.
- `protocol.mjs`: synthetic protocol/record conversion, UUID IDs, CAS, batch retry and tombstones.
- `cloud-adapter.mjs`: injectable Supabase SDK adapter for email/password auth + RPC calls; separate IndexedDB outbox API. No dependency tied to a live project yet.
- `supabase.dev.sql`: proposed dev-only DB schema and RLS/RPC. SQL execution and actual authorization still unverified.
- Node test: `node --test sync-dev/*.test.mjs` — **15 passed / 0 failed**. Tests simulate two separate clients, independent edits, conflict, retry, stale deletion, atomic recurring group, settings conflict, duplicate import, synthetic account isolation, new IDs, persisted offline batch, login/RPC shape, safe key/config and snapshot handling. Mock server identity isolation is not production auth.
- Chromium local artifact check `outbox-browser-test.html`: reopened IndexedDB, restored synthetic pending data, separated account keys, blocked deleting a dirty pending batch, removed clean data. PASS. This is not iOS testing or a complete offline web app.

## Next checkpoints (not completed)
- Create separate Supabase dev project, review and execute SQL, configure email authorization; test two synthetic accounts against actual RLS/RPC.
- Wire the adapter to a COPY of MoneyCal demo UI, integrate outbox save/retry/foreground sync, conflict dialog, initial setup, import/export/rollback and app shell service worker; test actual UI and all existing animation, totals, calendar, list, statistics, repeating/instalment behavior.
- Separate Cloudflare dev preview (not the production deploy). Compare Chrome/Safari/iOS Home Screen use, offline/reconnect, other-account access denial, backup restore. No real credentials or data in public files.
- Only after user approval and full verification decide whether to migrate original local data or merge/deploy. Update Notion portfolio with observed evidence; do not claim the cloud implementation is complete now.

## Checkpoint 2 · 2026-12-23 — separate web app integration
This section supersedes the initial prototype status above. **Still synthetic-only, not deployed.**
- User created a new Free project called MoneyCal-sync-dev. The dashboard showed Healthy. The user reported SQL Editor returned Success. No rows returned after executing the migration. Hosted object metadata, actual Supabase email login, Data API authorization and RLS with two real sessions remain unverified. The Supabase connector was connected, but its database tools were unavailable in the current session. No hosted financial records were read or written by the assistant.
- The actual public blank template was verified against GitHub blob 678713cc451b804895f02cdfa0ae1faa47c2919a. The build transforms only a copy into `sync-dev/dist`. It does not overwrite the existing main app, original HTML, personal browser storage, demo or landing page.
- `session.mjs`: persists an account-and-project-scoped development journal, retains exact pending batch before transmission, predicts acknowledged versions, pulls when locality is clean and never silently overwrites concurrent edits. Debounced save, manual retry, foreground/reconnect and 15-second visible-page polling are wired. Conflicts stop sync; backup and explicit remote selection are supported. Multi-tab journal races are blocked with Web Locks. No cloud guest data transfer is automatic.
- `cloud-ui.mjs` / `build.mjs`: existing dashboard/calendar/list/stats/animation code kept intact; added a slim mauve sync panel, email/password tester login, sync status, backup/import, explicit logout, UUID new transaction/group/payment IDs. Supabase SDK is bundled locally with a pinned package lock; credentials are not committed. Only the latest public blank source is used.
- `backup.mjs`: state or explicit backup format, validation before rendering, same ID deduplication, conflict rejection. Non-empty imports with different settings are blocked instead of overwritten. No real personal backup was inspected.
- `sw.js`: caches static development shell only; never caches API/auth responses. For this safety-first beta, tokens are in memory and page reopening requires an online login. Changes captured while an authenticated page is offline are journaled. Offline restart of authenticated access, browser eviction, multi-device real-network and iOS Home Screen tests remain pending. Development journal uses synchronous account-scoped localStorage instead of the first IndexedDB prototype to close the immediate tab-close gap; it is not encrypted at rest and is not for real data. Production-grade persistence and migration must be reviewed.
- Local `npm test` results: **24 passed / 0 failed**, including actual PostgreSQL (PGlite/WASM) executing the migration with a synthetic auth schema; anonymous RPC denial, authenticated RLS isolation, direct writes denied, exact request replay, same-ID different request rejection, stale edit blocked, atomic conflict, deleted record resurrection blocked. This is actual database-engine testing, not hosted Supabase Auth/PostgREST verification.
- Initial UI run exposed a timing issue: deferred bundle executed while DOM was interactive, before the original MoneyCal DOMContentLoaded callback created its bridge. Fixed the initialization hook to wait for the bridge's original callback. Browser QA is recorded separately; no claim of production compatibility.
- `verify.dev.sql`: read-only hosted metadata check to run on the designated dev project when access is available. Next: verify the metadata, then two distinct synthetic hosted accounts with real email auth sessions, denial/ownership tests, two devices, actual offline reconnection, security review, separate Cloudflare preview. Retain original live app until user approves release.

### Reproduce (development only)
From this branch root:
```sh
cd sync-dev
npm ci
npm test
npm run build
```
Serve only `sync-dev/dist` from a separate origin; no production deployment is configured. The base blank app is usable without signing in for a portfolio preview; the existing separate public demo is unchanged. Supply the development project's HTTPS URL and publishable key, never secret/service role keys or database password. Test accounts only. Browser smoke uses intercepted fake responses (`npx playwright install chromium` then `node browser-smoke.mjs`, or set CHROMIUM_PATH).

### Chromium mobile browser verification
PASS (390 × 844 viewport, two separate browser contexts with intercepted synthetic authentication and RPC responses): logged-in sync panel, JSON import, second context retrieves the same transaction, ledger calendar/list and stats tabs render, real entry-form input while server requests fail, retry on network restoration, second context retrieves both transactions. Original localStorage sentinel was unchanged. No actual iPhone/iPad/Supabase Auth session was tested. No live deployment was performed.
