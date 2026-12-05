'use strict';
// The synthetic test set: 12 signals of 30 s each, made from a seed.
const fs = require('node:fs');
const path = require('node:path');
const { FS } = require('./config');
const { Random } = require('./rng');
const { encodeWav, roundHalfEven } = require('./wav');

const DUR_S = 30.0;
const START_S = 5.0;
const LEVEL_DB = -12.0;
const RAMP_S = 0.005;
const T3_CYCLE = [[0.5, 0.5], [0.5, 0.5], [0.5, 1.5]];
const T4_CYCLE = [[0.1, 0.1], [0.1, 0.1], [0.1, 0.1], [0.1, 5.1]];

// RMS value that reads db dBFS (full-scale sine = 0 dBFS).
const rmsFor = (db) => 10 ** ((db - 3.01) / 20);

// Add one tone pulse with 5 ms linear ramps at both ends.
function addPulse(buf, start, dur, freq, db = LEVEL_DB, square = false) {
  const rms = rmsFor(db);
  const amp = square ? rms : rms * Math.sqrt(2);
  const i0 = roundHalfEven(start * FS);
  const n = roundHalfEven(dur * FS);
  const ramp = Math.trunc(RAMP_S * FS);
  const w = (2 * Math.PI * freq) / FS;
  for (let i = 0; i < Math.min(n, buf.length - i0); i++) {
    const g = Math.min(1, (i + 1) / ramp, (n - i) / ramp);
    let s = Math.sin(w * i);
    if (square) s = s >= 0 ? 1 : -1;
    buf[i0 + i] += amp * g * s;
  }
}

function addNoise(buf, db, rng) {
  const sd = rmsFor(db);
  for (let i = 0; i < buf.length; i++) buf[i] += rng.gauss(0, sd);
}

// [start, dur] for each ON of a repeated on/off cycle. A jitter rng scales each time.
function pulses(cycle, { start = START_S, cycles = null, rng = null } = {}) {
  const out = [];
  let t = start;
  for (let c = 0; t < DUR_S && (cycles === null || c < cycles); c++) {
    for (let [on, off] of cycle) {
      if (rng) {
        on *= rng.uniform(0.85, 1.15);
        off *= rng.uniform(0.85, 1.15);
      }
      out.push([t, on]);
      t += on + off;
    }
  }
  return out;
}

// 2nd-order low-pass ("lp") or high-pass ("hp") filter, Q = 0.707.
function biquad(xs, f0, kind) {
  const w = (2 * Math.PI * f0) / FS;
  const cw = Math.cos(w);
  const alpha = Math.sin(w) / (2 * 0.707);
  const lp = kind === 'lp';
  const b0 = lp ? (1 - cw) / 2 : (1 + cw) / 2;
  const b1 = lp ? 1 - cw : -(1 + cw);
  const a0 = 1 + alpha;
  const a1 = -2 * cw;
  const a2 = 1 - alpha;
  const out = new Float64Array(xs.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  xs.forEach((x, i) => {
    const y = (b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2) / a0;
    out[i] = y;
    [x2, x1, y2, y1] = [x1, x, y1, y];
  });
  return out;
}

// Builder for a file made of tone pulses; drop removes one pulse by index.
function toneFile(freq, { db = LEVEL_DB, square = false, cycle = T3_CYCLE, cycles = null, jitter = false, drop = null } = {}) {
  return (rng, buf) => {
    pulses(cycle, { cycles, rng: jitter ? rng : null }).forEach(([t, d], i) => {
      if (i !== drop) addPulse(buf, t, d, freq, db, square);
    });
  };
}

const noisy = (rng, buf) => {
  addNoise(buf, LEVEL_DB - 10, rng);
  toneFile(3400)(rng, buf);
};

const far = (rng, buf) => {
  addNoise(buf, -60, rng);
  toneFile(3100, { db: -40 })(rng, buf);
};

const continuous = (rng, buf) => addPulse(buf, START_S, 20.0, 3100);

const beeps = (rng, buf) => {
  for (let k = 0; k < 3; k++) addPulse(buf, START_S + 0.5 * k, 0.25, 3000);
};

const music = (rng, buf) => {
  addNoise(buf, -60, rng);
  let t = 0.5;
  while (t < DUR_S - 0.5) {
    const d = rng.uniform(0.1, 1.0);
    for (let k = 0; k < 2; k++) addPulse(buf, t, d, rng.uniform(200, 4000), rng.uniform(-20, -14));
    t += d + rng.uniform(0.0, 0.2);
  }
};

const speech = (rng, buf) => {
  addNoise(buf, -60, rng);
  const filters = [[300, 'hp'], [300, 'hp'], [3000, 'lp'], [3000, 'lp']];
  let t = 0.5;
  while (t < DUR_S - 2.0) {
    for (let syllables = rng.randint(2, 5); syllables > 0; syllables--) {
      const n = Math.trunc(0.2 * FS);
      let x = Float64Array.from({ length: n }, () => rng.gauss(0, 1));
      for (const [f0, kind] of filters) x = biquad(x, f0, kind);
      let energy = 0;
      for (const v of x) energy += v * v;
      const gain = rmsFor(rng.uniform(-24, -12)) / Math.sqrt(energy / n);
      const i0 = Math.trunc(t * FS);
      for (let i = 0; i < n; i++) {
        const g = Math.min(1, (i + 1) / 80, (n - i) / 80);
        buf[i0 + i] += gain * g * x[i];
      }
      t += 0.2 + rng.uniform(0.03, 0.1);
    }
    t += rng.uniform(0.3, 0.8);
  }
};

// File name -> builder. The order is the order of the demo.
const FILES = new Map([
  ['t3_3100_clean.wav', toneFile(3100)],
  ['t3_3400_noisy.wav', noisy],
  ['t3_520_square.wav', toneFile(520, { square: true })],
  ['t3_jitter.wav', toneFile(3100, { jitter: true })],
  ['t3_far.wav', far],
  ['t3_dropout.wav', toneFile(3100, { drop: 4 })],
  ['t4_co.wav', toneFile(3100, { cycle: T4_CYCLE })],
  ['continuous_tone.wav', continuous],
  ['appliance_beeps.wav', beeps],
  ['t3_single_group.wav', toneFile(3100, { cycles: 1 })],
  ['music_like.wav', music],
  ['speech_like.wav', speech],
]);

// Samples of one synthetic file.
function makeSamples(name, seed = 7) {
  const buf = new Float64Array(Math.trunc(DUR_S * FS));
  FILES.get(name)(new Random(seed), buf);
  return buf;
}

// Join like Python os.path.join for one name: keep the text of dir as given.
function joinPath(dir, name) {
  return /[\\/]$/.test(dir) ? dir + name : dir + path.sep + name;
}

// Write the synthetic WAV files to outDir. Return their paths.
function generate(outDir, seed = 7) {
  fs.mkdirSync(outDir, { recursive: true });
  return [...FILES.keys()].map((name) => {
    const file = joinPath(outDir, name);
    fs.writeFileSync(file, encodeWav(makeSamples(name, seed)));
    return file;
  });
}

module.exports = { FILES, makeSamples, generate, joinPath, biquad, pulses, rmsFor };
