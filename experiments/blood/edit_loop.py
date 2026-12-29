"""Time validator and screen edits in disposable copies of both projects."""
import argparse
import json
from pathlib import Path
import shutil
import statistics
import subprocess
import sys
import tempfile
import time

from lab import CACHE, HERE, ROOT


def timed(directory, command, expect_success=True):
    start = time.perf_counter_ns()
    result = subprocess.run(command, cwd=directory, capture_output=True, text=True)
    elapsed = (time.perf_counter_ns() - start) / 1e6
    if (result.returncode == 0) != expect_success or result.returncode < 0:
        raise RuntimeError(f"{command}\n{result.stdout}{result.stderr}")
    if not expect_success:
        diagnostics = result.stderr + result.stdout
        if not any(tag in diagnostics for tag in ("missing", "unknownHeading", "twelve", "type_mismatch")):
            raise RuntimeError(diagnostics)
    print(f"{directory.name} {command[1]} exit={result.returncode} {elapsed:.1f} ms",
          file=sys.stderr, flush=True)
    return elapsed


def validators(directory, compiler):
    common = directory / "blood"
    common.mkdir()
    (common / "package.blood").write_text('Package { name: "dispatch", toolchain: "0.0.25" }\n')
    (common / "main.blood").write_text(
        'namespace dispatch\npub fn main() -> u8 {\n'
        '    if code("N-123", 1, 12, true) { 0 } else { 1 }\n}\n')
    ts = directory / "ts"
    ts.mkdir()
    config = json.loads((ROOT / "tsconfig.base.json").read_text())
    config["compilerOptions"].update({"incremental": True, "types": []})
    (ts / "tsconfig.json").write_text(json.dumps(config))
    return {
        "Blood": (common, [compiler, "check"], HERE / "flights.blood", "1, 12, true", "1, 13, true"),
        "TypeScript": (ts, [ROOT / "node_modules/.bin/tsc", "-p", "."],
                       ROOT / "packages/contract/src/flights.ts", "{0,11}", "{0,12}"),
    }


def screen(directory, compiler):
    blood = directory / "desktop"
    blood.mkdir()
    for f in [*HERE.glob("*.blood"), HERE / "package.lock"]:
        shutil.copy(f, blood)
    ui = ROOT / "packages/interface"
    renderer = directory / "packages/interface"
    shutil.copytree(ui / "src", renderer / "src")
    for f in ("package.json", "tsconfig.json", "vite.config.ts"):
        shutil.copy(ui / f, renderer)
    shutil.copy(ROOT / "tsconfig.base.json", directory)
    for old, new in [(ROOT, directory), (ui, renderer)]:
        (new / "node_modules").symlink_to(old / "node_modules", target_is_directory=True)
    return {
        "Blood": (blood, [compiler, "check"], HERE / "library_view.blood",
                  '"Library", 26.0', '"Add-ons", 26.0'),
        "TypeScript": (renderer, [ROOT / "node_modules/.bin/tsc", "-p", ".", "--incremental"],
                       ui / "src/routes/index.tsx", ">Library</h2>", ">Add-ons</h2>"),
    }


def run(commands, rounds, desktop=False):
    def target(cwd, source):
        return cwd / ("src/routes" if source.suffix == ".tsx" else ".") / source.name

    results = {}
    for i in range(rounds + 1):
        for name in (list(commands) if i % 2 else list(reversed(commands))):
            cwd, command, source, old, new = commands[name]
            code = source.read_text()
            assert old in code
            file = target(cwd, source)
            file.write_text(code.replace(old, new) if i % 2 else code)
            ms = timed(cwd, command)
            if i == 0:
                results[name] = {"first_ms": ms, "edit_ms": []}
            else:
                results[name]["edit_ms"].append(ms)
    # Verify both tools actually check the edited file.
    for name, (cwd, command, source, old, new) in commands.items():
        file = target(cwd, source)
        if desktop:
            invalid = source.read_text().replace(old, 'unknownHeading, 26.0' if name == "Blood"
                                                 else '>{unknownHeading}</h2>')
        elif name == "Blood":
            invalid = source.read_text().replace(old, '1, "twelve", true')
        else:
            invalid = source.read_text().replace("value.trim().toUpperCase()", "value.trim().missing()")
        file.write_text(invalid)
        results[name]["reject_ms"] = timed(cwd, command, False)
        file.write_text(source.read_text())
        results[name]["recover_ms"] = timed(cwd, command)
        results[name]["median_ms"] = statistics.median(results[name]["edit_ms"])
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--rounds", type=int, default=10)
    parser.add_argument("--compiler", default="blood")
    parser.add_argument("--desktop", action="store_true", help="also check the UI and rebuild the Blood binary")
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as directory:
        root = Path(directory)
        data = {"validators": run(validators(root, args.compiler), args.rounds)}
        if args.desktop:
            commands = screen(root, args.compiler)
            data["screen"] = run(commands, args.rounds, True)
            cwd, _, source, old, new = commands["Blood"]
            build = [args.compiler, "build", "--dev", "-o", "dispatch"]
            data["first_build_ms"] = timed(cwd, build)
            samples = []
            for i in range(args.rounds):
                # Distinct labels prevent reusing an already linked executable.
                label = new.replace("Add-ons", f"Add-ons {i}")
                (cwd / source.name).write_text(source.read_text().replace(old, label))
                samples.append(timed(cwd, build))
                assert f"Add-ons {i}".encode() in (cwd / "dispatch").read_bytes()
            data["rebuild_ms"] = samples
        print(json.dumps(data, indent=2))
