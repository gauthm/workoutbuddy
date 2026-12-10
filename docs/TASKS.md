# Tasks

[Documentation home](INDEX.md) · [README](../README.md)

This file tracks pending work. Completed plans and validation results remain in Git.

## Confirm the production browser session

The production Worker is available at
[WorkoutBuddy on Cloudflare](https://workoutbuddy.tmp-93--n----d.workers.dev/).
The VPS JSON export was restored into the production Durable Object and
compared field by field by reading it back. The VPS and its private
pre-migration SQLite backup remain available for recovery. The staging
environment has been retired.

Confirm that the owner's Access session opens the production dashboard and
that the imported program and workout history appear. Verify session expiry
in the PWA when practical. Use the
[Cloudflare deployment guide](DEPLOYMENT_CLOUDFLARE.md) for deployment, recovery
and rollback.
