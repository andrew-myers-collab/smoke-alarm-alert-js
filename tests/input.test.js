'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { run, tmpDir, golden, readText } = require('./helpers');
const { encodeWav, readWav, WavError } = require('../src/wav');

const wavFile = (dir, name, bytes) => {
  const p = path.join(dir, name);
  fs.writeFileSync(p, bytes);
  return p;
};

test('input: a missing file gives exit 2 and a message', () => {
  const r = run(['analyze', 'no-such-file.wav']);
  assert.equal(r.code, 2);
  assert.match(r.err, /^error: no-such-file\.wav: /);
  assert.equal(r.out, '');
});

test('input: an empty file gives exit 2', () => {
  const p = wavFile(tmpDir(), 'empty.wav', Buffer.alloc(0));
  assert.equal(run(['analyze', p]).code, 2);
});

test('input: a file that is not a WAV gives exit 2', () => {
  const p = wavFile(tmpDir(), 'text.wav', 'this is not audio at all');
  assert.equal(run(['analyze', p]).code, 2);
});

test('input: a WAV at 8000 Hz gives exit 2', () => {
  const b = encodeWav(new Float64Array(512));
  b.writeUInt32LE(8000, 24);
  const r = run(['analyze', wavFile(tmpDir(), 'rate.wav', b)]);
  assert.equal(r.code, 2);
  assert.match(r.err, /not mono 16-bit PCM at 16000 Hz/);
});

test('input: a stereo WAV gives exit 2', () => {
  const b = encodeWav(new Float64Array(512));
  b.writeUInt16LE(2, 22);
  assert.equal(run(['analyze', wavFile(tmpDir(), 'stereo.wav', b)]).code, 2);
});

test('input: a bad file after a good file still gives exit 2', () => {
  const r = run(['analyze', 'golden/clean_t3.wav', 'no-such-file.wav']);
  assert.equal(r.code, 2);
});

test('input: no command, an unknown command and no WAV give exit 2', () => {
  assert.equal(run([]).code, 2);
  assert.equal(run(['scan']).code, 2);
  assert.equal(run(['analyze']).code, 2);
});

test('input: a wrong option value or option name gives exit 2', () => {
  assert.equal(run(['analyze', 'golden/clean_t3.wav', '--format', 'xml']).code, 2);
  assert.equal(run(['analyze', 'golden/clean_t3.wav', '--bogus']).code, 2);
  assert.equal(run(['analyze', 'golden/clean_t3.wav', '-o']).code, 2);
  assert.equal(run(['generate', tmpDir(), '--seed', 'abc']).code, 2);
  assert.equal(run(['demo', 'extra']).code, 2);
});

test('input: -h prints usage and gives exit 0', () => {
  const r = run(['-h']);
  assert.equal(r.code, 0);
  assert.match(r.out, /^usage: smokealert/);
});

test('input: an output path that cannot be written gives exit 2', () => {
  const r = run(['analyze', 'golden/clean_t3.wav', '-o', path.join(tmpDir(), 'missing-dir', 'r.json')]);
  assert.equal(r.code, 2);
});

test('input: a short data chunk gives the whole frames that exist', () => {
  const b = encodeWav(new Float64Array(10)).subarray(0, 44 + 7); // 3 whole frames
  const p = wavFile(tmpDir(), 'short.wav', b);
  assert.equal(readWav(p).length, 3);
});

test('input: readWav throws WavError for a missing data chunk', () => {
  const b = encodeWav(new Float64Array(4)).subarray(0, 36);
  assert.throws(() => readWav(wavFile(tmpDir(), 'nodata.wav', b)), WavError);
});

test('output: -o writes the report and prints nothing', () => {
  const out = path.join(tmpDir(), 'r.txt');
  const r = run(['analyze', 'golden/beeps_no_alert.wav', '-o', out]);
  assert.equal(r.code, 0);
  assert.equal(r.out, '');
  const text = readText(out);
  assert.equal(text, 'golden/beeps_no_alert.wav: no alert\n  segments: 7, tone frames: 48\n');
});

test('output: --format=json (with =) works like --format json', () => {
  const a = run(['analyze', 'golden/beeps_no_alert.wav', '--format=json']);
  const b = run(['analyze', 'golden/beeps_no_alert.wav', '--format', 'json']);
  assert.equal(a.out, b.out);
  assert.equal(a.out, golden('beeps_no_alert.json'));
});
