// Fastest CSV Dedupe Sprint in Node.
//
// Entrypoint is main.ts: Node 22 runs TypeScript files directly by
// stripping types, and this file is plain JavaScript syntax (valid
// TypeScript with no annotations to strip), standard library only.
// CommonJS require() is used on purpose: with no package.json
// "type" field, a .ts entrypoint defaults to CommonJS, so Node
// runs it as-is instead of detecting and reparsing it as ESM.
//
// Reads the single *.in CSV file from the input directory and writes
// the deduplicated CSV to <id>.out in the output directory.

const { mkdirSync, readdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const inputName = readdirSync(inputDir).find((name) => name.endsWith('.in'));
if (!inputName) {
  throw new Error(`no .in file found in input directory: ${inputDir}`);
}
const outputName = inputName.slice(0, -'.in'.length) + '.out';

// One read of the whole file: for a dedupe sprint this beats any
// streaming setup, and the rows are needed as whole lines anyway.
let text = readFileSync(join(inputDir, inputName), 'utf8');

// Normalize CRLF line endings to LF so a row written with CRLF
// dedupes against its LF twin and the output is pure LF. Only the
// two-character sequence is replaced, so a lone '\r' inside a row
// is data and survives untouched. The includes() guard keeps the
// common all-LF file off the replace path entirely.
if (text.includes('\r')) {
  text = text.replaceAll('\r\n', '\n');
}

const lines = text.split('\n');

// Splitting leaves one phantom '' after a final newline: that is
// the line terminator, not a blank row, so pop exactly one trailing
// ''. Popping only one keeps a real blank last row (which shows up
// as two trailing ''), and a last row with no trailing newline is
// untouched. An empty file splits to [''] and becomes [] here, so
// it produces an empty output with no header invented.
if (lines[lines.length - 1] === '') {
  lines.pop();
}

const kept = [];
if (lines.length > 0) {
  // The header is printed once, unchanged, and is deliberately NOT
  // added to the seen set: a data row identical to the header is a
  // real row and must be kept (once), like any other.
  kept.push(lines[0]);

  // Rows are compared as whole lines, never parsed into fields:
  // duplicates are defined as exact, so parsing could only merge
  // rows that differ in quoting or spacing, and raw lines keep
  // quoted commas and unicode exactly as they arrived. Blank lines
  // among the data are rows too — '' goes through the same set, so
  // the first is kept and later ones drop.
  //
  // A Set gives average O(1) lookup per row (O(n) overall), and
  // collecting kept rows in an array preserves first-occurrence
  // order exactly. The size-change trick — add, then check whether
  // the size grew — detects a new row with a single hash lookup
  // instead of hashing twice for has() followed by add(). The size
  // is cached in a local and only refreshed when a row is new, so
  // the hot loop does no repeated property reads on the set.
  const seen = new Set();
  let seenSize = 0;
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    seen.add(line);
    if (seen.size !== seenSize) {
      seenSize = seen.size;
      kept.push(line);
    }
  }
}

mkdirSync(outputDir, { recursive: true });

// One join and one write. Every output line ends in '\n' (the
// trailing + '\n'), except that an empty input stays truly empty.
writeFileSync(
  join(outputDir, outputName),
  kept.length === 0 ? '' : kept.join('\n') + '\n',
);
