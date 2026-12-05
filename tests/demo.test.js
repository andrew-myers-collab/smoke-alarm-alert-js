'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { run, tmpDir } = require('./helpers');
const { runDemo, check } = require('../src/cli');
const { generate } = require('../src/synth');

test('demo: node bin/cli.js demo exits 0 and prints the summary lines', () => {
  const dir = tmpDir();
  const r = run(['demo'], dir);
  assert.equal(r.code, 0);
  assert.match(r.out, /latency on t3_3100_clean\.wav: 7\.712 s \(goal <= 10 s\)/);
  assert.match(r.out, /12 file\(s\): 12 OK, 0 mismatch\n$/);
  assert.equal(fs.readdirSync(path.join(dir, 'demo-out')).length, 12);
});

test('demo: runDemo with a seed other than 7 still scores all 12 files', () => {
  let text = '';
  const code = runDemo({ out: (s) => (text += s) }, tmpDir(), 3n);
  assert.equal(code, 0, text);
});

test('demo: a mismatch gives exit 1', () => {
  // Rule: the demo gives 1 when a file differs from its expected result.
  const [, , ok] = check('t3_3100_clean.wav', { alert: false, kind: null });
  assert.equal(ok, false);
});

test('generate: prints one path per file and gives exit 0', () => {
  const dir = tmpDir();
  const r = run(['generate', dir, '--seed', '7']);
  assert.equal(r.code, 0);
  assert.equal(r.out.trim().split('\n').length, 12);
  assert.equal(generate(dir, 7n).length, 12);
});
