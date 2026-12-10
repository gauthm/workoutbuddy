# Tasks

[Documentation home](INDEX.md) · [README](../README.md)

This file contains only ongoing or pending work. Remove completed tasks after validation;
the history remains in Git.

Usage: [README](../README.md). Code navigation: [CODEBASE](CODEBASE.md).
Instructions: [AGENTS](../AGENTS.md).

## 1. Test whether Cloudflare Workers Free can replace the VPS

Use a disposable Cloudflare Free deployment and synthetic data.
The proposed topology is Workers Static Assets for the existing Vue PWA, a thin
HTTP Worker for API requests and one SQLite-backed Durable Object for this single
user. Keep the existing Node deployment available until cutover is approved.
Use Wrangler as a deployment tool without adding a repository npm dependency.
D1 is a secondary option if this design fails for a reason D1 addresses, since its
asynchronous binding would require a wider change to the synchronous access layer.

### Prototype and decision

The disposable feasibility check passed locally and on a deployed
`workers.dev` Worker using Wrangler 4.172.1 and Express 5.3.0. Inside the
SQLite-backed Durable Object, `httpServerHandler(createServer(api))` handled
Express JSON requests. Eight synthetic set writes succeeded, a forced
`transactionSync()` failure rolled back, and the next read returned exactly
the committed rows. Wrangler tail reported 0–1 ms of CPU in the forwarding
Worker and 1–5 ms in the object for those writes. End-to-end write round
trips ranged from 53 to 81 ms. The prototype was protected with a temporary
secret.

The [session prototype](../deploy/cloudflare-prototype/README.md) then ran the
real start, set and completion handlers against two fresh hosted objects with
12 and 312 historical sessions. Each object completed six new sessions with
nine sets per session and preserved those sets after read-back. The checks
cover repeated set submissions, invalid JSON, origin rejection and retained
HTTP errors. Static Assets served the existing Vue runtime. Captured tail
samples show 0–1 ms on the forwarding Worker, 1–4 ms in the object for set
writes and 23–24 ms in the object for the first successful start. First
settings reads including initialization used 29 ms and 56 ms in the object.
The [data check](../deploy/cloudflare-prototype/README.md) passed on the same
hosted topology with a 967,706-byte export containing 322 sessions and 2,862
set records. The test previewed, generated and activated a six-day program,
then verified that a duplicate primary key during restore rolled back all data
changes. A valid restore returned every exported field to the original state.
The legacy catalogue merge uses ordinary scratch tables in the object because
its SQLite authorizer rejects temporary tables. Creation and removal happen
inside the import transaction.

| Hosted operation | Forwarding Worker CPU | Durable Object CPU | SQL rows read | SQL rows written |
| --- | ---: | ---: | ---: | ---: |
| Six-day program preview | 0 ms | 24 ms | 891 | 0 |
| Program generation | 0 ms | 24 ms | 1,474 | 147 |
| Program activation | 0 ms | 3 ms | 120 | 52 |
| Full export | 0–1 ms | 16–31 ms | 4,350 | 0 |
| Successful restore | 0 ms | 119 ms | 61,130 | 16,437 |
| Rejected restore | 0 ms | 143 ms | 60,226 | 16,123 attempted |

These are prototype measurements for the tested fixture, including writes that
were rolled back in the failure case. The gateway had ample CPU headroom in
the sample. A restore is a material part of the daily SQLite write quota, so
measure with larger histories before assuming frequent restores will fit.
Continue with real browser authentication and capture completion metrics on
the same setup.

The Node server and prototype now share all API route registrations. Local
Wrangler validation checked the full catalog, its photo URL mappings, equipment,
statistics, bodyweight, profile and templates. The prototype explicitly uses
`Europe/Paris`. Local and hosted checks covered midnight following both clock
changes. Node defaults to the host timezone. Stored timestamps remain UTC.
The [platform checks](../deploy/cloudflare-prototype/README.md) passed on
Cloudflare with synthetic state. They restored the settings and profile from
both a directly captured bookmark and a named backup created by the normal API.

Cloudflare reported that the account reached the 100,000 daily SQLite write
limit during repeated prototype seeding and restore runs on December 9.
After the UTC reset, the small fixture passed the remaining API and recovery
checks. The hosted static check verified all 1,746 catalog JPEG paths and
decoded six sample images in Chromium. The hosted catalog and exercise-detail
UI also rendered with real photos through the temporary probe.

The [versioned Cloudflare distribution](DEPLOYMENT_CLOUDFLARE.md) has been
published to `workoutbuddy-staging`. It returned HTTP 401 on unsigned HTML
and API requests and served the service worker with the expected security
headers. Its empty seed is ready for the first authenticated API request.
The Zero Trust Access application is active. The staging Worker is configured
with its team domain, AUD tag and the allowed account. Unauthenticated HTML
and API requests still redirect to Access, and the published signing keys
are compatible. After correcting the Worker signing-key fetch in `de59584`,
the user confirmed sign-in, exercise photos, a setting saved across reload,
and Access reauthentication after logout. Expiry during an active PWA session
and the final restore rehearsal remain pending.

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

Proceed to task 2 only if normal workloads fit the Free limits with margin, a
representative import and failure recovery work, and the data layer preserves the
existing transaction semantics. Otherwise record the measured blocker and keep
the VPS. Revisit the architecture only if the measurements show a specific issue
that a different approach could solve.

## 2. Prepare and validate the production cutover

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
