# Spec 02: the trip YAML reader

Task: JT02
Depends: 01
Locks: atlas-core
Verify: packages/atlas-core/src/trip-yaml.test.ts

## Goal

`readTripYaml(text)` turns the YAML subset that trip files use into plain JSON-like values (objects, arrays, strings,
numbers, booleans, null), and refuses everything outside the subset with a line number. No dependency may be added, so
this is a small hand-written reader. It does not know about trips: the schema is spec 03.

## Read

- `project/specs/README.md`: "atlas-core `trip-yaml.ts`" (the subset, the exact error texts, the worked example), decision 2,
  and the two fixture files shown under "Fixtures and worked examples" (`three-stop.yaml`, `owner-shape.yaml`): both must read correctly
- `packages/atlas-core/src/trip-yaml.ts` (stub from spec 01: keep the export)
- `packages/atlas-core/src/track-parse.ts` (a hand-written tokenizer in this package, for style)

## Allowed files

- `packages/atlas-core/src/trip-yaml.ts`, `packages/atlas-core/src/trip-yaml.test.ts`
- `project/specs/reports/02.md`

## Rules

- Line-based. Strip a leading BOM. Split on `\n` (drop a trailing `\r`). For each line, remove a comment (`#` at column 0 or after a space,
  outside quotes) and trailing spaces; skip blank lines. Count indentation in spaces; a tab inside the indentation is an error.
- Parse with an indentation stack: a mapping's keys sit at one column; a nested block is any deeper column on the following lines.
  A sequence may sit at the same column as its parent key (`legs:` then `- ...` at the same indent) or deeper; accept both, as YAML does.
- `- key: value` starts a mapping inside a sequence item; its further keys line up with `key` (column of the dash + 2, or wherever
  the first key starts).
- Flow collections are parsed by a small recursive scanner over the rest of the line, which must close them on that line.
- Scalar typing exactly as the README lists. Quoted scalars are always strings (`"40"` is the string `40`).
- Errors: `throw new Error(\`Trip YAML line ${n}: ${problem}\`)`, where `n` is 1-based and `problem` is one of the README texts. Report the
  first problem found (this layer stops at the first syntax error; the schema layer collects problems).
- Objects are plain object literals, and the reader **rejects the keys `__proto__`, `constructor` and `prototype`**
  with the problem `key "<key>" is not allowed` (a trip file must not be able to touch prototypes).
- Pure function: no I/O. Maximum input 1 MB of text is the caller's job, not checked here.

## Tests (`trip-yaml.test.ts`)

1. T01: the README worked example: each of the three inputs gives exactly the JSON shown (compare `JSON.stringify` of the result).
2. T02: `data/fixtures/trips/three-stop.yaml` content (inline the README text in the test; spec 03 writes the file): result has
   `route` of 3 strings, `places` of 3 objects (the first has `kind` `city`, `lat` 40.925, `lon` -98.342), `legs[1].via[0]` is
   `{ label: "I-80 exit 332", lat: 40.8025, lon: -98.004 }`, `addresses[0].label` is `100 Example Rd, Testville`, `kids.challenges` true.
3. T03: the README `owner-shape.yaml` text: `addresses[0].note` is `Census matched it as "100 EXAMPLE RD"`; `legs[1].via` is
   `["Example Corner"]`; `kids.levels` is `[1, 2, 3]` (numbers); `paper` is `letter`.
4. T04: scalar typing (`it.each` over `v: <text>`): `40` 40, `-97.9692` -97.9692, `1e3` 1000, `1-100000` "1-100000", `NE-22` "NE-22",
   `true` true, `false` false, `null` null, `~` null, `"40"` "40", `'it''s'` "it's", `"a\"b"` `a"b`, `0123` "0123".
5. T05: comments: `a: 1 # note` gives 1; `a: x#y` gives "x#y"; `a: "x # y"` gives "x # y"; a full-line comment and blank lines are ignored;
   a leading `---` line is ignored.
6. T06: nesting: a block sequence at the same indent as its key and one indented deeper give the same result; a nested
   `via:` block sequence inside a `- from:` item (as in `three-stop.yaml`) is attached to that item.
7. T07: flow nesting: `k: { a: [1, { b: c }], d: [] , e: {} }` gives `{"k":{"a":[1,{"b":"c"}],"d":[],"e":{}}}`.
8. T08: errors with line numbers (`it.each`, exact messages): a tab in indentation; `a: &x 1`; `a: *x`; `a: !tag 1`; `a: |`; `a: >`;
   `a: [1, 2` (unclosed flow); `a: "x` (unclosed quote); duplicate key in one mapping; a stray deeper-indented line after a scalar value;
   `just text` at top level (`expected "key: value" or "- item"`). Each message starts `Trip YAML line <n>: ` with the right `n`.
9. T09: `__proto__: 1` and `constructor: 2` are refused with `key "<key>" is not allowed`; `({}).polluted` stays undefined after reading
   `{ __proto__: { polluted: 1 } }` in flow form (also refused).
10. T10: a `\r\n` file and a file with a BOM read the same as the plain `\n` version.
11. T11: an empty file, or only comments, gives `null`; a top-level sequence `- a` gives `["a"]`.

## Acceptance

Numbered tests pass; complete suite passes; only the Allowed files changed.
Not verified: YAML outside the documented subset (by design it is refused).
