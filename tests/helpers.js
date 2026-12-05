'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'cli.js');

// Run the CLI as a child process. Return { code, out, err } with LF line ends.
function run(args, cwd = ROOT) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout.replace(/\r\n/g, '\n'), err: r.stderr.replace(/\r\n/g, '\n') };
}

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'smokealert-'));

// Read a text file with LF line ends.
const readText = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

const golden = (name) => readText(path.join(ROOT, 'golden', name));

// Frames of a sine tone at a level in dBFS (a full-scale sine reads 0 dBFS).
function sineFrame(freq, db, n = 256, fs_ = 16000) {
  const amp = 10 ** (db / 20);
  return Float64Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * freq * i) / fs_));
}

module.exports = { ROOT, CLI, run, tmpDir, readText, golden, sineFrame };
