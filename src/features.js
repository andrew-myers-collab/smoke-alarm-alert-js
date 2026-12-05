'use strict';
// Frame features, noise floor and tone frames (TON001).
const C = require('./config');
const { fft, hann } = require('./fft');

const WINDOW = hann(C.N);

// Compensated sum (Neumaier). It gives the same totals as the float sum of the original.
function sum(values) {
  let total = 0;
  let comp = 0;
  for (const x of values) {
    const t = total + x;
    comp += Math.abs(total) >= Math.abs(x) ? total - t + x : x - t + total;
    total = t;
  }
  return comp ? total + comp : total;
}

// Frame level in dBFS. A full-scale sine reads 0 dBFS.
function levelDb(x) {
  let s = 0;
  for (const v of x) s += v * v;
  return 10 * Math.log10(s / x.length + 1e-12) + 3.01;
}

// P[k] = |X[k]|^2 for k = 0..N/2-1 of the Hann-windowed frame.
function powerSpectrum(x) {
  const re = new Float64Array(C.N);
  const im = new Float64Array(C.N);
  for (let k = 0; k < C.N; k++) re[k] = x[k] * WINDOW[k];
  fft(re, im);
  const p = new Float64Array(C.N / 2);
  for (let k = 0; k < p.length; k++) p[k] = re[k] * re[k] + im[k] * im[k];
  return p;
}

// Ratio of band power to total power, and concentration of the largest 3-bin sum.
function bandStats(p, lo, hi) {
  const total = sum(p.subarray(1, C.N / 2));
  const band = sum(p.subarray(lo, hi + 1));
  if (band <= 0) return [0, 0];
  let peak = -Infinity;
  for (let k = lo; k <= hi; k++) peak = Math.max(peak, p[k - 1] + p[k] + p[k + 1]);
  return [band / total, peak / band];
}

function features(x) {
  const p = powerSpectrum(x);
  const [rH, cH] = bandStats(p, C.H_LO, C.H_HI);
  const [rL, cL] = bandStats(p, C.L_LO, C.L_HI);
  return { rH, cH, rL, cL, levelDb: levelDb(x) };
}

// True when one band holds a narrow tone.
function spectralTone(f) {
  const high = f.rH >= C.RATIO_MIN && f.cH >= C.CONC_MIN;
  const low = f.rL >= C.RATIO_MIN && f.cL >= C.CONC_MIN;
  return high || low;
}

// TON001: spectral tone, 10 dB above the floor and not below -55 dBFS.
function isTone(f, floorDb) {
  return spectralTone(f) && f.levelDb >= floorDb + C.MARGIN_DB && f.levelDb >= C.MIN_DB;
}

// Follow a falling level at once; rise by 1 % of the difference per frame.
function updateFloor(floorDb, lvl) {
  return lvl < floorDb ? lvl : floorDb + C.FLOOR_RISE * (lvl - floorDb);
}

// Keeps the noise floor and marks each frame as tone or not tone.
class ToneGate {
  constructor() {
    this.floor = null;
  }

  push(x) {
    const lvl = levelDb(x);
    if (this.floor === null) this.floor = lvl;
    // Skip the FFT when the level gate already fails.
    const tone =
      lvl >= C.MIN_DB && lvl >= this.floor + C.MARGIN_DB && isTone(features(x), this.floor);
    if (!tone) this.floor = updateFloor(this.floor, lvl);
    return tone;
  }
}

module.exports = { sum, levelDb, powerSpectrum, bandStats, features, spectralTone, isTone, updateFloor, ToneGate };
