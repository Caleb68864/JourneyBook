#!/bin/sh
# No args: whole TS suite. With paths: run each package's vitest on its own files.
export PATH=/tmp/claude-1000/s/660133020509/scratchpad/bin:$PATH
if [ $# -eq 0 ]; then exec pnpm -r test; fi
rc=0
for pkg in packages/atlas-core packages/render-cli packages/pdf-client packages/map-sources apps/web services/render-worker; do
  files=""
  for f in "$@"; do case "$f" in "$pkg"/*) files="$files ${f#$pkg/}";; esac; done
  [ -n "$files" ] && { (cd $pkg && pnpm exec vitest run $files) || rc=1; }
done
exit $rc
