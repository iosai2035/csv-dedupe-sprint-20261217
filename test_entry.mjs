// Tests for the judged-text entry.
//
// Step 1: run main.ts with MAKEFUN_OUTPUT_DIR pointed at a temp
// dir and assert /output/entry.txt equivalent exists, is UTF-8
// text of 1-1000 chars, and is the size-trick winner (not a foil).
// Step 2: actually EXECUTE the emitted program as main.mjs
// against temp input/output dirs — the emitted program reads
// MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR with /input and /output
// defaults, so no path rewriting is needed — and assert exact
// output bytes for every correctness case in the brief.

import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (error) {
    failed++;
    console.log(`FAIL - ${name}: ${error.message}`);
  }
}

function assertEqual(actual, expected, what) {
  if (actual !== expected) {
    throw new Error(
      `${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

// --- Step 1: main.ts emits a gate-valid entry.txt -----------------
const emitRoot = mkdtempSync(join(tmpdir(), 'csv-dedupe-emit-'));
const emitDir = join(emitRoot, 'output');
let entryText = '';
check('main.ts writes entry.txt within the 1-1000 char gate', () => {
  const result = spawnSync(process.execPath, [join(here, 'main.ts')], {
    env: { ...process.env, MAKEFUN_OUTPUT_DIR: emitDir },
    encoding: 'utf8',
  });
  assertEqual(result.status, 0, `main.ts exit (${result.stderr})`);
  entryText = readFileSync(join(emitDir, 'entry.txt'), 'utf8');
  if (entryText.length < 1 || entryText.length > 1000) {
    throw new Error(`entry.txt is ${entryText.length} chars, gate is 1-1000`);
  }
  if (entryText.trim() === '') {
    throw new Error('entry.txt is only whitespace');
  }
  console.log(`     entry.txt: ${entryText.length} chars`);
});

check('emitted text is the size-trick winner, with env defaults', () => {
  for (const marker of [
    'seen.add(L[i]).size',
    "MAKEFUN_INPUT_DIR:I='/input'",
    "MAKEFUN_OUTPUT_DIR:O='/output'",
    "endsWith('.in')",
    "slice(0,-3)+'.out'",
  ]) {
    if (!entryText.includes(marker)) {
      throw new Error(`entry.txt missing marker ${JSON.stringify(marker)}`);
    }
  }
});

// --- Step 2: execute the emitted main.mjs -------------------------
const programPath = join(emitRoot, 'main.mjs');
writeFileSync(programPath, entryText);

function runCase(name, input, expected, id = 'case') {
  check(name, () => {
    const root = mkdtempSync(join(tmpdir(), 'csv-dedupe-case-'));
    try {
      const inputDir = join(root, 'input');
      // The emitted program writes into /output as given (the brief
      // provides the directory); the test creates it the same way.
      const outputDir = join(root, 'output');
      mkdirSync(inputDir, { recursive: true });
      mkdirSync(outputDir, { recursive: true });
      writeFileSync(join(inputDir, `${id}.in`), input);
      const result = spawnSync(process.execPath, [programPath], {
        env: {
          ...process.env,
          MAKEFUN_INPUT_DIR: inputDir,
          MAKEFUN_OUTPUT_DIR: outputDir,
        },
        encoding: 'utf8',
      });
      assertEqual(result.status, 0, `main.mjs exit (${result.stderr})`);
      assertEqual(
        readFileSync(join(outputDir, `${id}.out`), 'utf8'),
        expected,
        `${id}.out bytes`,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

runCase(
  'basic duplicates keep first occurrence, original order',
  'id,name\n1,ana\n2,bob\n1,ana\n3,cid\n2,bob\n',
  'id,name\n1,ana\n2,bob\n3,cid\n',
);
runCase('header only, with trailing newline', 'id,name\n', 'id,name\n');
runCase('header only, no trailing newline', 'id,name', 'id,name\n');
runCase('empty file stays empty, no header invented', '', '');
runCase(
  'last row without trailing newline is still a row',
  'id\n1\n2\n1',
  'id\n1\n2\n',
);
runCase(
  'single trailing blank line ignored, real blank row kept',
  'id\n1\n\n',
  'id\n1\n\n',
);
runCase(
  'blank lines among data are rows: first kept, dupes dropped',
  'id\n\n1\n\n2\n\n',
  'id\n\n1\n2\n',
);
runCase(
  'data row equal to header is kept once (header not in seen)',
  'id,name\nid,name\n1,ana\nid,name\n',
  'id,name\nid,name\n1,ana\n',
);
runCase(
  'quoted commas and unicode pass through untouched',
  'id,note\n1,"a,b"\n2,café ☕\n1,"a,b"\n3,"a",b\n',
  'id,note\n1,"a,b"\n2,café ☕\n3,"a",b\n',
);
runCase(
  'CRLF line endings normalized to LF, rows still deduped',
  'id,name\r\n1,ana\r\n2,bob\r\n1,ana\r\n',
  'id,name\n1,ana\n2,bob\n',
);
runCase(
  'mixed CRLF and LF: same row under both endings dedupes',
  'id\r\n1,ana\n1,ana\r\n2,bob\n',
  'id\n1,ana\n2,bob\n',
);
runCase(
  'lone carriage return inside a row is data, preserved',
  'id,note\n1,a\rb\n1,a\rb\n2,ab\n',
  'id,note\n1,a\rb\n2,ab\n',
);
runCase('file that is one blank line: empty header only', '\n', '\n');
runCase('empty header plus one blank data row', '\n\n', '\n\n');
runCase(
  'dotted id: a.b.in writes a.b.out (only .in is stripped)',
  'id\n1\n1\n',
  'id\n1\n',
  'a.b',
);
runCase(
  'near-duplicates differing in spacing are distinct rows',
  'id,name\n1,ana\n1, ana\n1,ana \n1,ana\n',
  'id,name\n1,ana\n1, ana\n1,ana \n',
);

// Larger generated case checked against an independent reference:
// a plain has()/add() Set filter, written differently from the
// emitted size-trick program on purpose.
{
  let seed = 123456789;
  const rand = () => {
    // Math.imul keeps the 32-bit LCG exact; plain * overflows 2^53
    // and collapses the sequence into a short cycle.
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return (seed >>> 0) / 4294967296;
  };
  const rows = [];
  for (let i = 0; i < 20000; i++) {
    const n = Math.floor(rand() * 4000);
    rows.push(`${n},user${n},${n % 7}`);
  }
  const seen = new Set();
  const kept = rows.filter((row) => {
    if (seen.has(row)) return false;
    seen.add(row);
    return true;
  });
  runCase(
    'generated 20000 rows match reference implementation',
    'id,name,bucket\n' + rows.join('\n') + '\n',
    'id,name,bucket\n' + kept.join('\n') + '\n',
  );
}

rmSync(emitRoot, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
