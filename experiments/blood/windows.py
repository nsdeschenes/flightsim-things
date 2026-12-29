"""Linux-only desktop measurement. Run inside a fresh, dedicated Xvfb display."""
import argparse
import json
import os
from pathlib import Path
import signal
import subprocess
import tempfile
import time

from PIL import ImageGrab

from lab import CACHE, ROOT


def pss_kib(pid):
    """Count memory once across the process tree, including renderer and GPU."""
    todo = [pid]
    seen = set()
    total = 0
    while todo:
        pid = todo.pop()
        if pid in seen:
            continue
        seen.add(pid)
        proc = Path(f"/proc/{pid}")
        try:
            for entry in (proc / "smaps_rollup").read_text().splitlines():
                if entry.startswith("Pss:"):
                    total += int(entry.split()[1])
            for children in (proc / "task").glob("*/children"):
                todo.extend(map(int, children.read_text().split()))
        except FileNotFoundError:
            pass
    return total


def rendered():
    # Both empty profiles paint the primary blue on the first app frame.
    # Sample using X11 so this includes the window manager and compositor path.
    frame = ImageGrab.grab()
    return frame.convert("RGB").tobytes().count(bytes([21, 92, 216])) > 80


def sample(cmd, directory):
    if rendered():
        raise RuntimeError("Use a clean Xvfb display with no other windows.")
    env = dict(os.environ, HOME=str(directory), DISPATCH_HOME=str(directory / "profile"))
    start = time.perf_counter_ns()
    app = subprocess.Popen(cmd, cwd=ROOT, env=env, start_new_session=True,
                           stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        while not rendered():
            if app.poll() is not None:
                raise RuntimeError(app.stderr.read().decode())
            if time.perf_counter_ns() - start > 30_000_000_000:
                raise TimeoutError("No application frame")
            time.sleep(.01)
        ready = time.perf_counter_ns()
        time.sleep(1)
        return {"ready_ms": (ready-start)/1e6, "pss_kib": pss_kib(app.pid)}
    finally:
        if app.poll() is None:
            app.terminate()
            try:
                app.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(app.pid, signal.SIGKILL)
                app.wait()
        time.sleep(.25)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("binary", type=Path)
    parser.add_argument("--pairs", type=int, default=6)
    args = parser.parse_args()
    electron = ROOT / "packages/electron"
    CACHE.mkdir(parents=True, exist_ok=True)
    results = {"Blood": [], "Electron": []}
    for i in range(args.pairs + 1):
        for key in (list(results) if i % 2 else list(reversed(results))):
            with tempfile.TemporaryDirectory(dir=CACHE) as folder:
                cmd = [args.binary.resolve()]
                if key == "Electron":
                    cmd = [electron / "node_modules/electron/dist/electron", electron,
                           f"--user-data-dir={folder}/electron"]
                    if os.environ.get("SMOKE_NO_SANDBOX") == "1":
                        cmd.append("--no-sandbox")
                data = sample(cmd, Path(folder))
                if i:
                    results[key].append(data)
    print(json.dumps(results, indent=2))
