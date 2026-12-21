# Spec 02 — GPX/KML parser robustness

Depends: none
Verify: packages/atlas-core/src/track-parse.test.ts

## Goal
Fix in `packages/atlas-core/src/track-parse.ts`:
a. `xml()` finds a tag end with `text.indexOf(">", i + 1)`; a `>` inside a quoted attribute value (`<wpt lat="1" lon="2" x="a>b">`) wrongly fails. Scan for the closing `>` tracking quote state.
b. KML `<coordinates>` split on whitespace rejects `1, 2, 0 3, 4, 0` (spaces after commas). Normalise `\s*,\s*` to `,` before splitting on whitespace.
c. Multiple GPX `<trk>` elements or KML `LineString`s: only the first is used, silently. Join all, in document order, as the existing code joins segments of one track. Add no new warning if all are used.
d. Deep nesting (e.g. 200000 nested `<a>`) throws raw `RangeError`. Cap element depth at 100 and throw the existing `INVALID` message ("That file is not valid GPX or KML, so it could not be imported."). Make sure any recursive helper (`all`, `content`) cannot overflow before that: the depth check must fire while building the tree.
e. `cleanName` slices at 80 UTF-16 units and can leave a lone surrogate; `decode` accepts `&#xD800;`. Slice by code point (`Array.from(v).slice(0,80).join("")`) and leave numeric entities for surrogate code points (0xD800-0xDFFF) undecoded as the existing code already does for out-of-range ones.

## Allowed files
- packages/atlas-core/src/track-parse.ts
- packages/atlas-core/src/track-parse.test.ts
- project/specs-1214/reports/02.md

## Tests (append to track-parse.test.ts, continue numbering T13...)
1. T13: attribute value containing `>` parses.
2. T14: `1, 2, 0 3, 4, 0` yields two points in order.
3. T15: two `<trk>` elements yield the points of both in order; same for two KML LineStrings.
4. T16: 200000 nested elements throws the `INVALID` message, not RangeError.
5. T17: an 80-code-point name ending in an emoji is not cut in half (no lone surrogate in result: `/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/` does not match) and `&#xD800;` yields no lone surrogate.
