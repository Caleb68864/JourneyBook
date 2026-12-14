# Spec 03 — Trip YAML reader gaps

Depends: none
Verify: packages/atlas-core/src/trip-yaml.test.ts

## Goal
In `packages/atlas-core/src/trip-yaml.ts`:
a. Numbers: accept `+40.5`, `.5`, `1.`, and keep rejecting `1e`, `--1`, `.`. (Today these become strings and validation says "must be a number".)
b. Double-quoted escapes: decode `\uXXXX`, `\xXX`, `\/`; invalid escapes keep today's behaviour.
c. Quoted keys (`"a b": 1`, `'a b': 1`) are accepted as mapping keys. The `__proto__`/`constructor`/`prototype` and duplicate-key rules still apply to them.
d. Line endings: split on `/\r\n|\r|\n/` so a CR-only file parses.
e. Depth: nested block or flow structures deeper than 100 levels throw the module's existing user-facing parse error type (look at how other syntax errors are raised), never a raw `RangeError`.

## Allowed files
- packages/atlas-core/src/trip-yaml.ts
- packages/atlas-core/src/trip-yaml.test.ts
- project/specs-1214/reports/03.md

## Tests (append, numbered T50...)
T50 `lat: +40.5` is the number 40.5; T51 `x: .5` is 0.5 and `x: 1.` is 1; T52 `"é"` decodes to é; T53 quoted key works and quoted `"__proto__": 1` is rejected; T54 CR-only input `a: 1\rb: 2` parses to two keys; T55 `a: ` followed by 100000 `[` throws the parse error not RangeError; T56 20000 indented nested keys throws the parse error.
