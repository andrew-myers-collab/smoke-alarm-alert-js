'use strict';
// Temporal-three (PAT001) and temporal-four (PAT002) group matchers.
const C = require('./config');

const inRange = (d, [lo, hi]) => d >= lo && d <= hi;

// Check the last 2*pulses segments: ON, OFF, ..., ON, long OFF.
function match(segs, pulses, onLim, offLim, longOff) {
  const need = 2 * pulses;
  if (segs.length < need) return false;
  const tail = segs.slice(-need);
  const last = tail.pop();
  const shapeOk = tail.every((s, k) => s.on === (k % 2 === 0) && inRange(s.durS, k % 2 === 0 ? onLim : offLim));
  return shapeOk && !last.on && last.durS >= longOff;
}

const isT3 = (segs) => match(segs, 3, C.T3_ON, C.T3_OFF, C.T3_LONG_OFF);
const isT4 = (segs) => match(segs, 4, C.T4_ON, C.T4_OFF, C.T4_LONG_OFF);

const KINDS = [
  { kind: 'T3', test: isT3, size: 6 },
  { kind: 'T4', test: isT4, size: 8 },
];

// Finds groups while the last OFF is still open (no wait for its end).
class PatternMatcher {
  constructor() {
    this.hist = [];
    this.fired = {};
  }

  // Return events: { type: 'group', kind, startS } or { type: 'break', kind: 'T3' }.
  update(closed, current) {
    const events = [];
    if (closed) {
      this.hist.push(closed);
      if (this.hist.length > 8) this.hist.shift();
      // An OFF longer than 2.2 s ends the T3 cycle chain.
      if (!closed.on && closed.durS > C.T3_CHAIN_OFF) events.push({ type: 'break', kind: 'T3' });
    }
    if (current && !current.on) {
      const segs = [...this.hist, current];
      for (const { kind, test, size } of KINDS) {
        if (this.fired[kind] !== current.startS && test(segs)) {
          this.fired[kind] = current.startS;
          events.push({ type: 'group', kind, startS: segs[segs.length - size].startS });
        }
      }
    }
    return events;
  }
}

module.exports = { isT3, isT4, PatternMatcher };
