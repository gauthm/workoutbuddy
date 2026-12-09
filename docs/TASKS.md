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

### Implementation details by file

| Area | Work to implement | Behavior to verify |
| --- | --- | --- |
| `public/js/router.js`, `BottomNav.js`, `AppShell.js` | Remove the Coach route, icon, component registration and render branch. Let old `#/coach` links use the router's existing dashboard fallback. Check any navigation layout that assumes the old tab count. | Remaining tabs render and navigate on desktop and mobile. Leaving and resuming a workout still works. |
| `public/js/components/settings/SettingsView.js`, `public/js/api.js` | Remove the AI form and its reference. In `dirty`, `busy`, discard and `saveAll`, remove the AI-specific conditions and patch merge. Delete the provider and coach API wrappers. | The existing settings/profile batch save, validation, discard, logout and **Save and update** still work. |
| `public/sw.js`, `public/css/components.css`, `public/locales/` | Remove the Coach module URLs, provider form and orphaned `AITooltip.js` and its precache entry after checking callers. Remove CSS and keys by reference, including dynamic keys. Preserve generic styles, shared profile labels and workout adjustment copy. | A previously installed service worker updates successfully. There are no failed module loads or missing translations in either language. |
| `server.js`, `src/routes/settings.js`, `src/services/httpSecurity.js` | Remove the route mount, provider handlers, provider setting validators and response flags. Remove the AI limiter and its error branch while retaining the import/reset/backup and program limits. Check provider-specific documentation and request handling comments. | `/api/v1/ai/*` and removed settings endpoints return JSON 404. Supported settings and limits behave as before. |
| `src/routes/sessions.js`, `src/services/` | Remove the advice check and text generation after commit. Delete `aiProvider.js`, `systemPromptBuilder.js`, `actionStreamParser.js`, `coachingAdvisor.js` and `adviceTextGenerator.js` once their callers are removed. Check backend message keys and delete only unused entries. | A successful completion still saves progression and records, returns its deload information, triggers a backup and schedules following sessions. |
| `src/routes/exportImport.js`, `src/db/migrations/` | Remove advice and conversation selects, inserts, deletes, validation rules and counts. Use the same retired-setting filter for settings export and import. Update any Settings data summary displaying retired counts. Add migration `019` if it is still the next number at implementation time. | Old and new exports load through the normal import endpoint. Resets and backup actions complete against the migrated schema. |

Explicitly delete and filter `ai_base_url`, `ai_model`, `ai_api_key`,
`equipment_advice_cooldown_days`, `equipment_advice_max_load_sessions`,
`equipment_advice_min_increment_pct` and `equipment_advice_plateau_sessions`.
Remove the derived `ai_api_key_set` response
field as well and discard it if an imported file contains it. Preserve the
existing policy for unrelated settings. Count only settings actually imported.
Historical SQL still contains the original identifiers because new installations
apply those migrations before the removal migration.

Validate the upgrade and both restore paths.

1. **Upgrade in place.** Build a fixture up to migration 018, add a completed
   workout with sets and progression data, a current program, ordinary settings
   and synthetic coach records. Apply the new migration using the real migrator.
   Compare training rows and foreign-key integrity, confirm removal of the tables
   and keys, and rerun the migrator to check restart behavior.
2. **Restore an old v1 file into the new version.** Include
   `coach_conversations`, `coach_messages`, `equipment_advice` and retired
   settings in the fixture. Verify that only supported data is restored and that a
   malformed workout row still rejects the import atomically. Use a dummy key in
   the fixture and assert it is absent from both storage and HTTP output.
3. **Restore a new v1 file.** Export, restore into a fresh migrated instance and
   compare program state, sessions, sets, personal records, exercise progression,
   preferences and exclusions. The pre-removal importer requires
   `equipment_advice`, so a new export is guaranteed to round-trip through the
   post-removal importer. Rehearse any recovery to pre-removal code with the
   pre-migration SQLite backup and a plan to reconcile later training writes.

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

Use `npm run test:affected -- --list` to review Node coverage. Relevant suites
include `tests/integration/settings_complete.test.js`, `userProfileSettings.test.js`,
`exportImport.test.js`, `apiExports.test.js`, `session.test.js`,
`sessionAdjustment.test.js`, `sessionReset.test.js` and
`tests/unit/httpSecurity.test.js` and `e2eSelection.test.js`. Review the affected
browser selection for settings, updates, sessions, dashboard/navigation and
security. Move any generic focus or keyboard regression test out of the removed
coach suite if it has no equivalent in a retained screen. The exact test set
depends on the final diff because shared navigation can affect several journeys.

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

### Porting sequence and tests

1. **Extract the reusable application entry point on Node.** Separate building
   the API from opening SQLite, migrating, seeding, serving disk files and starting
   the listener in `server.js`. Pass the current database explicitly to the
   route factories that open it at import time. Keep `npm start` and the exported
   Express app used by existing tests working. Inventory file and database
   dependencies before selecting the shared boundary. In particular,
   `sessions.js` and `exportImport.js` call disk-backed backup code, and
   `src/db/migrate.js` and `src/seed/seed.js` read sources at runtime.
   Confirm that the Worker bundle can load the shared application without
   importing `better-sqlite3` or the Node startup and disk-backup modules.
2. **Prove the smallest end-to-end Cloudflare slice.** Publish a disposable
   Worker with Static Assets and a SQLite-backed Durable Object namespace.
   Use one stable object name per environment. Verify `GET /api/v1/settings`
   and a regular request through Express, then carry
   `POST /api/v1/sessions/:id/start`,
   `POST /api/v1/session-exercises/:seId/sets` and
   `POST /api/v1/sessions/:id/complete` through the same object. Include JSON
   parsing, HTTP status, same-origin checks, malformed bodies and read-after-write
   across fresh calls. If the Express bridge fails inside the object, isolate
   the bridge failure and test whether a small Fetch adapter around the same
   service functions solves it before expanding the port.
3. **Pin down the SQL adapter contract.** Test `.get()` for an empty result,
   `.all()` for multiple rows and ordering, `.run()` on inserts, no-op updates
   and ignored inserts, and handling of named, positional and null bindings.
   Check return values for `lastInsertRowid` and `changes` against the Node
   backend. Audit call sites using `.immediate()` and nested transactions before
   mapping them to `transactionSync()`. Force a constraint failure after a
   preceding write and compare rollback on both backends. Send overlapping
   starts, set submissions and completions, and verify status, counters and table
   state against Node. Avoid yielding inside a synchronous transaction.
4. **Bootstrap and upgrade explicitly.** Derive initial schema from the migrated
   Node database and compare tables, indexes, defaults, triggers and foreign
   keys. Load settings defaults, catalog IDs, translations and aliases using
   versioned sources. Verify that initialization can resume after failure and
   that a new code version can upgrade data already in an object. Keep startup
   scheduling outside repeatable schema initialization where it is already
   triggered by API flows. Preserve the VPS's date boundaries in
   `src/services/date.js` and SQL aggregations in `trainingHistory.js`,
   `programReview.js` and `sessions.js`. Compare calendar and progression
   around midnight and a daylight-saving transition.
5. **Convert the rest by domain.** Port program creation/activation and calendar
   first, then equipment/exercises, profile/settings, statistics/bodyweight and
   data management. Compare real HTTP responses against an isolated Node instance
   with the same fixture, including errors and JSON nullability. Publish the
   existing pinned Vue and Chart.js files, icons, manifest and exercise photos
   using existing asset scripts. Check the service-worker URL and scope, asset
   MIME types, missing static paths, version detection and image rendering.
   Keep both runtimes testable until cutover.

Capture a short decision report with fixture size and shape, runtime versions,
CPU measurements for both invocations, response time, row usage and errors per
scenario. Use repeated cold and warm runs with small and grown histories. Record
the largest representative JSON import, how far everyday requests were from
measured limits, and what happens under concurrent requests. If import alone
fails at realistic size, scope a resumable import into staging with validation
before publication and a verified recovery path. Avoid splitting writes directly
into the live dataset. Recheck the plan with that measured implementation cost
before committing to a full port.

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

### Cutover checks and criteria

| Moment | Checks | Decision |
| --- | --- | --- |
| Protected staging | Verify access to the allowed account, expiry during a session, login recovery and logout on desktop and mobile. Cover `/auth/login`, `/auth/logout` and `X-WorkoutBuddy-Logout` where the existing client expects them. Confirm correct security headers, the Vue runtime's CSP requirements, uncacheable authenticated API responses and alternate host coverage. | Proceed to rehearsal when the PWA and API behave consistently through authentication. |
| Restore rehearsal | Export from Node and import into a fresh object. Export from the object into an isolated copy of the post-removal Node release. Compare table counts, representative values and references, including custom exercises, session originals, progression events, unfinished sessions and active program. Verify backup and recovery before import/reset, and measure elapsed time for the cutover window. | Proceed when a round trip preserves training state and the tested restore meets the window. |
| Final copy | Put the VPS into a read-only or maintenance state before taking the final snapshot. Record the source version, backup and export timestamps, checksum and counts. Validate the destination with the same comparisons before updating DNS. Keep writes to the destination closed through checks. | If verification fails, reopen the VPS and investigate before changing traffic. |
| After the switch | Verify DNS/HTTPS, Access, the production API and service-worker version, then enable writes and check a real save and subsequent read. Confirm that stale clients cannot keep writing to the VPS. | Continue on Cloudflare if the production smoke checks pass. |
| Rollback | Before Cloudflare writes, redirect to the preserved VPS. After Cloudflare writes, freeze them, export the latest state, validate it on an isolated Node database and restore to the VPS with its own backup. | Reopen writes only on the active host after validation. |
