<p align="center">
  <img src="public/icons/workoutbuddy.svg" alt="WorkoutBuddy logo" width="96" height="96">
</p>

<h1 align="center">WorkoutBuddy</h1>

A single-user strength-training application with personalized programs, workout tracking and exercise progression. Programs support one to six training days per week. Algorithms create programs and calculate progression.

Data is stored in SQLite on the machine running the server.

## Getting started

Requirements: **Node.js 24.x LTS and npm**. On macOS, SQLite may require
the Xcode Command Line Tools (`xcode-select --install`).

```sh
git clone https://github.com/gauthm/workoutbuddy.git
cd workoutbuddy
npm ci
node scripts/download-vendors.js
node scripts/download-exercise-images.js
npm start
```

Open [localhost:3000](http://localhost:3000). The server uses Express 5.3.0; no frontend build is required.

`npm ci` installs the exact reviewed dependency versions from the lockfile; see the
[maintenance guide](docs/DEPLOYMENT_OPERATIONS.md) for dependency updates.

Browser libraries are pinned to Vue 3.5.44 and Chart.js 4.6.1. Rerun
`node scripts/download-vendors.js` after repository updates to refresh older local copies.
Libraries and photos are installed once, then served locally.
Catalog tabs and search stay visible while scrolling, with filters expanding over the list.
The catalog list loads a compact summary. Opening an exercise loads its full instructions and photos.
Exercise photos appear after full decoding, avoiding blurry progressive previews on slower connections.
Exercise details and in-workout help list the primary and secondary muscles and highlight them on a front-and-back body diagram.
On mobile, bottom navigation stays hidden while the keyboard is open. Dialog actions stay within the visible area.
Exercise progress carries across programs; new compatible variations can use a conservative estimate from recorded performance.
The rest timer runs between sets and exercises until the final set of the workout.
Within each exercise, validate working sets in order.
The optional session warm-up is a guided, equipment-free circuit based on the planned exercises.
The set column and personal record notification show the same estimated 1RM.
Statistics group volume by ISO calendar week and show the best daily set for the selected 1RM formula.
When a working set falls below its target, the next set can show an optional adjustment.
The rest-complete notice dismisses itself after five seconds.
Choose sound and vibration independently under **Settings → Session**.
A single update banner can save settings and equipment before reloading; failed saves keep your input.
JSON imports restore recognized settings and skip retired or unknown preference keys.
See the [installation guide](docs/INSTALLATION.md) for details.

## Documentation

| Need | Guide |
| --- | --- |
| Create a program and use the calendar | [Programs](docs/PROGRAMS.md) |
| Browse exercises and manage equipment and pain | [Exercises and equipment](docs/EXERCISES_EQUIPMENT.md) |
| Train, choose weights and track progress | [Workouts and progression](docs/WORKOUTS_PROGRESSION.md) |
| Configure the application | [Settings](docs/SETTINGS.md) |
| Use a phone, install the application and receive updates | [Mobile access](docs/MOBILE.md) |
| Back up, import, export or reset data | [Data](docs/DATA.md) |
| Configure the server or host the application | [Configuration](docs/CONFIGURATION.md) · [Linux (Debian/Ubuntu and Red Hat)](docs/DEPLOYMENT_LINUX.md) · [Docker](docs/DEPLOYMENT_DOCKER.md) |
| Maintain the server and enable weekly Authelia/npm/browser library notices for fixes, minor and major versions at SSH login | [Deployment operations](docs/DEPLOYMENT_OPERATIONS.md) |
| Develop and test | [Development](docs/DEVELOPMENT.md) · [Code index](docs/CODEBASE.md) · [Instructions](AGENTS.md) |
| Deploy or validate Cloudflare Workers from `deploy/cloudflare/` | [Cloudflare deployment guide](docs/DEPLOYMENT_CLOUDFLARE.md) |

Guides, audits and task tracking are collected in
[docs/INDEX.md](docs/INDEX.md).

The application has no built-in authentication: use a trusted network
or an HTTPS proxy with authentication for Internet access.
