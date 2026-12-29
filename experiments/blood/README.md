# Flightsim Things in Blood

An independent desktop experiment for the local add-on and flight workflows.
The application code, offline map, database and command-line entry points use
Blood. The Python and Node programs handle optional data preparation, the isolated
worker build and comparisons. The Electron packages and migrations are unchanged.

See the [experiment report](REPORT.md) for measurements, gaps and a recommendation.
Open the [interactive results](results/explore.html) locally to switch workloads
and inspect the native window captures.

![The native Scenery window with a Seattle to Innsbruck route and two Seattle installations](results/atlas.png)

[View the flight log](results/flights.png)

## Build and run

Use [Blood 0.0.25](https://github.com/anomalyco/blood/releases/tag/v0.0.25).
The manifest pins this compiler and the lockfile pins its matching libraries.
The Linux release compiler requires x86-64-v3 on x64. Setting `BLOOD_CPU=generic`
only changes the generated program. The compiler still needs x86-64-v3.

Follow the [native UI setup](https://github.com/anomalyco/blood/blob/v0.0.25/pkg/ui/README.md)
for your platform. On Linux you need Clang 19+, Vulkan, wgpu-native 29, and
development headers for XCB, Wayland, xkbcommon, HarfBuzz, Fontconfig and
FreeType. A successful headless compilation alone does not prove that the
renderer is available. A standard system installation of the headers and
libraries avoids the compiler's restrictions on external package includes.

From the repository root, run

```sh
cd experiments/blood
blood pkg fetch
blood check
blood lint
blood test core_tests.blood desktop_tests.blood
blood build --dev -o dispatch
./dispatch demo ../../fixtures/community
```

Use `blood build --release -o dispatch` for measurements. Run `./dispatch`
without arguments for an empty, persistent local profile. Set `DISPATCH_HOME`
to change the storage root. It defaults to `.dispatch` under the working
directory. The demo and local profiles have separate `dispatch-v1.sqlite`
files. They use a new schema. Keep the experiment away from your real
Electron data. Closing the window releases the writer.

### Windows quick start

Blood's [Windows support](https://github.com/anomalyco/blood/blob/v0.0.25/docs/windows-bootstrap.md)
is experimental. I tested the desktop on Linux X11 only. With Blood 0.0.25,
Clang, LLD, Visual Studio C++ Build Tools and the Windows SDK installed,
try these commands in PowerShell from the repository root.

```powershell
Set-Location experiments\blood
blood pkg fetch
blood build --release -o dispatch.exe
.\dispatch.exe demo ..\..\fixtures\community
```

To test discovery independently of the window, use Python 3.10+ in the
same directory.

```powershell
python build_worker.py -o scanner.exe
.\scanner.exe 2024 (Resolve-Path ..\..\fixtures\community\msfs2024).Path
```

### Build just the scanner

The worker has its own entry point, uses the same scanner sources and
requires only Blood's XML package. To avoid the desktop's link dependencies,
the helper stages the four relevant source files and the XML-only
`scanner.lock` in a disposable directory. It uses a frozen build, so fetch
the pinned packages once with `blood pkg fetch`. It needs Python 3.10+
at build time. There is no Python or GUI runtime dependency in the worker.

```sh
python3 build_worker.py
./scanner 2024 "$(cd ../../fixtures/community/msfs2024 && pwd)"
```

The worker prints one JSON object containing the inventory and a parallel
array of original manifest texts, including any byte order mark. This can
contain local paths and vendor data. The comparison adapter starts a new
worker with an empty environment and uses a 64 MiB stdout limit and a
120-second timeout. It only writes to a temporary database.

### Linux software rendering

This VM's default Vulkan driver drew a black window and printed
`Capabilities(SHADER_FLOAT16_IN_FLOAT32)` during WGSL validation. I used
the SwiftShader Vulkan driver shipped with the workspace's Linux Electron
installation. On a development machine with the same issue, run this from
the experiment directory after installing Electron.

```sh
export VK_DRIVER_FILES="$(realpath ../../packages/electron/node_modules/electron/dist/vk_swiftshader_icd.json)"
./dispatch demo ../../fixtures/community
```

This selects a graphics driver. The application runs as a native process.
Use a normal Vulkan driver on a supported GPU. Keep the window at least
1000 × 720 at 1× scale for the two-column layouts.

## Try the workflows

- **Library** filters by simulator and type. Search for `SEA`, select a
  package, then open Scenery. Search includes package folders, versions,
  creators, and airport names and codes.
- **Scenery** groups installations by simulator code. Select an airport,
  focus it, and use it for departure or arrival. Zoom out or reset to
  regain the world view. Positions come from the offline index. The dotted
  track shows a direct great-circle path, independent of airway routing.
- **Flights** accepts manual entries and local SimBrief JSON. Enter
  `example-plan.json` as the file path and import it. Review the draft, save
  it, mark it in flight and reopen the app. The flight log uses the current
  scenery inventory when linking airports.
- **Settings** saves a full Packages or Community path per simulator.
  Scan after saving. A scan that fails to open a source leaves the previous
  inventory intact. Individual broken manifests generate warnings. An
  incomplete scenery scan keeps known observations from that installation.
  A rescan with the same inventory skips replacement. No command changes
  any simulator file. Use Ctrl+Q on Linux to quit.

For machine-readable inspection, run

```sh
./dispatch scan 2024 "$(cd ../../fixtures/community/msfs2024 && pwd)"
./dispatch plan example-plan.json
```

These two commands print JSON without opening the database or window. They
still use the same desktop executable and its dynamic libraries.

### Optional local airport positions

The binary includes the five airport positions needed for the fixtures.
For a wider atlas download `airports.csv` from [OurAirports](https://ourairports.com/data/).
The converter filters out closed and ambiguous ICAO codes. Install the result
before opening the app. From this directory with the default profile root, run

```sh
mkdir -p .dispatch
python3 assets/stations.py /path/to/airports.csv > .dispatch/stations.csv
```

A user-maintained file also works. Each line contains three comma-separated
fields with no header, for example `KSEA,47.449,-122.3093`. This is a simulator
visualization. The data has no guarantee of accuracy. The land mask comes from
the existing world-atlas dependency. Regenerate it after pnpm install with
`python3 assets/land.py`. See the [world-atlas license](assets/world-atlas-license.txt)
and [Blood license](assets/blood-license.txt). The event loop follows Blood's
`pkg/ui/window/run.blood` protocol.

## Reproduce the comparisons

Use the repository's Node and pnpm versions and Python 3.10+. At the repository
root run `pnpm install --frozen-lockfile --ignore-scripts` and
`pnpm build:shared`. Return to this directory with both release binaries
built as above, then run

```sh
python3 lab.py ./dispatch
python3 lab.py ./dispatch --sizes 12 120 1200 4800 --results disk.csv
python3 lab.py ./dispatch --sizes 12 120 1200 4800 --scratch /dev/shm --results tmpfs.csv
python3 lab.py ./dispatch --sizes 12 120 1200 4800 --rescan --results rescan.csv
python3 lab.py ./dispatch --sizes 12 120 1200 4800 --worker ./scanner --results worker.csv
python3 edit_loop.py --rounds 3 --desktop
```

The first command compares against actual workspace code, including the
Turso-backed database and the SimBrief parser with an injected response.
Each timed command repeats those checks before benchmarking. The third
uses a Linux RAM-backed filesystem. The fourth compares forced replacement
and skipping identical writes in the same Blood executable. The fifth swaps
the scanner while keeping the existing TypeScript database and search.
Each size uses two blocks with reversed implementation order. Each block
discards two warmups.
Six retained rounds per block is the default. Change `--sizes` and `--rounds`
to explore other workloads. Raw timings use nanoseconds.

The edit experiment makes disposable copies of the validators, toggles the
call sign length limit, injects an invalid edit and repairs it. It measures
command-line checker wall time including process launch. With `--desktop`,
it also edits the Library heading, checks both UI projects, and times a
series of distinct Blood development builds. It leaves the checkout alone.
Scratch profiles and files live under the task cache.

For Linux desktop measurements build the production Electron app as described
in the root README, install Pillow, xdotool and DejaVu Sans, and use a fresh
Xvfb display. The first command is a coordinate-based regression test for the
default window size and font at 1×. It uses temporary profiles, reopens the
app, and checks the files with Python SQLite. The second measures startup.

```sh
xvfb-run -a -s "-screen 0 1400x900x24" python3 smoke.py ./dispatch
xvfb-run -a -s "-screen 0 1400x900x24" python3 windows.py ./dispatch --pairs 10
```

The harness measures the first frame containing the shared blue accent
and samples proportional memory for the process tree one second later.
It discards one warmup pair, alternates launch order, and uses empty profiles.
Only use `SMOKE_NO_SANDBOX=1` on an isolated test VM that requires it.
