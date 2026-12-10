# Deploy WorkoutBuddy on Cloudflare Workers

[Documentation home](INDEX.md) · [README](../README.md)

The Cloudflare distribution uses Workers Static Assets and one SQLite-backed
Durable Object. Cloudflare Access protects browser sessions, and the Worker
verifies the signed Access assertion before forwarding API requests. The
application calendar uses the configured timezone and stored timestamps stay
in UTC. The existing VPS remains the live deployment until staging and the
cutover checks pass. See [current validation](TASKS.md).

## Requirements

- Node.js 24 LTS and dependencies from the repository lockfile.
- A Cloudflare account with Workers, a `workers.dev` subdomain for staging,
  and Zero Trust enabled for Access. The production hostname must be in a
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
mkdir -p deploy/cloudflare/.generated
node deploy/cloudflare-prototype/generate-fixture.js --size empty > deploy/cloudflare/.generated/seed.json
cd deploy/cloudflare
```

The Worker applies the seed on the first authorized API request and checks the
database schema version on later starts. A release that changes the SQLite schema
needs a tested Durable Object upgrade for existing instances. Keep the Worker
name, class and object name stable across ordinary releases. Deploy the build
from the current commit with both the seed and static files present.

## Deploy and protect staging

Set `WB_ORIGIN` to the exact HTTPS staging URL, with no trailing slash. The
versioned `staging` environment uses the name `workoutbuddy-staging`, a
`workers.dev` route and its own object namespace.

```sh
wrangler deploy --env staging --var "PUBLIC_ORIGIN:$WB_ORIGIN"
```

In the Cloudflare dashboard, select **Workers & Pages → workoutbuddy-staging →
Access** and protect the staging URL. Allow only the intended user's email.
Require MFA through the configured Access policy or identity provider. Record
the team domain and the application's AUD tag. Configure the Worker with those
values and the same allowed email. Use the same values on subsequent deployments
unless replacing the Access application. [Cloudflare Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)

Create `.generated/access.json` locally with mode `0600` using this shape.

```json
{
  "ACCESS_TEAM_DOMAIN": "example.cloudflareaccess.com",
  "ACCESS_AUDIENCE": "application-aud-tag",
  "ACCESS_ALLOWED_EMAIL": "owner@example.com"
}
```

```sh
wrangler deploy --env staging --var "PUBLIC_ORIGIN:$WB_ORIGIN" --secrets-file .generated/access.json
```

After deployment, verify in a browser that an unauthenticated API request is
redirected or rejected, then sign in and open the dashboard and an exercise
detail. Test a synthetic session save, logout, a subsequent protected API request,
and session expiry in the PWA on desktop and mobile. Verify preview URLs and
alternate routes through the same Access policy, or leave them disabled. Browser
libraries, icons and catalog images are Static Assets. A backup import needs
only the catalog references, and a release publishes the JPEGs separately.
[Access session management](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/)

## Data, quotas and recovery

- The **Data** settings retain JSON export and import. The first import should
  be a rehearsal using synthetic data. Compare exports after restoration and
  check the active program, exercises and series. Give the larger restore its
  own quota window. A 322-session test consumed 16,437 SQLite writes on import.
  Initialization, indexes and repeated or rejected writes also contribute to
  account usage. Watch the daily quota in Cloudflare before retrying.
  [Durable Object pricing and quotas](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- **Back up** records a point-in-time bookmark in the Durable Object. Keep a
  portable JSON export outside Cloudflare as well. A bookmark restores the
  whole object and applies only during Cloudflare's recovery window. Use a
  separate staging object to rehearse recovery from a bookmark.
  [Cloudflare point-in-time recovery](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#pitr-point-in-time-recovery-api)
- For an operator recovery, stop user writes and export the current state when
  possible. Temporarily deploy the target environment with
  `--var RECOVERY_ENABLED:1` alongside the existing origin and Access variables.
  In an authenticated browser on the app origin, get
  `/api/v1/admin/backups` and choose the intended name. POST JSON
  `{"name":"the-selected-name"}` to that same endpoint. The object restarts as
  part of recovery, which can disconnect the POST. Reload and verify the restored
  state before reopening writes. Deploy again without the recovery flag.

## Use a production hostname

Finish staging first. Create a separate Access application for the production
hostname and collect its AUD tag. For the default Wrangler environment, add a
Custom Domain route to `deploy/cloudflare/wrangler.jsonc` for the intended host,
for example `"routes": [{"pattern":"workout.example.com","custom_domain":true}]`.
Keep `workers_dev` and `preview_urls` disabled on production. Deploy with the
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
