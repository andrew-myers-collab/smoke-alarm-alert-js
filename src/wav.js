'use strict';
// WAV input and output: mono 16-bit PCM at 16000 Hz only.
const fs = require('node:fs');
const { FS } = require('./config');

class WavError extends Error {}

// Round half to even, like Python round().
function roundHalfEven(x) {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

// Return the samples as a Float64Array scaled to [-1, 1). Throw WavError for a bad file.
function readWav(path) {
  const buf = fs.readFileSync(path);
  if (buf.length < 12 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') {
    throw new WavError('not a readable WAV file (file does not start with \'RIFF\')');
  }
  let fmt = null;
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('latin1', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ') {
      if (size < 16 || body + 16 > buf.length) throw new WavError('not a readable WAV file (bad fmt chunk)');
      fmt = {
        tag: buf.readUInt16LE(body),
        channels: buf.readUInt16LE(body + 2),
        rate: buf.readUInt32LE(body + 4),
        bits: buf.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      if (!fmt) throw new WavError('not a readable WAV file (data chunk before fmt chunk)');
      if (fmt.tag !== 1 || fmt.channels !== 1 || fmt.bits !== 16 || fmt.rate !== FS) {
        throw new WavError('not mono 16-bit PCM at 16000 Hz');
      }
      // A truncated data chunk gives the whole frames that exist.
      const count = Math.floor((Math.min(size, buf.length - body)) / 2);
      const out = new Float64Array(count);
      for (let i = 0; i < count; i++) out[i] = buf.readInt16LE(body + 2 * i) / 32768;
      return out;
    }
    pos = body + size + (size & 1);
  }
  throw new WavError(fmt ? 'not a readable WAV file (data chunk missing)' : 'not a readable WAV file (fmt chunk missing)');
}

// Encode samples as a mono 16-bit PCM WAV Buffer.
function encodeWav(samples) {
  const n = samples.length;
  const buf = Buffer.alloc(44 + 2 * n);
  buf.write('RIFF', 0, 'latin1');
  buf.writeUInt32LE(36 + 2 * n, 4);
  buf.write('WAVEfmt ', 8, 'latin1');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(FS, 24);
  buf.writeUInt32LE(FS * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'latin1');
  buf.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(32767 / 32768, samples[i]));
    buf.writeInt16LE(roundHalfEven(v * 32768), 44 + 2 * i);
  }
  return buf;
}

function writeWav(path, samples) {
  fs.writeFileSync(path, encodeWav(samples));
}

module.exports = { WavError, roundHalfEven, readWav, encodeWav, writeWav };
