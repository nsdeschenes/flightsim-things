# Should Flightsim Things move to Blood?

[Run the experiment](README.md) · [Explore the measurements and screenshots](results/explore.html) · [Desktop entry point](main.blood) · [Comparison harness](lab.py)

**Keep the existing desktop app. Give the scanner a second trial on Windows.**
The native build used about one fifth of Electron's proportional memory
on an empty profile. Reading 1,200 packages took about one sixteenth of
the time. The strongest improvement within Blood came from avoiding an
unnecessary write, a change we could also make in the existing app.

I would start by measuring that change in TypeScript. Keep the scan
timestamp current, compare normalized content, and update only what changed.
If real users still wait on discovery, test the [isolated Blood worker](worker.blood)
on their installs. It receives the simulator and path and returns JSON.
The host keeps provider credentials and the production database.
Measure process startup, serialization, cancellation and UI responsiveness
with real, large Windows libraries before deciding to distribute it.

## Was it easier to iterate?

For the core logic, often yes. A typed plan, explicit errors and one state
update function made it straightforward to follow a change from input to
storage. A memory-backed filesystem was especially useful for testing broken
installs. The same code runs from the CLI and the window. Keeping the scanner
independent of rendering would be worth preserving in either language.

For the whole app, **no on this machine**. Much of the work went into the
compiler, linker, rendering stack, event loop, input geometry and testing
infrastructure. Vite already updates the current renderer in place. The
Blood workflow I tested required a rebuild and relaunch. A filesystem scan
also blocks the native event loop. Even the fast 4,800-package rescan
would be a visible pause. Moving it to a cancellable worker is the next UI
requirement for a production candidate.

### Timed edits

The Linux release compiler requires x86-64-v3. This VM lacks AVX2. I tried
building a generic compiler from the release sources, then retried with a
single worker and the development backend. Both attempts ran into heavy
paging under the session's memory limit. I stopped them. **The Blood compiler
timings below include QEMU instruction emulation.** TypeScript ran natively.
These measure the experience available here. They cannot establish which
compiler is faster on supported hardware.

| Operation                          | Blood under QEMU | Native TypeScript |
| ---------------------------------- | ---------------: | ----------------: |
| Warm validator check               |           4.28 s |            0.12 s |
| Warm Library heading check         |           6.33 s |            0.86 s |
| Reject an unknown heading variable |           2.32 s |            0.88 s |
| Check the repaired screen          |           5.93 s |            0.86 s |

[Three edits per task](results/edits-emulated.json) toggled the call sign
limit and the Library heading in disposable copies. The first two rows are
medians. The last two are single probes. Both tools rejected the injected
errors. Each command starts a fresh process with its previous cache. The
screen check covers the Blood package and its dependencies or the TypeScript
renderer with its existing contract build. Project sizes and scope differ.

The first Blood development build took 900 seconds. Three distinct new
headings took 166.4, 166.0 and 160.7 seconds to rebuild. The script verified
each heading in the resulting executable. It did not time Vite hot reload,
launch after rebuild, or human coding time. Re-run
`python3 edit_loop.py --rounds 3 --desktop` on a machine with native
compiler support before using this experiment to estimate team throughput.

## What the prototype covers

The program opens a native window, scans both simulator generations, groups airport
installations and connects them to a flight log. Try searching for SEA in the demo.
There are two installations of Seattle. Follow one to Scenery, use it as your
departure, save a flight, then scan a different folder. The saved flight stays in
the log. Its links follow the current inventory.

| Area     | Working in Blood                                                                                        | Still missing or different                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Library  | Community and Packages layouts, official wrappers, fallback priority, warnings, search and type filters | Synchronous scan, 50-row pages, no watch service or progress UI                                                           |
| Airports | Layout paths, FSData XML, services files, compiled scenery heuristics, retention after incomplete scans | 16 MiB per input file, simple Unicode casing and byte-order sorting, incomplete XML dialect coverage                      |
| Scenery  | Offline world map, grouped markers, zoom, airport selection, direct track and spherical distance        | Five bundled positions, optional local CSV, no live metadata or tile services, no label collision handling in dense areas |
| Flights  | Manual entry, suggestions, local SimBrief JSON preview, estimates, status, history and scenery links    | No live SimBrief request, no credentials or network providers                                                             |
| Storage  | Blood's bsqlite, separate profiles, parameter binding, replace and reload                               | New schema, no migration or sync, no raw manifest archive                                                                 |
| Desktop  | Blood UI, native window, keyboard and mouse on Linux X11                                                | No Windows, macOS, Wayland, HiDPI, assistive technology or packaging verification                                         |

The desktop references [Vein](https://github.com/goamaan/Vein) and
[Muoi](https://github.com/louishuyng/muoi) were useful starting points. The code
here uses the pinned [Blood UI toolkit](https://github.com/anomalyco/blood/blob/v0.0.25/pkg/ui/README.md)
directly. No web view or Node runtime is involved in the Blood application.
The airport index converter produced 10,808 unambiguous codes from the
[OurAirports](https://ourairports.com/data/) snapshot I tried. I also verified that the optional index loaded in the native window.

## Where errors showed up

| Observation                                                                                                                            | How I caught it                                                                  | What changed                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A UI callback captured a mutable database handle beyond the allowed borrow. Wiring the filesystem inside the handler was rejected too. | Blood ownership and effect checks                                                | The window loop owns the handle. The update function borrows it and declares filesystem access. This requires following the toolkit's lower-level dispatch protocol.      |
| Two reopen tests could exit before closing a database.                                                                                 | Blood rejected both with `linear_not_consumed` and identified the failing calls. | Scoped cleanup runs on every exit. The rollback test also checks what survives a failed transaction.                                                                      |
| Fourteen hand-selected plan cases all passed. A wider sweep exposed 17 disagreements in 196 additional inputs.                         | Executing both parsers with the same JSON                                        | Fixed provider status handling, numeric notation, alternate arrays and route casing. All 210 cases now agree on acceptance and on the projected fields of accepted plans. |
| Clicking a marker only worked if the click was shifted by the chart's origin.                                                          | A real X11 pointer click, then a second click at the predicted offset            | Removed the second coordinate conversion. The test now selects two markers and verifies the zoom center.                                                                  |
| The first window was black despite a successful build.                                                                                 | WGSL diagnostics and actual frame capture                                        | Selected SwiftShader for this VM. The dependency on a working graphics stack is a deployment risk.                                                                        |

The [scanner comparisons](lab.py) use seven filesystem layouts including both
fixture trees, mixed official and community sources, invalid overrides, symlinks,
traversal attempts, UTF-16, malformed XML and missing files. They compare sorted
projected metadata, airport observations and warning folder names. Warning text,
timestamps and internal IDs are outside the comparison. Three additional invalid
scan invocations must fail. The parser comparison exercises the actual Electron
import function with an injected response. The test never contacts SimBrief.

The [Linux window test](smoke.py) uses a fresh directory, searches, changes
selection, clicks the map, imports the example, changes flight status, reopens the
program, follows the flight's airport link, and saves and scans a path in the other
profile. Python SQLite independently reads both databases after close. This is
sensitive to the host font and scale. The [core](core_tests.blood) and
[desktop](desktop_tests.blood) tests also exercise the domain logic independently
of pixels using Blood's in-memory filesystem.

The standalone release passed the X11 workflow and all differential cases.
All 14 Blood tests and all 109 tests in the repository's source suite passed.

The tests show which mistakes the compiler caught and which needed runtime checks. They cannot
establish a defect rate. The existing TypeScript app has its own effect system,
schema checks, scoped resources and a substantial regression suite. A fair defect
comparison would need multiple engineers making equivalent changes over time.

## Runtime measurements

### The most relevant comparison for adoption

I built a **504,408-byte scanner** that only links libc and the Linux
loader. It starts with no display or environment. The
[Node adapter](worker.mjs) launches it once per scan and translates the
JSON back into the app's add-on and airport records. Both sides then use
the same Turso replacement, readback, TypeScript indexing and six searches.
The worker's scan column includes process startup, transfer, parsing and
adaptation. Unlike the standalone snapshot, this preserves the original
manifest text. All seven comparison layouts also agreed after database
import. Original manifest strings were independently checked against disk.

| Packages | Worker scan, ms | TS scan, ms | Worker + TS total, ms | All TS total, ms |
| -------: | --------------: | ----------: | --------------------: | ---------------: |
|       12 |            4.48 |       14.29 |                 55.22 |            66.09 |
|      120 |           10.94 |      108.79 |                113.74 |           208.79 |
|    1,200 |           70.29 |      748.68 |                225.30 |         1,267.83 |
|    4,800 |          271.88 |    3,559.19 |              1,998.37 |         4,780.00 |

At 1,200 packages, swapping the scanner reduced median discovery time by
91% and the whole operation by 82%. This is the most useful evidence for
a narrow port. It still compares a synchronous native reader against a
serial asynchronous Effect pipeline. A batched TypeScript implementation
could recover part of this gain. At 12 packages one worker run took 1.17 s
end to end, almost entirely in storage. Compare the paths **within** this
[paired run](results/worker.csv). The separate full-desktop experiment
below used different database layouts and ran at a different time.

The adapter is a lab integration. It assumes a trusted executable, buffers
stdout up to 64 MiB, and splits warning strings to recover folder names.
Structured warnings, versioned payload validation, cancellation and a
streaming protocol for very large libraries would be needed before release.

### Scanning and replacing the library

The strongest result was reading the packages. At 1,200 packages, scanning alone
took **61 ms in Blood and 962 ms in TypeScript**. The end-to-end median for the
same run was 308 ms and 1,940 ms respectively. Storage accounted for about
four fifths of the Blood time. Here is the whole operation in milliseconds,
including replacement, readback, indexing and six searches.

| Packages | Blood, disk | TypeScript, disk | Blood, tmpfs | TypeScript, tmpfs |
| -------: | ----------: | ---------------: | -----------: | ----------------: |
|       12 |        1.05 |            82.45 |         0.91 |             16.58 |
|      120 |      193.12 |           148.79 |         5.38 |            103.66 |
|    1,200 |      308.25 |         1,940.24 |        48.86 |            922.93 |
|    4,800 |    1,104.45 |         5,045.39 |       193.58 |          3,585.52 |

**The 120-package reversal matters.** On disk the median Blood storage step took
187 ms, compared with 55 ms for TypeScript. On tmpfs the same steps took
0.89 ms and 6.47 ms. The VM had variable storage latency. At 4,800 packages the
on-disk Blood totals ranged from 461 to 2,147 ms. The tmpfs run moved both
the inventory files and databases into memory, keeping path lengths fixed.
It helps isolate storage sensitivity. Real installations have different files,
disks, cache states and antivirus overhead.

Each size repeats the six MSFS 2024 fixture packages with unique folder names.
At 1,200 packages both implementations returned 600 airport installations, no
warnings and 2,000 aggregate search hits. Each program ran twice per size,
first Blood then TypeScript, then the reverse order, with a fresh database
per block. Each block discarded two warmups and kept six samples. The tables
use the median of the twelve per-sample sums. The harness's nearest-rank p95
is just the maximum with this sample count. [Disk samples](results/disk.csv)
and [tmpfs samples](results/tmpfs.csv) retain the phase times in nanoseconds.

The [Node adapter](baseline.mjs) invokes the actual scanner, Turso replacement
and renderer preparation code on Node 24. The [Blood harness](measure.blood)
uses the app's own scanner, database and view index. Both exclude process
startup, IPC and painting. Blood stores a compact JSON snapshot per simulator
and reloads the profile before and after replacement. TypeScript stores richer
normalized rows, raw manifests and timestamps. Their search keys, sorting and
validation work also differ. These are timings of two implementations. The
ratios do not isolate an effect of the programming language.

### A change prompted by the measurements

A stable library rarely needs replacing after a rescan. I added an equality
check on the reconciled snapshot, including warnings, source path, nested
airport metadata and incomplete flags. An unchanged scan now preserves the
current selection and avoids writing. The app still scans all files.

| Packages | Always replace, ms | Skip identical writes, ms |
| -------: | -----------------: | ------------------------: |
|       12 |               1.00 |                      0.88 |
|      120 |             209.45 |                      6.42 |
|    1,200 |             242.28 |                     63.91 |
|    4,800 |           1,428.80 |                    260.45 |

This [separate on-disk run](results/rescan.csv) used both modes of the same
updated executable. It verifies the initial write and every subsequent
write decision. Both modes deliberately retain readback and rebuilding the
index to isolate the write decision. A changed snapshot still costs a full
replacement. The existing app could use the same idea if it preserves its
scan timestamps. The optimization is independent of Blood.

### Empty desktop

| Metric                     |       Blood | Production Electron |
| -------------------------- | ----------: | ------------------: |
| Median visible frame       |      2.43 s |              2.72 s |
| Range                      | 1.14–5.35 s |         1.62–4.30 s |
| Median proportional memory |    75.3 MiB |           396.8 MiB |

[Ten launch pairs](results/windows.json) followed a discarded pair, reversing
order each time. Each launch got a fresh home and empty profile. On a dedicated
1400 × 900 Xvfb display the harness waited for primary blue pixels, then read
Linux proportional set size across the process tree one second later.
There is no strong startup winner here. Memory was far more consistent.
It describes the smaller feature set at rest, excludes some driver allocations
and says little about peak usage during scans. Window sizes were the apps'
defaults, 1180 × 760 for Blood and 1000 × 720 for Electron. This is software
rendering on a VM. The Electron run used the test-only no-sandbox option.

## Environment and reproducibility

- Repository base `70a28339b8af9fecb2940bbb22804f90e0561cdf`, Ubuntu 26.04.1
  x86-64 KVM, six virtual CPUs and 11 GiB guest RAM. The session also had a
  shared memory limit. I paused other compiler jobs for the runtime runs.
- Node 24.21.0, TypeScript 7.0.2, Electron 45.7.0. The original desktop was a
  production build. The compiler and packages for Blood are pinned to 0.0.25.
  The native UI uses Clang 21, wgpu-native 29.0.1.1 and SwiftShader via Vulkan.
- The official Linux compiler needs newer CPU instructions than this VM
  offers. I used QEMU user mode with the upstream compiler to build the
  standalone release with `BLOOD_CPU=generic`. The first release attempt
  crashed in the emulated compiler. A retry with a 128 MiB guest stack and
  a now-populated cache succeeded. All app timings used native executables.
  The original 6,933,144-byte release supplied the cross-app measurements.
  The 6,935,512-byte follow-up supplied the separate unchanged-write run.
  The isolated worker came afterwards. The final source shares the manifest
  reader with it, with raw capture disabled for the desktop. Executable sizes
  exclude shared libraries.
- For the Linux build I used a local Clang prefix containing the development
  headers. A wrapper pointing at arbitrary include paths outside that prefix
  was rejected by the external package build. The [run instructions](README.md)
  cover dependencies, the graphics workaround, and the commands to reproduce.
