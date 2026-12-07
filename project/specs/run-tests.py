#!/usr/bin/env python3
"""One test entry point for the Luna runner and for the agents (trip atlas queue).

Copied unchanged in behaviour from the 2026-12-07 GPX/challenge queue. The trip atlas
queue changes no .NET code, but the complete suite still runs the Docker-free .NET
unit tests so a regression there is seen.

    run-tests.py                    complete suite: build, typecheck, lint, vitest in every
                                    TS package, then the Docker-free .NET unit tests
    run-tests.py PATH [PATH ...]    focused run; PATH is relative to the repository root

pnpm is not installed here, so this calls tsc, eslint and vitest straight from
`node_modules/.bin` (a directory of symlinks into the main checkout's install).
Every focused TS run first builds all packages (`tsc -b`, incremental), because
render-cli, pdf-client and the web app import their neighbours through `dist`.

PATH forms:
  packages/<pkg>/...  or  services/render-worker/...   vitest file or directory in that package
  apps/web/...                                         vitest file or directory in the web app
  dotnet/...                                           the whole Docker-free unit project
                                                       (dotnet test cannot select by file)
Exit status is 0 only when every part passed. Every part runs even if an earlier one failed,
except that a failed build skips the tests that need it.
"""
from __future__ import annotations

import fcntl
import os
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
BIN = REPO / "node_modules" / ".bin"
BUILD_ORDER = ["packages/atlas-core", "packages/map-sources", "packages/ui",
               "packages/pdf-client", "packages/render-cli", "services/render-worker"]
TS_TEST_DIRS = ["packages/atlas-core", "packages/map-sources", "packages/pdf-client",
                "packages/render-cli", "services/render-worker", "apps/web"]
NET_FILTER = "FullyQualifiedName!~JourneyBook.Tests.Api."
# /tmp is read-only in the offline sandbox (`bwrap --ro-bind / /`), so scratch space lives in the tree.
SCRATCH = REPO / "node_modules" / ".tmp"
ENV = dict(os.environ, DOTNET_NOLOGO="1", DOTNET_CLI_TELEMETRY_OPTOUT="1",
           DOTNET_CLI_HOME=str(SCRATCH / "dotnet-home"), TMPDIR=str(SCRATCH / "tmp"),
           NUGET_XMLDOC_MODE="skip", MSBUILDDISABLENODEREUSE="1")


def run(command: list[str], cwd: Path) -> int:
    shown = cwd.relative_to(REPO) if cwd != REPO else Path(".")
    print(f"$ ({shown}) {' '.join(command)}", flush=True)
    return subprocess.run(command, cwd=cwd, env=ENV).returncode


def locked(name: str, work):
    """Run `work()` while holding a file lock: parallel agents share one `dist`, `obj` and `bin`."""
    with open(SCRATCH / name, "w") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        try:
            return work()
        finally:
            fcntl.flock(handle, fcntl.LOCK_UN)


def build() -> int:
    return locked("build.lock", lambda: max(run([str(BIN / "tsc"), "-b"], REPO / pkg) for pkg in BUILD_ORDER))


def vitest(pkg: str, files: list[str]) -> int:
    command = [str(REPO / pkg / "node_modules" / ".bin" / "vitest"), "run"]
    if pkg == "apps/web":
        command += ["--dir", "src"]
    else:
        command += ["--testTimeout=60000", "--hookTimeout=60000"]
    return run(command + files, REPO / pkg)


def dotnet() -> int:
    return locked("dotnet.lock", _dotnet)


def _dotnet() -> int:
    return run(["dotnet", "test", "JourneyBook.slnx", "--nologo", "--no-restore",
                "--filter", NET_FILTER, "-m:1", "-nodeReuse:false",
                "-p:UseSharedCompilation=false"], REPO)


def package_of(path: str) -> str | None:
    return next((p for p in TS_TEST_DIRS if path == p or path.startswith(p + "/")), None)


def main(argv: list[str]) -> int:
    (SCRATCH / "tmp").mkdir(parents=True, exist_ok=True)
    if not argv:
        if build():
            print("run-tests.py: build failed; skipping the tests", file=sys.stderr)
            return 1
        results = [run([str(BIN / "tsc"), "--noEmit"], REPO / pkg) or
                   run([str(BIN / "tsc"), "-p", "tsconfig.test.json"], REPO / pkg)
                   for pkg in TS_TEST_DIRS if pkg != "apps/web"]
        results.append(run([str(BIN / "tsc"), "-b"], REPO / "apps" / "web"))
        results.append(run([str(BIN / "eslint"), "."], REPO))
        results += [vitest(pkg, []) for pkg in TS_TEST_DIRS]
        results.append(dotnet())
        return 0 if not any(results) else 1

    by_pkg: dict[str, list[str]] = {}
    want_net = False
    for arg in argv:
        if arg.startswith("dotnet/") or arg.startswith("apps/api"):
            want_net = True
        elif (pkg := package_of(arg)) is not None:
            by_pkg.setdefault(pkg, []).append(arg[len(pkg) + 1:] or ".")
        else:
            print(f"run-tests.py: not a known test path: {arg}", file=sys.stderr)
            return 2
    results: list[int] = []
    if by_pkg:
        if build():
            print("run-tests.py: build failed; skipping the TS tests", file=sys.stderr)
            results.append(1)
        else:
            results += [vitest(pkg, files) for pkg, files in by_pkg.items()]
    if want_net:
        results.append(dotnet())
    return 0 if not any(results) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
