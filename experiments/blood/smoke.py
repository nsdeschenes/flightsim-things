"""X11 integration test for the default Linux window at 1x with DejaVu Sans."""
import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import time

from PIL import ImageGrab

from lab import CACHE, FIXTURES, HERE

PRIMARY = (21, 92, 216)
GOLD = (255, 213, 115)
SELECTED = (227, 238, 255)


def xdo(*args):
    return subprocess.check_output(["xdotool", *map(str, args)], text=True).strip()


def wait_for(condition, description):
    until = time.monotonic() + 20
    while time.monotonic() < until:
        if condition():
            return
        time.sleep(.08)
    shot = CACHE / "smoke-failure.png"
    ImageGrab.grab().save(shot)
    raise AssertionError(f"Timed out waiting for {description}. See {shot}")


@contextmanager
def window(binary, profile, demo):
    cmd = [binary]
    if demo:
        cmd += ["demo", FIXTURES]
    app = subprocess.Popen(cmd, cwd=HERE, env=dict(os.environ, DISPATCH_HOME=str(profile)))
    try:
        def visible():
            if app.poll() is not None:
                raise RuntimeError(f"Exited before rendering with code {app.returncode}")
            return ImageGrab.grab().convert("RGB").tobytes().count(bytes(PRIMARY)) > 80

        wait_for(visible, "first frame")
        wid, = xdo("search", "--onlyvisible", "--name", "^Flightsim Things$").splitlines()
        xdo("windowfocus", wid)
        coords = dict(line.split("=") for line in xdo("getwindowgeometry", "--shell", wid).splitlines())
        assert (coords["WIDTH"], coords["HEIGHT"]) == ("1180", "760"), coords
        x, y = int(coords["X"]), int(coords["Y"])

        def click(px, py, text=None):
            xdo("mousemove", "--window", wid, px, py, "click", 1)
            if text:
                xdo("type", "--delay", 45, text)
            xdo("mousemove", "--window", wid, 10, 10)
            time.sleep(.35)

        def expect(px, py, color, label):
            wait_for(lambda: ImageGrab.grab(bbox=(x+px, y+py, x+px+1, y+py+1))
                     .convert("RGB").getpixel((0, 0)) == color, label)

        yield click, expect
        xdo("key", "ctrl+q")
        assert app.wait(timeout=10) == 0
    finally:
        if app.poll() is None:
            app.terminate()
            app.wait(timeout=10)


def run(binary, profile):
    with window(binary, profile, True) as (click, expect):
        click(105, 144, "SEA")
        click(151, 296)  # second matching package belongs to MSFS 2024
        expect(50, 296, SELECTED, "second Seattle installation")
        click(608, 30)
        click(161, 299)
        expect(161, 299, GOLD, "KSEA marker")
        click(264, 303)
        expect(264, 303, GOLD, "CYUL marker")
        click(1054, 98)
        expect(421, 400, GOLD, "zoom centered on selected airport")
        click(695, 30)
        expect(55, 410, PRIMARY, "flight form")
        click(108, 511, "example-plan.json")
        click(102, 558)
        expect(55, 446, PRIMARY, "imported estimates")
        click(96, 448)
        expect(507, 319, SELECTED, "saved planned flight")
        click(635, 320)
        expect(600, 319, SELECTED, "in-flight status")
    with window(binary, profile, True) as (click, expect):
        click(695, 30)
        expect(600, 319, SELECTED, "flight after restart")
        click(531, 212)
        expect(161, 299, GOLD, "flight to scenery link")
    with window(binary, profile, False) as (click, expect):
        click(788, 29)
        expect(169, 271, PRIMARY, "scan button")
        click(120, 222, str(FIXTURES / "msfs2020"))
        click(92, 270)
        click(235, 270)
        click(510, 29)
        expect(51, 261, SELECTED, "first row after local scan")
    # Use an independent reader after the native connection has closed.
    for name in ("demo", "local"):
        with sqlite3.connect(f"file:{profile}/{name}/dispatch-v1.sqlite?mode=ro", uri=True) as db:
            assert db.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
            scans = db.execute("SELECT inventory FROM scans").fetchall()
            assert len(scans) == (2 if name == "demo" else 1)
            assert all(len(json.loads(row[0])["addons"]) == 6 for row in scans)
            log = db.execute("SELECT plan, stage FROM logbook").fetchall()
            if name == "demo":
                (plan, stage), = log
                assert stage == "In flight" and json.loads(plan)["callsign"] == "ASA42"
            else:
                assert not log
    print("Passed search, selection, markers, zoom, import, save, status, restart, link, settings, scan and isolation")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("binary", type=Path)
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as directory:
        run(args.binary.resolve(), Path(directory))
