"""Differential tests and interleaved local benchmarks against workspace code."""
import argparse
import csv
import json
import math
import shutil
import sqlite3
import statistics
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FIXTURES = ROOT / "fixtures/community"
CACHE = Path.home() / ".cache/agent-work/flightsim-things/blood/context"


def baseline(commands):
    response = subprocess.run(["node", HERE / "baseline.mjs"], input=json.dumps(commands),
                              capture_output=True, text=True)
    if response.returncode:
        raise RuntimeError(response.stderr)
    rows = [json.loads(row) for row in response.stdout.splitlines()]
    assert len(rows) == len(commands)
    return rows


def package(path, manifest, files=None):
    path.mkdir(parents=True)
    (path / "manifest.json").write_text(manifest if isinstance(manifest, str) else json.dumps(manifest))
    if files is None:
        return
    layout = []
    for name, content in files.items():
        layout.append({"path": name})
        if content is None:
            continue
        dest = path / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(content if isinstance(content, bytes) else content.encode())
    (path / "layout.json").write_text(json.dumps({"content": layout}))


def cases(tmp):
    yield "2020", FIXTURES / "msfs2020"
    yield "2024", FIXTURES / "msfs2024"
    root = tmp / "Packages"
    scenery = {"content_type": "scenery"}
    xml = '<FSData><Airport ident="ksea" iata="sea" name="A &amp; B"/></FSData>'
    for parent in ["Community2024", "Community", "Official2024/Steam", "Official2020/OneStore"]:
        package(root / parent / "shared", {"title": parent})
    package(root / "Community2024/override", "[]")
    package(root / "Community/Override", "\ufeff" + json.dumps({"title": " Fallback "}))
    package(root / "Official2024/Steam/official", scenery, {"ignored.xml": xml})
    package(root / "Official2020/OneStore/old", {})
    package(root / "Official2024/direct", {})
    yield "2024", root
    yield "2024", root / "Community"
    yield "2020", root / "Community"
    standalone = tmp / "standalone"
    package(standalone / "Community", {"title": " Installer ", "creator": 42})
    package(standalone / "Official", {"content_type": "AIRCRAFT"})
    yield "2024", standalone
    airport = tmp / "airports"
    for name, files in {
        "mixed": {"airports.xml": xml, "AirportServices/KSFO/Services.spb": "",
                  "AirportServices/Shared/Services.xml": "<Services/>"},
        "utf16": {"a.xml": xml.encode("utf-16")},
        "utf16be": {"a.xml": b"\xfe\xff" + xml.encode("utf-16-be")},
        "sample-airport-cyul-montreal": {"scenery/data.BGL": None},
        "nested": {"data.xml": '<FSData><Item><Airport ident="XXXX"/></Item></FSData>'},
        "model": {"SimObjects/airplanes/737/model.a/ignored.xml": None},
        "missing": None,
        "broken": {"ok.xml": xml, "invalid.xml": "<FSData><Airport></FSData>"},
        "doctype": {"a.xml": "<!DOCTYPE x><FSData/>"},
        "dup": {"a.xml": xml, "A.XML": xml},
        "traversal": {"../outside.xml": None},
        "badcode": {"a.xml": '<FSData><Airport ident="!"/></FSData>'},
        "external": {"escape.xml": None},
    }.items():
        package(airport / name, scenery, files)
    (tmp / "outside.xml").write_text(xml)
    (airport / "external/escape.xml").symlink_to(tmp / "outside.xml")
    (airport / "link").symlink_to(airport / "mixed", target_is_directory=True)
    package(airport / "bad", "null")
    package(airport / "invalid", "{")
    yield "2024", airport


def canonical(inv, blood=False):
    if blood:
        inv["warnings"] = [s.split(":", 1)[0] for s in inv["warnings"]]
    inv["warnings"].sort()
    inv["addons"].sort(key=lambda a: a["folder"])
    for a in inv["addons"]:
        a.pop("incomplete", None)
        a["airports"].sort(key=lambda p: p["key"])
    return inv


def plan_mutations():
    values = ["", "  ", "ksea", "KEÉ", "ß", "A-1", "-1", "x1x", "aa1", True, None,
              [], {}, 0, 3, 1.1, 100000, 604800, "01", "0.0", "3.5", "5e2", "-0",
              "012:40:00", "2:01:02", "+3", "9999999999999999999999"]
    for section, key in [("origin", "icao_code"), ("aircraft", "icaocode"), ("atc", "callsign"),
                         ("fetch", "status"), ("general", "initial_altitude"),
                         ("general", "route"), ("times", "est_time_enroute")]:
        for value in values:
            yield {section: {key: value}}
    for alternate in [[], [None], ["A"], [{}, "B"], None, False, {}]:
        yield {"alternate": alternate}


def compare(binary, tmp, worker=None):
    folders = list(cases(tmp))
    commands = []
    for i, (sim, path) in enumerate(folders):
        directory = tmp / f"ref{i}"
        directory.mkdir()
        commands.append(["scan", str(directory), sim, str(path)])
    expected_scans = baseline(commands)
    if worker:
        hybrid = []
        for i, (sim, path) in enumerate(folders):
            directory = tmp / f"hybrid{i}"
            directory.mkdir()
            hybrid.append(["worker", str(directory), sim, str(path), 1, str(worker)])
        for result, reference in zip(baseline(hybrid), expected_scans, strict=True):
            assert canonical(result) == canonical(reference), (result, reference)
        print(f"{len(hybrid)} worker imports agreed, including original manifest text")
    for (sim, path), expected in zip(folders, expected_scans, strict=True):
        actual = json.loads(subprocess.check_output([binary, "scan", sim, path]))
        left, right = canonical(expected), canonical(actual, True)
        if left != right:
            import difflib
            fmt = lambda obj: json.dumps(obj, indent=2, sort_keys=True).splitlines()
            raise AssertionError("\n".join(difflib.unified_diff(fmt(left), fmt(right), "TypeScript", "Blood")))
        print(f"{sim} {path.name}: {len(left['addons'])} packages, {len(left['warnings'])} warnings")
    for sim, path in [("2024", tmp / "not-installed"), ("2020", "relative"), ("1998", FIXTURES)]:
        result = subprocess.run([binary, "scan", sim, path], capture_output=True)
        assert result.returncode == 1 and result.stderr, (sim, path, result)
    plan = json.loads((HERE / "example-plan.json").read_text())
    commands = []
    for i, patch in enumerate([
        {}, {"atc": {}, "general": {"icao_airline": "AC", "flight_number": 74}},
        {"atc": {}, "general": {}, "aircraft": {"icao_code": "B738", "reg": "N-1"}},
        {"atc": {}, "general": {}, "aircraft": {"icao_code": "C172"}},
        {"times": {"est_time_enroute": 1890}, "alternate": {"icao_code": "KPDX"}},
        {"fetch": {"status": "Error"}}, {"origin": {}}, {"destination": {"icao_code": "!"}},
        {"aircraft": {"icaocode": "B1234"}}, {"atc": {"callsign": "-AB"}},
        {"general": {"route_distance": 50001}}, {"times": {"est_time_enroute": "00:60:12"}},
        {"alternate": [{"icao_code": "AB"}]}, {"general": {"route": "x" * 4097}},
        *plan_mutations(),
    ]):
        f = tmp / f"plan{i}.json"
        f.write_text(json.dumps(plan | patch))
        commands.append(["plan", str(f)])
    for cmd, expected in zip(commands, baseline(commands), strict=True):
        run = subprocess.run([binary, *cmd], capture_output=True, text=True)
        if "error" in expected:
            assert run.returncode == 1 and run.stderr, (Path(cmd[1]).read_text(), run)
        else:
            assert run.returncode == 0 and expected == json.loads(run.stdout), (Path(cmd[1]).read_text(), expected, run)
    print(f"{len(commands)} SimBrief cases agreed")


def workload(path, count):
    packages = sorted((FIXTURES / "msfs2024").iterdir())
    for i in range(count):
        src = packages[i % len(packages)]
        shutil.copytree(src, path / f"{src.name}-{i:05}")


def benchmarks(binary, tmp, sizes, rounds, rescan=False, worker=None):
    for size in sizes:
        path = tmp / str(size)
        workload(path, size)
        groups = {("Worker" if worker else "Blood"): [], ("Unchanged" if rescan else "TypeScript"): []}
        for block, order in enumerate([list(groups), list(reversed(groups))]):
            for name in order:
                dest = tmp / f"{name}-{size}-{block}"
                dest.mkdir()
                args = ["measure", str(dest), "2024", str(path), str(rounds + 2)]
                if name in ("Blood", "Unchanged"):
                    if name == "Unchanged":
                        args[0] = "rescan"
                    rows = [json.loads(line) for line in subprocess.check_output([binary, *args]).splitlines()]
                    assert [r["written"] for r in rows] == [True] + [name == "Blood"] * (rounds + 1)
                    with sqlite3.connect(dest / "dispatch-v1.sqlite") as db:
                        assert db.execute("pragma integrity_check").fetchone() == ("ok",)
                        payload = db.execute("select inventory from scans where sim=1").fetchone()[0]
                        assert len(json.loads(payload)["addons"]) == size
                else:
                    if name == "Worker":
                        args.append(str(worker))
                    rows, = baseline([args])
                assert len(rows) == rounds + 2
                groups[name].extend(rows[2:])
        counts = {(r["packages"], r["airports"], r["warnings"], r["hits"])
                  for rows in groups.values() for r in rows}
        assert len(counts) == 1 and next(iter(counts))[0] == size, counts
        print(size, "packages. Median / p95 milliseconds")
        for name, rows in groups.items():
            for key in ["scan_ns", "write_read_ns", "filter_ns", "total"]:
                values = sorted((sum(v for k, v in r.items() if k.endswith("_ns"))
                                 if key == "total" else r[key]) / 1e6 for r in rows)
                print(f"  {name:12} {key:16} {statistics.median(values):9.3f} / {values[math.ceil(.95*len(values))-1]:9.3f}")
        yield str(size), groups


def save_results(path, data):
    if path.suffix == ".csv":
        with path.open("w", newline="") as output:
            writer = csv.writer(output, lineterminator="\n")
            fields = ["packages", "airports", "warnings", "hits", "scan_ns", "write_read_ns", "filter_ns"]
            writer.writerow(["app", "sample", *fields])
            for groups in data.values():
                for name, rows in groups.items():
                    for i, row in enumerate(rows, 1):
                        writer.writerow([name, i, *(row[key] for key in fields)])
    else:
        path.write_text(json.dumps(data, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("binary", type=Path)
    parser.add_argument("--results", type=Path, help="also run benchmarks and save raw samples")
    parser.add_argument("--sizes", type=int, nargs="+", default=[12, 120, 1200])
    parser.add_argument("--rounds", type=int, default=6)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--rescan", action="store_true",
                      help="compare forced replacement with skipping unchanged writes in the same Blood binary")
    mode.add_argument("--worker", type=Path, help="compare the Blood subprocess and original scanner with the same TS storage")
    parser.add_argument("--scratch", type=Path, default=CACHE,
                        help="parent of the disposable fixtures and databases, e.g. /dev/shm on Linux")
    args = parser.parse_args()
    args.scratch.mkdir(parents=True, exist_ok=True)
    # Inventory payloads include every absolute path. Keep those the same
    # length when moving the experiment from the default cache to tmpfs.
    padding = max(0, len(str(CACHE.resolve())) - len(str(args.scratch.resolve())))
    with tempfile.TemporaryDirectory(dir=args.scratch.resolve(), prefix="tmp" + "x" * padding) as directory:
        temp = Path(directory)
        worker = args.worker.resolve() if args.worker else None
        compare(args.binary.resolve(), temp, worker)
        if args.results:
            result = dict(benchmarks(args.binary.resolve(), temp, args.sizes, args.rounds, args.rescan, worker))
            save_results(args.results, result)
