// Fastest CSV Dedupe Sprint — deduplicate a CSV by whole line.
//
// Reads the single *.in file in the input directory and writes the
// matching *.out file: header once, unchanged; exact duplicate data
// rows removed, first occurrence kept, original order preserved.
//
// Why whole lines and no CSV parsing: the brief defines a row as a
// line and duplicates as exact, so parsing fields would only add
// ways to be wrong — it could merge rows that differ in quoting or
// spacing ("a,b" vs '"a",b') and mangle quoted commas/unicode that
// must pass through untouched. Comparing raw lines is both the
// specified semantics and the fastest correct approach.

import { mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const inputName = readdirSync(inputDir)
  .filter((name) => name.endsWith('.in'))
  .sort()[0];
if (!inputName) throw new Error(`no .in file in ${inputDir}`);
const outPath = join(outputDir, `${inputName.slice(0, -'.in'.length)}.out`);
mkdirSync(outputDir, { recursive: true });

let text = readFileSync(join(inputDir, inputName), 'utf8');

// CRLF: a '\r' immediately before '\n' is part of the line ending,
// not of the row, so normalize CRLF to LF before splitting. This
// keeps a CRLF file's rows equal to their LF twins and makes every
// output line end in a plain '\n' as required. A lone '\r' elsewhere
// is data and is preserved. The includes() guard keeps pure-LF
// files (the common case) off the replace path entirely.
if (text.includes('\r')) text = text.replaceAll('\r\n', '\n');

// Empty file: no header exists, so invent none — output is empty.
if (text === '') {
  writeFileSync(outPath, '');
} else {
  const lines = text.split('\n');

  // A file ending in '\n' splits into a phantom '' after the final
  // newline: that is the single trailing empty line, ignored. Pop
  // exactly one — popping more would eat real blank data rows, and
  // a last row without a trailing newline is still a row.
  if (lines[lines.length - 1] === '') lines.pop();

  // The header is kept apart from the seen set: it is printed once
  // unchanged, and a data row that happens to equal the header is a
  // real row, kept (once) like any other.
  const kept = [lines[0]];
  const seen = new Set();

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    // Size-change trick: add() then compare sizes tells us whether
    // the row was new with a single hash lookup, instead of hashing
    // twice for has() + add() on every first occurrence. Set lookup
    // is O(1) average, so the pass is O(n) — benchmarked ~130x
    // faster than an indexOf loop on 200k duplicate-heavy rows, and
    // level with has()+add() overall (see README).
    const sizeBefore = seen.size;
    seen.add(line);
    if (seen.size !== sizeBefore) kept.push(line);
  }

  // One join, one write: every kept line (header, blank rows, last
  // row) ends in '\n', including when the input's last row had none.
  writeFileSync(outPath, kept.join('\n') + '\n');
}
