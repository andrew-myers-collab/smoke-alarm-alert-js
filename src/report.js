'use strict';
// Analysis of samples, the JSON and text reports, and the demo scoring.
const C = require('./config');
const { Detector } = require('./alert');
const { readWav } = require('./wav');

// Python round(x, 3) for the values of the report.
const round3 = (x) => Number(x.toFixed(3));

// Run the full chain on the samples. Return the result object.
function analyzeSamples(samples) {
  const det = new Detector();
  for (let i = 0; i + C.N <= samples.length; i += C.N) det.push(samples.subarray(i, i + C.N));
  det.finish();
  const first = det.alerts[0] || null;
  return {
    alert: first !== null,
    kind: first ? first.kind : null,
    alert_time_s: first ? round3(first.timeS) : null,
    groups: det.groups.map((g) => ({ kind: g.kind, start_s: round3(g.startS) })),
    segments: det.segments.map((s) => ({ on: s.on, start_s: round3(s.startS), dur_s: round3(s.durS) })),
    tone_frames: det.toneFrames,
  };
}

// Result for one file, with the file name first.
function analyzeFile(path) {
  return { file: path, ...analyzeSamples(readWav(path)) };
}

// Alert time minus the start of the first ON segment, or null.
function latencyS(r) {
  const on = r.segments.find((s) => s.on);
  return r.alert && on ? round3(r.alert_time_s - on.start_s) : null;
}

function formatText(r) {
  const head = r.alert ? `ALERT ${r.kind} at ${r.alert_time_s.toFixed(2)} s` : 'no alert';
  return [
    `${r.file}: ${head}`,
    ...r.groups.map((g) => `  group ${g.kind} start=${g.start_s.toFixed(2)} s`),
    `  segments: ${r.segments.length}, tone frames: ${r.tone_frames}`,
  ].join('\n');
}

// Keys whose values print as floats (1.0, not 1), like the original JSON.
const FLOAT_KEYS = new Set(['alert_time_s', 'start_s', 'dur_s']);

function jsonString(s) {
  return JSON.stringify(s).replace(/[^\x00-\x7f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

// JSON text with 2-space indent, in the layout of the original report.
function dumps(value, key = '', indent = '') {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'string') return jsonString(value);
  if (typeof value === 'number') return FLOAT_KEYS.has(key) && Number.isInteger(value) ? value.toFixed(1) : String(value);
  const inner = indent + '  ';
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return '[\n' + value.map((v) => inner + dumps(v, key, inner)).join(',\n') + '\n' + indent + ']';
  }
  const entries = Object.entries(value);
  if (entries.length === 0) return '{}';
  return '{\n' + entries.map(([k, v]) => `${inner}${jsonString(k)}: ${dumps(v, k, inner)}`).join(',\n') + '\n' + indent + '}';
}

// Python repr of a float or None, for the demo latency line.
const pyFloat = (x) => (x === null ? 'None' : Number.isInteger(x) ? x.toFixed(1) : String(x));

module.exports = { analyzeSamples, analyzeFile, latencyS, formatText, dumps, round3, pyFloat };
