#!/usr/bin/env node
// Verifies that docs/agents/instructions.md still matches the hash recorded in docs/agents/instructions.sha256.
// The lock makes edits to the instruction mirror deliberate: change the file, then run with --update and commit both.
//   node scripts/check-instructions-lock.mjs            check (exit 1 on mismatch)
//   node scripts/check-instructions-lock.mjs --update   record the current hash
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'agents');
const file = path.join(dir, 'instructions.md');
const lock = path.join(dir, 'instructions.sha256');
// Hash with line endings normalised so a Windows checkout gives the same value.
const actual = crypto.createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex');

if (process.argv.includes('--update')) {
  fs.writeFileSync(lock, `${actual}  instructions.md\n`);
  console.log(`Recorded ${actual}`);
  process.exit(0);
}
let expected = '';
try { expected = fs.readFileSync(lock, 'utf8').trim().split(/\s+/)[0]; } catch { /* handled below */ }
if (expected !== actual) {
  console.error(`The instruction mirror changed without updating its lock.\n  expected ${expected || '(no lock file)'}\n  actual   ${actual}\nIf the edit was intended, run: node scripts/check-instructions-lock.mjs --update`);
  process.exit(1);
}
console.log('Instruction mirror matches its lock.');
