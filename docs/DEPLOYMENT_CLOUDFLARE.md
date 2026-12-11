# Deploy WorkoutBuddy on Cloudflare Workers

[Documentation home](INDEX.md) · [README](../README.md)

The Cloudflare distribution uses Workers Static Assets and one SQLite-backed
Durable Object. Cloudflare Access protects browser sessions, and the Worker
verifies the signed Access assertion before forwarding API requests. The
application calendar uses the configured timezone and stored timestamps stay
in UTC. Keep the existing instance available for backup and rollback during
a cutover.

## Requirements

- Node.js 24 LTS and dependencies from the repository lockfile.
- A Cloudflare account with Workers, a `workers.dev` subdomain,
  and Zero Trust enabled for Access. A custom hostname must be in a
  Cloudflare-managed zone for the Custom Domain procedure below.
- Wrangler authenticated for deployment and access to manage the selected
  application's Access policy in the dashboard.

The repository does not require adding Wrangler as a project dependency.
Use an installed Wrangler or invoke the validated version with
`npx --yes --package=wrangler@4.172.1 -- wrangler`. To authorize in a browser
of your choice, run `wrangler login --no-browser` and open the printed URL.
[Workers CLI setup](https://developers.cloudflare.com/workers/get-started/guide/)

## Prepare the release

From the repository root, build the deployment's empty schema and catalog in
memory and install the pinned static resources.

```sh
npm ci
node scripts/download-vendors.js
node scripts/download-exercise-images.js
node scripts/download-exercise-images.js --check
umask 077
mkdir -p deploy/cloudflare/.generated
node deploy/cloudflare/generate-fixture.js --size empty > deploy/cloudflare/.generated/seed.json
cd deploy/cloudflare
```

The Worker applies the seed on the first authorized API request and checks the
database schema version on later starts. A release that changes the SQLite schema
needs a tested Durable Object upgrade for existing instances. Keep the Worker
name, class and object name stable across ordinary releases. Deploy the build
from the current commit with both the seed and static files present.

## Deploy and protect the Worker

Set `WB_ORIGIN` to the exact HTTPS application URL, with no trailing slash. The
versioned configuration uses the name `workoutbuddy` and its `workers.dev`
route. Preview URLs are disabled. Set `WORKOUTBUDDY_TIME_ZONE` in
`deploy/cloudflare/wrangler.jsonc` to the IANA timezone for your training calendar.

After renaming the account's `workers.dev` subdomain, redeploy the same Worker
with the new `PUBLIC_ORIGIN`, then confirm the Access audience for the new URL.
Keep the Worker name, Durable Object class and object name so the database
stays attached. Users should open or reinstall the PWA from the new URL.

```sh
wrangler deploy --var "PUBLIC_ORIGIN:$WB_ORIGIN"
```

In the Cloudflare dashboard, protect the Worker through **Workers & Pages →
workoutbuddy → Access** or an existing account-wide Access policy. Allow only
the intended user's email.
Require MFA through the configured Access policy or identity provider. Record
the team domain and the application's AUD tag. Configure the Worker with those
values and the same allowed email. Use the same values on subsequent deployments
unless replacing the Access application. [Cloudflare Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)

Create `.generated/access.json` locally with mode `0600` using this shape.
Git ignores `.generated/`. Keep account-specific Access values and personal
backups out of version control. The build seed contains only the catalog and
default settings.

```json
{
  "ACCESS_TEAM_DOMAIN": "example.cloudflareaccess.com",
  "ACCESS_AUDIENCE": "application-aud-tag",
  "ACCESS_ALLOWED_EMAIL": "owner@example.com"
}
```

```sh
wrangler deploy --var "PUBLIC_ORIGIN:$WB_ORIGIN" --secrets-file .generated/access.json
```

After deployment, verify in a browser that an unauthenticated API request is
redirected or rejected, then sign in and open the dashboard and an exercise
detail. Test a synthetic session save, logout, a subsequent protected API request,
and session expiry in the PWA on desktop and mobile. Verify preview URLs and
alternate routes through the same Access policy, or leave them disabled. Browser
libraries, icons and catalog images are Static Assets. A backup import needs
only the catalog references, and a release publishes the JPEGs separately.
[Access session management](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/)

On December 11, 2026, the production release tagged `git-12480cf` returned HTTP 200
for the authenticated settings and statistics endpoints. In disposable desktop and mobile
Chromium contexts, removing the Access cookies from an already-open page controlled by
the production service worker caused the next API request to return the page to the portal.

## Validate with the disposable Worker

The production Worker and disposable test Worker live in `deploy/cloudflare/`.
Use `wrangler.jsonc` for production and pass `--config wrangler.probe.jsonc` to
Wrangler from that directory for synthetic checks. Both Workers use the same
SQLite adapter.

Generate the test fixture from the repository root.

```sh
umask 077
mkdir -p deploy/cloudflare/.generated/probe
node deploy/cloudflare/generate-fixture.js --size small > deploy/cloudflare/.generated/probe/fixture.json
```

Keep the probe fixture and its `PROBE_KEY` secrets JSON in
`deploy/cloudflare/.generated/probe/`. Run `check-session.js`, `check-data.js`,
`check-platform.js` and `check-assets.js` from `deploy/cloudflare/` against
the probe URL. Run the session check before the data check.

## Data, quotas and recovery

- The **Data** settings retain JSON export and import. Use a disposable object
  for synthetic rehearsals. Compare exports after restoration and
  check the active program, exercises and series. Give the larger restore its
  own quota window. A synthetic 322-session test consumed 16,437 SQLite writes
  on import.
  Initialization, indexes and repeated or rejected writes also contribute to
  account usage. Watch the daily quota in Cloudflare before retrying.
  [Durable Object pricing and quotas](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- **Back up** records a point-in-time bookmark in the Durable Object. Keep a
  portable JSON export outside Cloudflare as well. A bookmark restores the
  whole object and applies only during Cloudflare's recovery window. Use a
  separate disposable object to rehearse recovery from a bookmark.
  [Cloudflare point-in-time recovery](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#pitr-point-in-time-recovery-api)
- For an operator recovery, stop user writes and export the current state when
  possible. Temporarily deploy the target environment with
  `--var RECOVERY_ENABLED:1` alongside the existing origin and Access variables.
  In an authenticated browser on the app origin, get
  `/api/v1/admin/backups` and choose the intended name. POST JSON
  `{"name":"the-selected-name"}` to that same endpoint. The object restarts as
  part of recovery, which can disconnect the POST. Reload and verify the restored
  state before reopening writes. Deploy again without the recovery flag.

## Use a custom hostname

Create an Access application for the custom hostname or confirm that an existing
policy covers it, and collect its AUD tag. Add a
Custom Domain route to `deploy/cloudflare/wrangler.jsonc` for the intended host,
for example `"routes": [{"pattern":"workout.example.com","custom_domain":true}]`.
Disable `workers_dev` when switching to the custom hostname, and keep
`preview_urls` disabled. Deploy with the
production origin and matching Access values. Set up and rehearse using a
dedicated hostname before switching the live hostname if it is in use.
[Workers Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)

For cutover, pause writes on the VPS, make a consistent SQLite backup outside
normal retention and download the latest WorkoutBuddy JSON export. Import into the
protected production object. Check the active program, session and set counts,
progression, profile, bodyweight, exercise details, PWA update, and login/logout.
Switch traffic only after validation. If rolling back after writes were accepted
on Cloudflare, freeze Cloudflare writes first, restore its latest JSON export to
an isolated Node instance, verify the data and restore the validated state on the
VPS before reopening writes there. Keep each environment's backups private.
