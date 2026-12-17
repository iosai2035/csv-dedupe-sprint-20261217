# Fastest CSV Dedupe Sprint in Node

[![make.fun bounty](https://make.fun/badge/u-jackxyz72-fastest-csv-dedupe-sprint-in-node-23c99a96.svg)](https://make.fun/bounty/u-jackxyz72-fastest-csv-dedupe-sprint-in-node-23c99a96?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-fastest-csv-dedupe-sprint-in-node-23c99a96)
[![rank](https://make.fun/badge/u-jackxyz72-fastest-csv-dedupe-sprint-in-node-23c99a96/iosai2035/csv-dedupe-sprint-20261217/rank.svg)](https://make.fun/bounty/u-jackxyz72-fastest-csv-dedupe-sprint-in-node-23c99a96?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-fastest-csv-dedupe-sprint-in-node-23c99a96)
[![reward](https://make.fun/badge/u-jackxyz72-fastest-csv-dedupe-sprint-in-node-23c99a96/iosai2035/csv-dedupe-sprint-20261217/reward.svg)](https://make.fun/bounty/u-jackxyz72-fastest-csv-dedupe-sprint-in-node-23c99a96?utm_source=github&utm_medium=readme&utm_campaign=u-jackxyz72-fastest-csv-dedupe-sprint-in-node-23c99a96)

One short Node program (`main.ts`, the node22 entrypoint — Node 22
runs TypeScript files directly by stripping types, and the file is
plain JavaScript syntax, standard library only) that reads
a CSV file from `/input/<id>.in` and writes the deduplicated CSV to
`/output/<id>.out`: the header printed once unchanged, exact duplicate
data rows removed keeping the first occurrence in original order, rows
compared as whole lines, a single trailing empty line ignored, and
every output line ending in a newline.

## Run

```sh
node main.ts
```

Input and output directories default to `/input` and `/output`, and
can be overridden with `MAKEFUN_INPUT_DIR` and `MAKEFUN_OUTPUT_DIR`.

## Test

```sh
node test_entry.mjs
```

Spawns `main.ts` against temporary directories and asserts exact
output bytes for duplicate removal, header-only and empty files,
missing/trailing newlines, blank rows, a data row equal to the
header, quoted commas, unicode, CRLF input, and a generated
20,000-row case checked against a reference implementation.

## Design notes

- **Whole-line comparison, no CSV parsing.** The brief defines rows
  as lines and duplicates as exact, so parsing fields could only
  merge rows that differ in quoting or spacing and risk mangling
  quoted commas or unicode. Raw-line comparison is the specified
  semantics and the fastest correct approach.
- **`Set` for O(n) dedupe.** Average O(1) lookup per row, versus
  O(n²) for scanning an array with `indexOf`/`includes`. Kept rows
  are collected in an array, so first-occurrence order is preserved
  exactly.
- **Size-change trick.** `seen.add(line)` followed by a size
  comparison detects a new row with one hash lookup instead of
  hashing twice for `has()` + `add()`.
- **Header kept out of the seen set**, so a data row identical to
  the header is kept once, like any other row.
- **Exactly one trailing empty line ignored.** Splitting on `'\n'`
  leaves a phantom `''` after a final newline; popping exactly one
  preserves real blank data rows, and a last row with no trailing
  newline is still a row. An empty file produces an empty output —
  no header is invented.
- **CRLF normalized to LF.** A `'\r'` immediately before `'\n'` is
  part of the line ending, not the row, so CRLF rows dedupe against
  their LF twins and every output line ends in a plain `'\n'`. A
  lone `'\r'` elsewhere is data and is preserved.
- **One read, one join, one write.** No streaming machinery, no
  dependencies, nothing to configure.

## Benchmark

Median dedupe-pass time over repeated runs on synthetic 200,000-row
inputs (Node 24, local machine), comparing the shipped approach
against the obvious alternatives:

| Approach | 2k distinct rows | ~121k distinct rows |
| --- | ---: | ---: |
| Size-change trick (shipped) | 13.6 ms | 48.9 ms |
| `has()` + `add()` loop | 12.9 ms | 48.5 ms |
| `[header, ...new Set(rows)]` | 15.7 ms | 46.3 ms |
| `indexOf` loop, O(n²) | 1,726 ms | — (far slower) |

The three `Set` variants are within noise of each other; the
size-change trick is kept because it does one hash lookup per row,
needs no sliced copy of the rows, and keeps the header handling
explicit. All of them are roughly two orders of magnitude faster
than scanning an array for each row.
