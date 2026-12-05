'use strict';
// Alert state machine (ALR001 to ALR004) and the full detector chain.
const C = require('./config');
const { ToneGate } = require('./features');
const { PatternMatcher } = require('./pattern');
const { Segmenter } = require('./segments');

const GAPS = { T3: C.T3_GAP, T4: C.T4_GAP };
const START_CODES = { T3: 'ALR001', T4: 'ALR002' };

class AlertMachine {
  constructor() {
    this.last = { T3: null, T4: null };
    this.active = false;
    this.kind = null;
    this.since = 0;
    this.lastGroup = 0;
    this.muteUntil = null;
  }

  // Record a group found at time t. Return ALR001, ALR002 or null.
  group(kind, startS, t) {
    const prev = this.last[kind];
    this.last[kind] = startS;
    if (this.active) {
      this.lastGroup = t;
      return null;
    }
    const [lo, hi] = GAPS[kind];
    if (prev !== null && startS - prev >= lo && startS - prev <= hi) {
      Object.assign(this, { active: true, kind, since: t, lastGroup: t });
      return START_CODES[kind];
    }
    return null;
  }

  chainBreak(kind) {
    this.last[kind] = null;
  }

  // ALR003: stop after 15 s with no group, if the alert lasted 60 s.
  tick(t) {
    if (this.active && t - this.lastGroup >= C.END_QUIET_S && t - this.since >= C.END_MIN_S) {
      this.active = false;
      return 'ALR003';
    }
    return null;
  }

  // ALR004: stop the outputs for 300 s. Detection continues.
  press(t) {
    this.muteUntil = t + C.MUTE_S;
    return 'ALR004';
  }

  // Return [lightOn, shakerOn] at time t.
  outputs(t) {
    if (!this.active || (this.muteUntil !== null && t < this.muteUntil)) return [false, false];
    const hz = this.kind === 'T3' ? C.LIGHT_HZ_T3 : C.LIGHT_HZ_T4;
    const x = t - this.since;
    return [x % (1 / hz) < C.LIGHT_ON_S, x % (2 * C.SHAKE_HALF_S) < C.SHAKE_HALF_S];
  }
}

// Frames -> tone frames -> segments -> groups -> alert.
class Detector {
  constructor() {
    this.gate = new ToneGate();
    this.seg = new Segmenter();
    this.pat = new PatternMatcher();
    this.alarm = new AlertMachine();
    this.frames = 0;
    this.toneFrames = 0;
    this.segments = [];
    this.groups = [];
    this.alerts = [];
  }

  timeS() {
    return this.frames * C.HOP_S;
  }

  // Process one frame of N samples. Return the list of rule codes that fired.
  push(frame) {
    const tone = this.gate.push(frame);
    this.frames++;
    const t = this.timeS();
    if (tone) this.toneFrames++;
    const closed = this.seg.push(tone);
    if (closed) this.segments.push(closed);
    const codes = [];
    for (const ev of this.pat.update(closed, this.seg.current())) {
      if (ev.type === 'break') {
        this.alarm.chainBreak(ev.kind);
        continue;
      }
      this.groups.push({ kind: ev.kind, startS: ev.startS });
      const code = this.alarm.group(ev.kind, ev.startS, t);
      if (code) {
        codes.push(code);
        this.alerts.push({ code, kind: ev.kind, timeS: t });
      }
    }
    const end = this.alarm.tick(t);
    if (end) codes.push(end);
    return codes;
  }

  finish() {
    const last = this.seg.finish();
    if (last) this.segments.push(last);
  }
}

module.exports = { AlertMachine, Detector };
