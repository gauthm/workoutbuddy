# Tasks

[Documentation home](INDEX.md) · [README](../README.md)

This file contains only ongoing or pending work. Remove completed tasks after validation;
the history remains in Git.

Usage: [README](../README.md). Code navigation: [CODEBASE](CODEBASE.md).
Instructions: [AGENTS](../AGENTS.md).

## 1. Remove the AI Coach and release on the VPS

This is an independently releasable application change. It covers the chat,
provider integration, generated equipment advice and stored coach data. Preserve
the program generator, starting-load suggestions, session adjustments, progression,
deload, exercise replacement, equipment calculations and scheduling.

### Implementation

1. **Remove the browser feature.** Delete the components under
   `public/js/components/coach/` and the AI provider form in
   `public/js/components/settings/`. Remove the Coach route and navigation items,
   the Coach-specific `KeepAlive` behavior in `AppShell.js`, API client methods,
   coach-only styles and French and English translation keys. Audit shared modal,
   viewport and mobile keyboard logic before pruning it. Remove deleted modules
   from the service-worker precache and increment `CACHE_NAME`. Check where an old
   Coach bookmark lands, and verify an installed PWA updates from the previous release.
2. **Remove server code.** Unmount and delete `src/routes/ai.js`, remove provider
   connection and model discovery endpoints and AI settings from
   `src/routes/settings.js`, and prune the AI branch of `httpSecurity.js`.
   In `src/routes/sessions.js`, remove the post-completion
   `runAllSignalChecks` and `generatePendingAdviceTexts` calls and unused values
   returned by the completion transaction. Delete the provider, prompt builder,
   streaming parser and advice services after checking their callers.
   Keep the shared import limits and the session completion transaction,
   its backup and subsequent scheduling. Remove unused backend message keys.
3. **Remove stored coach data.** Add the next SQL migration. Drop
   `coach_message` before `coach_conversation`, drop `equipment_advice`, and
   delete the retired AI provider and equipment-advice settings including the API
   key. Leave numbered migrations intact. Update the import, export, backup
   reporting and reset paths that reference those tables or settings. Continue to
   accept existing v1 JSON exports. Ignore retired arrays and setting keys on
   import, remove them from required fields and emit only supported fields in new
   v1 exports. Check that the retired keys cannot be reintroduced through settings
   updates or import. Older private backups can still contain the former provider
   key and chat history and should be handled as private archives.
4. **Prune obsolete tests and documentation.** Delete coach-only tests and
   fixtures. Update shared settings, data, security and browser tests where
   they cover retained behavior. Remove the coach domain and stale mappings
   from test selectors. Replace the settings-and-coach guide with a settings
   guide and update inbound links, README, documentation index, code index and
   affected authentication, mobile, configuration and testing guides.

### Acceptance and delivery

- Exercise a fresh database and an isolated pre-removal database populated with
  workouts, progression and coach data. After migration, verify that workout
  records are intact, the retired tables and keys are gone, and importing an old
  JSON export restores training data without restoring retired fields.
  Round-trip a new export and check both reset paths.
- Verify that removed API paths return the normal JSON 404. Check the ordinary
  settings sheet, starting and completing a workout, and the calendar on desktop
  and mobile. Include the service-worker update journey because installed clients
  can still have the deleted modules cached. Choose affected Node and browser
  tests after reviewing the diff. Follow the repository's isolated fixture rules.
- Commit and push after validation. On the VPS, back up SQLite before applying
  the migration, then use the installed distribution's backend release procedure.
  Verify service health, served frontend version and authenticated access. For
  rollback, pair the previous code with the pre-migration database or account for
  training writes from after the release before reverting. Follow the
  [Linux deployment guide](DEPLOYMENT_LINUX.md) or
  [Docker deployment guide](DEPLOYMENT_DOCKER.md), as applicable.

## 2. Test whether Cloudflare Workers Free can replace the VPS

Start after task 1. Use a disposable Cloudflare Free deployment and synthetic data.
The proposed topology is Workers Static Assets for the existing Vue PWA, a thin
HTTP Worker for API requests and one SQLite-backed Durable Object for this single
user. Keep the existing Node deployment available until cutover is approved.
Use Wrangler as a deployment tool without adding a repository npm dependency.
D1 is a secondary option if this design fails for a reason D1 addresses, since its
asynchronous binding would require a wider change to the synchronous access layer.

### Prototype and decision

1. **Prove the HTTP and SQL path.** Route `/api/v1` through the Worker to the
   single Durable Object and try the documented Node HTTP bridge with Express in
   the object. Inject its storage into the affected route handlers instead of
   having them open the Node database at module load. Keep the existing SQLite
   entry point for Node and use `ctx.storage.sql.exec()` and `transactionSync()`
   for Cloudflare. Establish the behavior of positional and named arguments, missing
   rows, inserted IDs, affected-row counts, nested transactions and rollback.
   SQLite metering counters are not a substitute for application-level affected
   row counts. Prove a multi-table write by starting a session, recording a set
   and completing the session. Preserve status codes, JSON errors and origin checks.
   [Express on Workers](https://developers.cloudflare.com/workers/tutorials/deploy-an-express-app/) ·
   [Durable Object SQLite API](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)
2. **Prove persistence and initialization.** Bootstrap the new object with a
   schema derived from a freshly migrated Node database plus the seed catalog,
   defaults and alias data. Keep SQL schema sources versioned and check parity
   with the Node schema. Keep future upgrade logic explicit and idempotent.
   Verify foreign-key constraints and cascades, especially around the table
   rebuild in migration 018. Test that initialization and scheduling are safe
   after eviction, restart and repeated requests. Match the VPS calendar behavior
   around local midnight and daylight saving time, including code using SQLite's
   `localtime` modifier.
3. **Measure on the hosted Free plan.** Use representative synthetic history
   and an import sized from production metadata, without uploading actual training
   data to the prototype. Measure the gateway and the Durable Object separately
   on cold and warm runs. Exercise program generation and activation at six days
   per week, session and set writes, completion and progression, dashboard and
   statistics, export, import and reset against disposable state. Record CPU,
   latency, rows read and written, and quota failures. Force an import failure and
   verify that the previous data survives, then retry. Also check that catalog
   assets bypass Worker execution and that an unknown API URL returns JSON 404.
   The Worker Free limit is 10 ms CPU per HTTP invocation. The Durable Objects
   documentation lists 30 seconds by default and refers back to plan-specific
   Workers limits. Treat successful measurements on the Free deployment as the
   decision criterion.
   [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) ·
   [Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/) ·
   [Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) ·
   [Static Assets limits](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)

Proceed to task 3 only if normal workloads fit the Free limits with margin, a
representative import and failure recovery work, and the data layer preserves the
existing transaction semantics. Otherwise record the measured blocker and keep
the VPS. Revisit the architecture only if the measurements show a specific issue
that a different approach could solve.

## 3. Prepare and validate the production cutover

1. **Protect the deployment.** Configure Cloudflare Access for the single user
   with MFA and protect the intended hostname and any alternate URLs. Close or
   protect preview and `workers.dev` entry points. Verify that unauthenticated
   requests cannot read or modify API data. Adapt the current Authelia-specific
   login and logout integration in `public/js/api.js` and `public/sw.js`.
   Exercise session expiry, login, logout, PWA updates and deep links on desktop
   and mobile. Avoid caching authenticated API responses.
   [Cloudflare Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)
2. **Replace filesystem backups.** Define how the Settings backup action and the
   pre-import and pre-reset backups work in the new runtime. Test point-in-time
   recovery on disposable state and keep a portable JSON export outside Cloudflare.
   Document how to restore the export both on Cloudflare and on the post-coach
   Node release. Include deployment, quota monitoring and rollback in the guides.
   [Point-in-time recovery](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#pitr-point-in-time-recovery-api)
3. **Rehearse and switch.** On an authenticated staging deployment, rehearse a
   restore with synthetic data. For the actual cutover, pause VPS writes, take a
   consistent SQLite backup and export the final JSON from the post-coach app.
   Import into the protected production Durable Object. Compare table counts and
   selected records for equipment, sessions, sets, personal records, active
   program, progression, bodyweight, exclusions and calendar. Switch the domain
   only after those checks pass. Confirm the served PWA version, health and
   authenticated use from the production URL on desktop and mobile.
4. **Retain a tested rollback path.** Keep the VPS and its pre-cutover database
   available. If writes have landed in Cloudflare, pause them and verify a fresh
   export can restore those writes on the VPS before switching traffic back.
   Keep the VPS until the cutover and recovery path have been verified.
