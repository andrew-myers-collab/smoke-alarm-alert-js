'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/config');
const { hann, fft } = require('../src/fft');
const F = require('../src/features');
const { segment, Segmenter } = require('../src/segments');
const { isT3, isT4, PatternMatcher } = require('../src/pattern');
const { AlertMachine, Detector } = require('../src/alert');
const { makeSamples } = require('../src/synth');
const { sineFrame } = require('./helpers');

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not near ${b}`);
// A segment with a duration in seconds. The start is not used by the matchers.
const seg = (on, durS, startS = 0) => ({ on, durS, startS });
const t3 = (offLast = 1.2) => [seg(true, 0.5), seg(false, 0.5), seg(true, 0.5), seg(false, 0.5), seg(true, 0.5), seg(false, offLast)];
const t4 = (offLast = 4.0) => [seg(true, 0.1), seg(false, 0.1), seg(true, 0.1), seg(false, 0.1), seg(true, 0.1), seg(false, 0.1), seg(true, 0.1), seg(false, offLast)];

test('FFT: a 3000 Hz sine peaks at bin 48 (62.5 Hz per bin)', () => {
  const p = F.powerSpectrum(sineFrame(3000, -12));
  assert.equal(p.indexOf(Math.max(...p)), 48);
});

test('FFT: the Hann window starts at 0 and peaks at 1 in the middle', () => {
  const w = hann(256);
  near(w[0], 0);
  near(w[128], 1);
});

test('FFT: an impulse gives a flat spectrum', () => {
  const re = new Float64Array(8);
  const im = new Float64Array(8);
  re[0] = 1;
  fft(re, im);
  assert.deepEqual(Array.from(re), [1, 1, 1, 1, 1, 1, 1, 1]);
});

test('Level: a full-scale sine reads 0 dBFS; silence reads -117 dBFS', () => {
  near(F.levelDb(sineFrame(3000, 0)), 0, 0.05);
  near(F.levelDb(new Float64Array(256)), -120 + 3.01);
});

test('TON001: a 3100 Hz tone at -12 dBFS is a tone frame', () => {
  assert.equal(F.isTone(F.features(sineFrame(3100, -12)), -60), true);
});

test('TON001: a 520 Hz tone is a tone frame (low band)', () => {
  assert.equal(F.isTone(F.features(sineFrame(520, -12)), -60), true);
});

test('TON001: a tone outside both bands is not a tone frame', () => {
  assert.equal(F.isTone(F.features(sineFrame(1500, -12)), -60), false);
});

test('TON001: not a tone when the level is under floor + 10 dB', () => {
  const f = F.features(sineFrame(3100, -12));
  assert.equal(F.isTone(f, -21), false);
  assert.equal(F.isTone(f, -23), true);
});

test('TON001: not a tone below -55 dBFS', () => {
  assert.equal(F.isTone(F.features(sineFrame(3100, -58)), -90), false);
});

test('Noise floor: a falling level sets the floor at once; a rise moves 1 %', () => {
  assert.equal(F.updateFloor(-30, -40), -40);
  near(F.updateFloor(-40, -30), -39.9);
});

test('Noise floor: the first frame sets the floor and a tone frame leaves it', () => {
  const gate = new F.ToneGate();
  assert.equal(gate.push(new Float64Array(256)), false);
  assert.equal(gate.floor, F.levelDb(new Float64Array(256)));
  const before = gate.floor;
  assert.equal(gate.push(sineFrame(3100, -12)), true);
  assert.equal(gate.floor, before);
});

test('SEG001: one odd frame does not change the state', () => {
  const segs = segment([false, false, true, false, false, false]);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].on, false);
});

test('SEG001: the new segment starts at the first frame that disagreed', () => {
  const segs = segment([false, false, true, true, true, true, false, false]);
  assert.deepEqual(segs.map((s) => s.on), [false, true, false]);
  near(segs[0].durS, 2 * C.HOP_S);
  near(segs[1].startS, 2 * C.HOP_S);
  near(segs[1].durS, 4 * C.HOP_S);
});

test('SEG001: the open segment is closed at the end of the input', () => {
  const s = new Segmenter();
  assert.equal(s.current(), null);
  s.push(false);
  near(s.finish().durS, C.HOP_S);
  assert.equal(s.current(), null);
});

test('PAT001: a valid T3 group matches', () => {
  assert.equal(isT3(t3()), true);
});

test('PAT001: the last OFF under 1.2 s does not match', () => {
  assert.equal(isT3(t3(1.19)), false);
});

test('PAT001: an ON of 0.8 s does not match', () => {
  const segs = t3();
  segs[2] = seg(true, 0.8);
  assert.equal(isT3(segs), false);
});

test('PAT001: fewer than 6 segments do not match', () => {
  assert.equal(isT3(t3().slice(1)), false);
});

test('PAT001: the matcher finds the group once, when the last OFF reaches 1.2 s', () => {
  const m = new PatternMatcher();
  const all = t3().map((s, i) => ({ ...s, startS: i }));
  let groups = 0;
  for (const s of all.slice(0, 5)) m.update(s, null);
  for (const d of [1.0, 1.2, 1.3]) {
    const cur = { ...all[5], durS: d };
    groups += m.update(null, cur).filter((e) => e.type === 'group').length;
  }
  assert.equal(groups, 1);
});

test('PAT001: an OFF longer than 2.2 s gives a break event', () => {
  const m = new PatternMatcher();
  assert.deepEqual(m.update(seg(false, 2.3), null), [{ type: 'break', kind: 'T3' }]);
  assert.deepEqual(m.update(seg(false, 2.2), null), []);
});

test('PAT002: a valid T4 group matches', () => {
  assert.equal(isT4(t4()), true);
});

test('PAT002: the last OFF under 4.0 s does not match', () => {
  assert.equal(isT4(t4(3.9)), false);
});

test('PAT002: a T3 group is not a T4 group', () => {
  assert.equal(isT4(t3()), false);
  assert.equal(isT3(t4()), false);
});

test('ALR001: two T3 groups 4.0 s apart start the alert; one group does not', () => {
  const a = new AlertMachine();
  assert.equal(a.group('T3', 5, 12), null);
  assert.equal(a.group('T3', 9, 16), 'ALR001');
  assert.equal(a.active, true);
});

test('ALR001: the gap limits are 3.2 and 5.0 s, both included', () => {
  for (const [gap, code] of [[3.19, null], [3.2, 'ALR001'], [5.0, 'ALR001'], [5.01, null]]) {
    const a = new AlertMachine();
    a.group('T3', 0, 0);
    assert.equal(a.group('T3', gap, 0), code, `gap ${gap}`);
  }
});

test('ALR001: a chain break clears the earlier group', () => {
  const a = new AlertMachine();
  a.group('T3', 5, 0);
  a.chainBreak('T3');
  assert.equal(a.group('T3', 9, 0), null);
});

test('ALR002: two T4 groups 4.5 to 7.5 s apart start the alert', () => {
  for (const [gap, code] of [[4.4, null], [4.5, 'ALR002'], [7.5, 'ALR002'], [7.6, null]]) {
    const a = new AlertMachine();
    a.group('T4', 0, 0);
    assert.equal(a.group('T4', gap, 0), code, `gap ${gap}`);
  }
});

test('ALR003: the alert ends after 15 s of quiet if it lasted 60 s', () => {
  const a = new AlertMachine();
  a.group('T3', 0, 0);
  a.group('T3', 4, 4);
  assert.equal(a.tick(30), null); // quiet 26 s, but alert is only 26 s old
  a.group('T3', 60, 60);
  assert.equal(a.tick(74.9), null);
  assert.equal(a.tick(75), 'ALR003');
  assert.equal(a.active, false);
});

test('ALR004: a button press mutes the outputs for 300 s; detection continues', () => {
  const a = new AlertMachine();
  a.group('T3', 0, 0);
  a.group('T3', 4, 4);
  assert.deepEqual(a.outputs(4.05), [true, true]);
  assert.equal(a.press(10), 'ALR004');
  assert.deepEqual(a.outputs(309.99), [false, false]);
  assert.equal(a.active, true);
  assert.deepEqual(a.outputs(310.05), [true, true]);
});

test('Outputs: T3 light 1 Hz, T4 light 2 Hz, 100 ms on; shaker 0.5 s on and off', () => {
  const a = new AlertMachine();
  a.group('T3', 0, 0);
  a.group('T3', 4, 0);
  assert.deepEqual([a.outputs(0.05)[0], a.outputs(0.15)[0], a.outputs(1.05)[0]], [true, false, true]);
  assert.deepEqual([a.outputs(0.4)[1], a.outputs(0.6)[1], a.outputs(1.4)[1]], [true, false, true]);
  const b = new AlertMachine();
  b.group('T4', 0, 0);
  b.group('T4', 6, 0);
  assert.equal(b.outputs(0.55)[0], true);
  assert.equal(b.outputs(0.65)[0], false);
});

test('Outputs: nothing runs when no alert is active', () => {
  assert.deepEqual(new AlertMachine().outputs(1), [false, false]);
});

test('Detector: the clean T3 file gives ALR001 at 12.704 s', () => {
  const x = makeSamples('t3_3100_clean.wav');
  const det = new Detector();
  const codes = [];
  for (let i = 0; i + 256 <= x.length; i += 256) codes.push(...det.push(x.subarray(i, i + 256)));
  assert.deepEqual(codes, ['ALR001']);
  near(det.alerts[0].timeS, 12.704, 1e-6);
});
