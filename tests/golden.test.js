'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { run, tmpDir, readText, golden } = require('./helpers');
const { generate } = require('../src/synth');
const { EXPECTED } = require('../src/expected');

// Each case: golden input, golden JSON made by the original, and its exit code.
const CASES = [
  ['clean_t3', 1],
  ['dropout_t3', 1],
  ['beeps_no_alert', 0],
  ['co_t4', 1],
];

for (const [name, code] of CASES) {
  test(`golden JSON report: ${name}`, () => {
    const out = path.join(tmpDir(), 'report.json');
    const r = run(['analyze', `golden/${name}.wav`, '--format', 'json', '-o', out]);
    assert.equal(r.code, code);
    assert.equal(readText(out), golden(`${name}.json`));
  });
}

test('golden JSON report: three files in one run', () => {
  const out = path.join(tmpDir(), 'report.json');
  const r = run(['analyze', 'golden/clean_t3.wav', 'golden/beeps_no_alert.wav', 'golden/co_t4.wav', '--format', 'json', '-o', out]);
  assert.equal(r.code, 1);
  assert.equal(readText(out), golden('multi.json'));
});

test('golden text report', () => {
  const r = run(['analyze', 'golden/clean_t3.wav', 'golden/beeps_no_alert.wav']);
  assert.equal(r.code, 1);
  assert.equal(r.out, golden('text_report.txt'));
});

test('golden JSON values equal as numbers (parsed)', () => {
  const out = path.join(tmpDir(), 'report.json');
  run(['analyze', 'golden/dropout_t3.wav', '--format', 'json', '-o', out]);
  assert.deepEqual(JSON.parse(readText(out)), JSON.parse(golden('dropout_t3.json')));
});

test('generated set (seed 7) gives the golden report for all 12 files', () => {
  const dir = tmpDir();
  run(['generate', 'gen', '--seed', '7'], dir);
  const names = [...EXPECTED.keys()].sort().map((n) => `gen/${n}`);
  const r = run(['analyze', ...names, '--format', 'json', '-o', 'all.json'], dir);
  assert.equal(r.code, 1);
  assert.equal(readText(path.join(dir, 'all.json')), golden('all12_seed7.json'));
});

test('generated WAV files are the same bytes as the original (sha256)', () => {
  const dir = tmpDir();
  generate(dir, 7n);
  const lines = golden('wav_sha256.txt').trim().split('\n');
  assert.equal(lines.length, 12);
  for (const line of lines) {
    const [hash, name] = line.split(/\s+/);
    const got = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex');
    assert.equal(got, hash, name);
  }
});

test('golden demo output', () => {
  const r = run(['demo'], tmpDir());
  assert.equal(r.code, 0);
  assert.equal(r.out, golden('demo.txt'));
});
