# Cloudflare session prototype

The Worker serves the existing browser files through Static Assets and forwards
authenticated API requests to one SQLite-backed Durable Object. The object
mounts the same Express API route map as Node. The prototype uses generated
training data only. The VPS remains the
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
node check-platform.js "$WB_PROBE_ORIGIN" .generated/secrets.json --pitr
node check-assets.js "$WB_PROBE_ORIGIN" --secrets .generated/secrets.json
```

Run the session check first to record progression. The data check previews and
activates a six-day program, forces a constraint error after import writes have
begun, checks the rollback through a new export, then restores the original
snapshot and compares the exported state. Prototype response headers report
the application SQL rows read and written for each JSON response. A rejected
transaction may report attempted writes that were rolled back.

The platform check also reads the catalogue, inventory, stats, bodyweight,
profile and templates via the shared routes. It checks Paris date boundaries
across both daylight-saving transitions. The hosted `--pitr` check bookmarks
the object, changes synthetic settings and profile, then restores and compares
both records. To exercise the shared named backup provider, deploy the probe
with `--var PROBE_NAMED_BACKUPS:1` and use `--named-pitr` instead. Omit both
recovery options on local Wrangler, where bookmarks are unavailable.

The asset check verifies all 1,746 catalog JPEG paths and decodes representative
files in Chromium using the existing Playwright runtime. With the prototype
secret, it also renders the catalog and an exercise detail. Use
`--assets-only` to validate hosting without making API calls or initializing
the database. Catalog photos are deployed from `public/exercises/images/`
through Static Assets. A JSON restore contains data and catalog references.

Use the trace's `executionModel` and `cpuTime` fields to distinguish the
forwarding Worker from the Durable Object. Keep fixture and trace files within
`.generated/`. Delete the disposable Worker once its results are recorded.
`wrangler delete "$WB_PROBE_NAME"` removes its synthetic object state.
