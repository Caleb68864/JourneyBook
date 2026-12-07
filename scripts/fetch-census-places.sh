#!/usr/bin/env bash
# Downloads the Census Gazetteer national places file (a US government work,
# public domain under 17 U.S.C. 105), converts it, and writes the bundled list.
# Run from anywhere with: bash scripts/fetch-census-places.sh [YEAR]
set -euo pipefail

# With no YEAR, try this year and step back: a year's Gazetteer appears months after it starts.
cd "$(dirname "$0")/.."
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT
if [[ $# -ge 1 ]]; then YEARS=("$1"); else
  THIS_YEAR="$(date +%Y)"; YEARS=("$THIS_YEAR" $((THIS_YEAR - 1)) $((THIS_YEAR - 2)))
fi
FOUND=""
for YEAR in "${YEARS[@]}"; do
  if curl -fsL "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/${YEAR}_Gazetteer/${YEAR}_Gaz_place_national.zip" -o "$TEMP_DIR/places.zip"; then
    FOUND="$YEAR"; break
  fi
  echo "No ${YEAR} Gazetteer yet." >&2
done
if [[ -z "$FOUND" ]]; then
  echo "No Gazetteer places file found for: ${YEARS[*]}" >&2
  exit 1
fi
echo "Using the ${FOUND} Gazetteer."
unzip -q "$TEMP_DIR/places.zip" -d "$TEMP_DIR/unpacked"
PLACE_FILE="$(find "$TEMP_DIR/unpacked" -type f -name '*.txt' -print -quit)"
if [[ -z "$PLACE_FILE" ]]; then
  echo "No Gazetteer text file found in the downloaded archive." >&2
  exit 1
fi
node packages/render-cli/dist/cli.js places-import --from "$PLACE_FILE" --out data/places/us-places.tsv
echo "Review and commit data/places/us-places.tsv."
