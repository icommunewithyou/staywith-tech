# Mobile app and driving records — Implementation Plan

**Goal:** Android and iOS apps that show staywith.tech and record drives (time and speed only); the site turns records into hard-acceleration, hard-braking, hard-start and speeding counts.

**Architecture:** A Capacitor 9 shell loads `https://staywith.tech`. A thin native `DriveRecorder` plugin (Kotlin, Swift) logs `{t, v}` once a second while a drive is on. All judging is in site JS (`site/assets/ror-drive.js`), tested with node:test.

**Spec:** `docs/superpowers/specs/2026-12-10-mobile-app-driving-design.md`

## Global Constraints

- No coordinates stored or sent. Nothing about drives is sent to the server.
- App repo: new private `staywith-app` (local `D:\Claude\staywith_app`). No app code in the public site repo.
- Site changes are committed here; deploying them needs the user's go-ahead.
- No signing keys or secrets in either repo.
- Tests first for every rule; `node --test tools/us` stays green.

## Review Focus

- A gap in samples (tunnel, GPS loss) must not be read as a hard brake.
- A single noisy sample must not count twice (same kind within 3 s counts once).
- A trip must survive a failed save: the device deletes only after `ack`.
- Without the app, nothing calls the recorder and the notice shows.
- A drive across midnight / into night hours counts night minutes once.

## Tasks

### Task 1: Rules (`site/assets/ror-drive.js`, `tools/us/drive.test.js`)
Produces: `RORDrive.RULES`, `detect(samples, hourOf?) → {at, km, minutes, nightMinutes, hardAccel, hardBrake, hardStart, speedingMinutes, topKmh}`, `addTrips(stored, trips) → stored'` (newest first, max 200, no duplicate id), `weekStats(trips, now) → {drives, km, hardAccel, hardBrake, hardStart, speedingMinutes} | null`.
Values: accel > 11 km/h per s (from ≤ 5 km/h it is a start), brake > 7.5 km/h per s, speeding > 130 km/h, gap > 3 s not judged, change > 40 km/h per s treated as a glitch, night 22–04.

### Task 2: Page part and weekly card (`ror-drive.js`, `ror-week.js`, `index.html`, `tools/us/drive-page.test.js`)
- With `Capacitor.Plugins.DriveRecorder`: a Start / End button; on load and when the page becomes visible, `takeTrips` → `detect` → save to `localStorage 'ror-drive'` → `ack`.
- Weekly summary: a Driving card (limit 7 → 8). With the app: this week's numbers. Without: the notice that records are made in the app and the web works only while open.
- Wipe: `'ror-drive'` joins the keys "delete everything" clears.
- Ruling: drive records are not put in the backup file or locked copy in this version (keeps the consent text unchanged).

### Task 3: Privacy text (`site/privacy.html`, `tools/legal/privacy.html`)
One dated paragraph: what the app records (time, speed), what it does not (location), where it stays, how to delete.

### Task 4: App project (`D:\Claude\staywith_app`)
`package.json`, `capacitor.config.json` (appId `tech.staywith.app`, appName `Stay With`, `server.url`, `errorPath`), `www/offline.html`, `npx cap add android`, `npx cap add ios`.

### Task 5: Recorder (Kotlin, Swift)
Methods: `start`, `stop`, `status`, `takeTrips`, `ack`. Android: foreground service type location, started only from the button. iOS: When-In-Use + background location mode. Auto-end after 5 min under 2 m/s. Files in app-private storage; coordinates never written.

### Task 6: Builds and push
`.github/workflows/android.yml` (push: debug APK artifact), `ios.yml` (manual: simulator build). Create the private repo, push, read the build result.

### Final review
One reviewer over both repos' changes; fixes test-first.
