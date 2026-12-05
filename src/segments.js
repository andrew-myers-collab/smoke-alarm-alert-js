'use strict';
// Debounce tone frames into ON and OFF segments (SEG001).
const C = require('./config');

function makeSegment(on, start, frames) {
  return { on, startS: start * C.HOP_S, durS: frames * C.HOP_S };
}

// The state flips only after DEBOUNCE frames in a row disagree with it.
// The new segment starts at the first frame that disagreed.
class Segmenter {
  constructor() {
    this.on = false;
    this.start = 0;
    this.n = 0;
    this.odd = 0;
  }

  // Add one frame. Return the segment that closed, or null.
  push(tone) {
    const i = this.n++;
    if (Boolean(tone) === this.on) {
      this.odd = 0;
      return null;
    }
    if (++this.odd < C.DEBOUNCE) return null;
    const flip = i - C.DEBOUNCE + 1;
    const seg = flip > this.start ? makeSegment(this.on, this.start, flip - this.start) : null;
    this.on = !this.on;
    this.start = flip;
    this.odd = 0;
    return seg;
  }

  // The open segment, or null before the first frame.
  current() {
    return this.n <= this.start ? null : makeSegment(this.on, this.start, this.n - this.start);
  }

  // Close the open segment at the end of the input.
  finish() {
    const seg = this.current();
    this.start = this.n;
    return seg;
  }
}

// Segments for a list of tone flags.
function segment(tones) {
  const s = new Segmenter();
  const out = [];
  for (const t of tones) {
    const seg = s.push(t);
    if (seg) out.push(seg);
  }
  const last = s.finish();
  if (last) out.push(last);
  return out;
}

module.exports = { Segmenter, segment };
