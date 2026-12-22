# Flightsim Things

Flightsim Things is a desktop app for managing MSFS add-ons and tracking flights.
It stores your library and flight log in a local SQLite database.

## Run locally

Use Node.js 24.13 or newer within Node 24, and pnpm 12.29.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Installation downloads Electron through `install-electron`. Linux needs Electron's
system libraries and a graphical session. The native Turso driver supports Linux x64
and arm64, Windows x64, and macOS arm64. Intel macOS needs a different driver.

`pnpm dev` builds the workspace, starts Vite on `127.0.0.1:5173`, and opens Electron.
React and StyleX changes update through Vite. Restart `pnpm dev` after changing the
main process, preload, contract, or database package. Stop both processes with Ctrl+C.
Opening Vite in a browser displays a message to open the desktop app.

### Track a flight

Open **Flights**. Enter the departure and arrival airport codes, aircraft type, and
call sign. You can add a route or leave it blank.

Search scanned scenery by airport name, simulator code, or IATA code.
Selecting a result fills in the simulator code. You can also enter a code
with 3 to 8 letters or digits, even if you have no scenery installed.
In the flight log, select a linked code to see all matching installations.
These links follow your latest scans, including for flights you saved earlier.

To fill the form from SimBrief, enter your Pilot ID or username and select
**Import from SimBrief**. The app requests your
[latest flight plan](https://forum.navigraph.com/t/fetching-a-users-latest-ofp-data/5297)
only when you select this button. A successful import replaces the draft.
Review the details and select **Save flight**. If you change an airport, the
aircraft type, or the route, the app clears the alternate and estimates for the
original plan.

The flight log starts each entry as **Planned**. Change the status to **In flight**
or **Completed** as you fly. You control the status manually. The log stays on
this device and survives add-on scans.

### Scan installed add-ons

In **Settings**, save the install path from `InstalledPackagesPath` in `UserCfg.opt`,
then select **Scan addons**. You can also save the path to `Community` or
`Community2024` to scan the same installation. If you save a standalone add-on
folder such as a demo fixture, the scan covers that folder.

The scan lists local packages with readable manifests from Community and downloaded
Official folders. For MSFS 2024, this includes Community2024, Official2024, and
Official2020. The library lists one package per folder name per simulator, with
Community2024 and Community taking priority.

The library can include bundled Official packages. It covers local package folders
and uses Community scenery metadata for airport discovery. Scenery can appear in
the library without an airport point.

### Browse your library

In **Library**, press **/** to search by package name, creator, folder, or airport
code. Filter by simulator or add-on type. Select a name to see its full path and
version. For airports with a simulator code, you can open **Scenery** from the
details.

The flight summary shows the most recently saved flight marked **In flight**.
If none is active, it shows the latest plan, then the latest completed flight.

### Explore installed airports

Open **Scenery** to see airports with coordinates on the offline atlas.
Select a marker or an installation, then choose **Focus airport** to center it.
If several installations share a marker, you can choose one in **Installation details**.
Use **−** and **+** in the lower left to zoom. **Reset** returns to the initial
view and keeps your selected airport and map layer.

Select **OpenStreetMap** for street and runway detail. This sends requests for
the visible area to OpenStreetMap. The tile coordinates reveal which area you
view. Your inventory and search text stay on your device. Select **OpenStreetMap**
again to return to the offline atlas.

### Scan a sample Community folder

The repository includes sample aircraft, liveries, scenery, and airports in
`fixtures/community/msfs2020` and `fixtures/community/msfs2024`.

1. Run `pnpm dev` and open **Settings**.
2. Under the matching simulator, enter the full path to its fixture directory in
   **Packages or Community folder**.
3. Select **Save path**, then **Scan addons**. Open **Library** or **Scenery** to see
   the imported packages.

Saving the fixture path and scanning replaces that simulator's inventory in the
current profile. Use `pnpm dev:demo` to try the fixtures in a separate profile.
Copy a fixture directory if you want to edit its files without changing the checkout.

### Start with a populated demo library

Run `pnpm dev:demo` to scan the same fixtures on first launch. The initial scan
adds offline map pins, including an airport shared by both simulators. The demo
profile stores its database, settings, and browser session in a persistent
`demo` directory inside the normal Electron `userData` directory. Later launches
preserve your saved Community paths and inventories.

To reset the demo, close the app and delete only the `demo` directory from the
normal Electron `userData` directory. The next demo launch recreates the sample
library.

To run the production output, run `pnpm build`, then `pnpm start`.

### Configure OpenAI

In **Settings**, under **OpenAI**, enter your OpenAI API key and select **Save API key**.
The app encrypts the key on this device. To replace it, save a new key.
**Remove saved key** leaves your reasoning effort and OpenAIP key intact.

Settings checks whether each encrypted key file exists. Opening Settings or
removing a key never reads or displays the saved OpenAI or OpenAIP key.
On macOS, saving a key or using one to authenticate a request can prompt for
Keychain access.

The app uses GPT-6 Luna. Choose **Reasoning effort**, then select **Save preferences**.
The default is **Low**. You can change the effort even if secure key storage is unavailable.

Saving these settings makes no request to OpenAI. The app does not yet suggest routes.

## Package ownership

| Package              | Owns                                                          | Workspace dependencies |
| -------------------- | ------------------------------------------------------------- | ---------------------- |
| `packages/interface` | React UI, StyleX styles, Vite                                 | contract               |
| `packages/electron`  | Main process, sandboxed preload, window and database lifetime | contract, db           |
| `packages/contract`  | Database tables, shared types, and IPC channels               | None                   |
| `packages/db`        | Drizzle migrations, add-on storage, and flight log            | contract               |

The renderer cannot import the database or Node APIs. The preload API exposes
typed methods for health, the add-on library, flights, and settings. Only the main process
can decrypt saved keys or create an OpenAI model with the Vercel AI SDK.
It accepts requests only from the application's main frame and expected URL.
Vite allows inline scripts during development for React refresh. Production keeps
`script-src 'self'`. New windows, renderer navigation, and permission requests are denied.

The database lives at `app.getPath('userData')/flightsim.sqlite`. `openDatabase()`
applies pending Drizzle migrations before returning the handle. Table definitions
live in `packages/contract/src/tables.ts`. After a schema change, build the contract
with `pnpm --filter @flightsim-things/contract build`. Run
`pnpm --filter @flightsim-things/db db:generate --name=<change>` and commit the
generated SQL and snapshot under `packages/db/drizzle`. That directory ships with
the database package so desktop startup can migrate independently of the working
directory. The database closes when its Effect scope ends.

## Commands

| Command             | Result                                                                      |
| ------------------- | --------------------------------------------------------------------------- |
| `pnpm build`        | Builds contract and db declarations, main, preload, and renderer            |
| `pnpm dev`          | Builds once and runs Vite with the desktop shell                            |
| `pnpm dev:demo`     | Opens development with a persistent sample library in a separate profile    |
| `pnpm start`        | Opens the built desktop app                                                 |
| `pnpm typecheck`    | Builds shared declarations and checks all packages and desktop tests        |
| `pnpm test`         | Checks migrations, add-on scans, flight storage, and SimBrief imports       |
| `pnpm test:desktop` | Checks production and Vite desktop UI, IPC, extracted styles, and isolation |
| `pnpm lint`         | Runs Oxlint                                                                 |
| `pnpm fmt`          | Formats source and configuration with Oxfmt                                 |
| `pnpm fmt:check`    | Checks formatting                                                           |

Run `pnpm pre-commit:install` once after installing dependencies to enable the
Prek hook in your checkout. The hook runs React Doctor and audits staged changes
with Fallow. Desktop CI runs full scans and fails on findings, including warnings.
To run the full scans locally, use `pnpm run doctor` and `pnpm run fallow:check`.
The full Fallow scan builds the shared declarations first.

Build before running the desktop test. On headless Linux, use
`xvfb-run -a pnpm test:desktop`. Containers that cannot use Chromium's sandbox can
explicitly set `SMOKE_NO_SANDBOX=1` for the test runner. Normal application launches
keep the sandbox enabled. CI runs every check above, including the desktop smoke test.

## Reference and license

This foundation adapts the package layout and build conventions of
[nsdeschenes/shop-things](https://github.com/nsdeschenes/shop-things/tree/e729b1c4826c5a096d4cc99f9546a9fa6a22fc12)
at commit `e729b1c4826c5a096d4cc99f9546a9fa6a22fc12` as an architectural
reference. The upstream project uses GPL-3.0-only. This project is licensed under
MIT, copyright 2026 nsdeschenes, as authorized by the owner of both repositories.
The foundation contains no upstream domain features. Third-party dependencies
keep their own licenses.

The workspace uses the host's Node 24 runtime and shares one TypeScript version
across all packages. Each `package.json` pins direct dependencies. The workspace
lockfile, `pnpm-lock.yaml`, records the full dependency tree. pnpm requires
releases to be at least 24 hours old.

## CI and releases

The desktop workflow runs static checks and unit tests in parallel on separate
Ubuntu x64 runners. The static checks cover formatting, linting, types, React
Doctor, and Fallow. Both jobs skip the Electron download. Once both pass, the
targets from `scripts/release-targets.json` build in parallel on Linux ARM64,
macOS ARM64, and Windows x64. Each native job builds the app, runs the desktop
smoke test, packages the same build, and launches the installed app to verify
it. The package proof records the full commit SHA.

New commits to a PR cancel earlier automatic desktop and script checks for that PR.
Reruns, pushes to `main`, and manual runs proceed independently. If GitHub cannot
assign a runner, retry only the run for the latest commit on the PR. A rerun tests
the original commit and can tie up a Mac even after a new push.

The final acceptance jobs require every target's checks to pass. Staging requires
exactly one installer and native smoke proof per target, all for the same SHA and
version. Only a main push from the merged `release/<version>` PR uploads installers
and proofs for staging. These per-target artifacts expire after one day. Staging
verifies the tested bytes and uploads one SHA-named archive for seven days. It contains
the installers, `SHA256SUMS`, and a `package-proofs.json` proof manifest. Published
releases contain only the installers and checksums. Publication verifies the staged
installers against this manifest without the per-target artifacts. Script tooling
tests version bumps, complete staging, and rejection of missing, duplicate, changed,
or foreign artifacts and evidence.

Craft 2.33.1 manages automatic versions and changelogs. Enable Actions write
permissions and **Allow GitHub Actions to create and approve pull requests** in
repository Settings > Actions > General. No additional release token is needed.

Before merging a release PR, [configure the macOS signing certificate](#sign-macos-builds).
The release build fails if the certificate is missing or its fingerprint changes.

1. Dispatch **Prepare release** from `main`, choosing `auto`, `major`, `minor`,
   `patch`, or a stable version without `v`.
2. Review the generated `release/<version>` PR. Preparation dispatches Desktop
   application and Script tooling explicitly because `GITHUB_TOKEN` cannot trigger
   ordinary push or pull-request runs. Require both successful runs before merging.
3. Squash-merge the release PR. Wait for both push workflows on the resulting full
   `main` commit SHA to pass.
4. Dispatch **Publish release** from `main` with that version and full SHA.
   Publication requires synchronized versions, main ancestry, the merged release
   PR, successful push runs, and staged assets from that exact desktop run. Craft
   publishes a `v<version>` GitHub release containing the tested Linux ARM64 Debian
   installer, macOS ARM64 DMG, Windows x64 NSIS installer, and `SHA256SUMS`. It does not rebuild the application.

Changelog preview uses Craft's pinned reusable workflow. Release preparation and
publication share a concurrency group. Publish within seven days of staging.
If the staged archive expires, rerun all jobs in the original main push run of Desktop
application to recreate the per-target artifacts and staged archive. Rerunning only
staging after its one-day inputs expire cannot recreate them. A manual dispatch
validates acceptance but does not stage publishable assets. Publication of older
archives without the manifest still requires their original per-target artifacts.

For local package verification on a supported native host, run `pnpm build`, then
`pnpm package:desktop`. Save `git rev-parse HEAD` in a file outside the repo and
set `BUILD_COMMIT_FILE` to that file when running `pnpm test:package`. On headless
Linux, use `xvfb-run -a pnpm test:package`. Packaging refuses a foreign host platform
or architecture. Local Linux x64 is not a release target.

The package smoke check extracts the Debian installer, mounts the DMG and copies
its app, or silently installs NSIS into a temporary directory. It verifies the
package architecture and bundled MIT license, launches the installed executable,
and checks database health through isolated IPC. Temporary installations are removed
after the application closes. macOS uses the native `macos-26` ARM64 runner. Windows
uses `windows-2025` x64. Intel macOS, Windows ARM64, and Windows 32-bit are not targets.
The database driver remains unchanged.

Windows installers have no publisher signature. Windows SmartScreen can warn or
block downloaded applications.
The package uses Electron's default icon until product artwork exists.

### Sign macOS builds

Reuse one self-signed code signing certificate to keep the same signer across
builds without an Apple Developer account. [macOS can tie Keychain access to a
specific build](https://github.com/apple-oss-distributions/Security/blob/main/securityd/src/clientid.cpp#L259-L274).
After an update, saving or using a key can require approval again. Opening
Settings and removing a key avoid Keychain access. Self-signing does not
establish Gatekeeper trust or notarization. Downloaded builds can still
trigger a warning or be blocked.

1. On your Mac, open **Keychain Access > Certificate Assistant > Create a Certificate**.
   Name it **Flightsim Things**, choose **Self Signed Root** and **Code Signing**,
   and save it to your login keychain. Keep a secure backup of the certificate
   and private key. A new certificate changes the app's signing identity.
2. Run `security find-identity -v -p codesigning`. Copy the 40-character fingerprint
   beside **Flightsim Things**. If the identity is missing, check that the certificate
   has a private key and is trusted for code signing on the build Mac.
3. To sign locally, export `MACOS_CERT_SHA1` with that fingerprint before running
   `pnpm package:macos` and `pnpm test:package`. The package test checks the signature,
   certificate, and bundle identifier on the app copied from the DMG.
   Electron Builder selects by fingerprint but passes the certificate name to
   `codesign`. If two certificates share a name, set `CSC_KEYCHAIN` to the absolute
   path of a keychain containing only the intended signing identity. Check it with
   `security find-identity -v -p codesigning "$CSC_KEYCHAIN"`.
4. For releases, set the GitHub Actions repository variable `MACOS_CERT_SHA1` to
   the same fingerprint. In Keychain Access, export the identity and private key
   as a password-protected `.p12` file outside the checkout. Store the base64-encoded
   file in the `CSC_LINK` secret and the password in `CSC_KEY_PASSWORD`.

Only the macOS release step receives the secrets. It checks the fingerprint before
trusting the certificate for code signing on the temporary runner. Other macOS CI
runs create a disposable identity and sign two different build numbers on the same
runner. The first build saves a test key using a temporary Keychain. The second
build must decrypt it unless macOS restricts access to the first build's code
hash. In that case, CI reports the restriction and relaunches the first build
to verify decryption. The updated app must always show saved status with a
blank input and remove the key without a prompt. Neither build uses release
credentials.

Local packages without signing credentials use ad hoc signing. `pnpm dev` launches
Electron directly and bypasses packaging.
