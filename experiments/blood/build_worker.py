"""Build the same scanner sources without the desktop package's native link inputs."""
import argparse
import shutil
import subprocess
import tempfile
from pathlib import Path

from lab import CACHE, HERE

MANIFEST = """Package {
    name: "dispatch"
    toolchain: "0.0.25"
    entry: "dispatch.worker.main"
    caps: [.Fs, .Stdio, .Env]
    deps: [Dep { name: "xml", source: .Blood }]
}
"""


def build(compiler, output):
    CACHE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as folder:
        package = Path(folder)
        for name in ("worker.blood", "flights.blood", "airports.blood", "library.blood"):
            shutil.copy(HERE / name, package)
        shutil.copy(HERE / "scanner.lock", package / "package.lock")
        (package / "package.blood").write_text(MANIFEST)
        subprocess.run([compiler, "--frozen", "build", "--release", "-o", output.resolve()],
                       cwd=package, check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--compiler", default="blood")
    parser.add_argument("-o", type=Path, default=HERE / "scanner")
    args = parser.parse_args()
    build(args.compiler, args.o)
