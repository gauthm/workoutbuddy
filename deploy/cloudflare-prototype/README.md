# Cloudflare session prototype

The Worker serves the existing browser files through Static Assets and forwards
authenticated API requests to one SQLite-backed Durable Object. The object
mounts the shared Express setup and WorkoutBuddy session, set, program and data
routers. The prototype uses generated training data only. The VPS remains the
live app. The prototype runs imports transactionally, with filesystem backup
hooks replaced by disposable stubs. Point-in-time recovery is tracked separately
in the [cutover plan](../../docs/TASKS.md).

From the repository root, install the locked dependencies and browser assets
with Node 24, then generate a fresh fixture. Use `small` for 12 historical
sessions or `grown` for 312. Both include the full exercise catalog and six
planned sessions.

```sh
cd deploy/cloudflare-prototype
umask 077
mkdir -p .generated
node generate-fixture.js --size grown --as-of "$(date +%F)" > .generated/fixture.json
node -e 'console.log(JSON.stringify({ PROBE_KEY: require("node:crypto").randomBytes(32).toString("base64url") }))' > .generated/secrets.json
```

In an authenticated Wrangler shell, use a fresh Worker name and set
`WB_PROBE_ORIGIN` to its exact HTTPS URL on your `workers.dev` subdomain.
Deploy and start the trace stream.

```sh
wrangler deploy --name "$WB_PROBE_NAME" --var "PROBE_ORIGIN:$WB_PROBE_ORIGIN" --secrets-file .generated/secrets.json
wrangler tail "$WB_PROBE_NAME" --format json > .generated/tail.json
```

Run the checks in a second terminal from the same directory. The checks
complete the six planned sessions, so use a fresh Worker for another cold run.

```sh
node check-session.js "$WB_PROBE_ORIGIN" .generated/secrets.json .generated/fixture.json
node check-data.js "$WB_PROBE_ORIGIN" .generated/secrets.json .generated/fixture.json
```

Run the session check first to record progression. The data check previews and
activates a six-day program, forces a constraint error after import writes have
begun, checks the rollback through a new export, then restores the original
snapshot and compares the exported state. Prototype response headers report
the application SQL rows read and written for each JSON response. A rejected
transaction may report attempted writes that were rolled back.

Use the trace's `executionModel` and `cpuTime` fields to distinguish the
forwarding Worker from the Durable Object. Keep fixture and trace files within
`.generated/`. Delete the disposable Worker once its results are recorded.
`wrangler delete "$WB_PROBE_NAME"` removes its synthetic object state.
