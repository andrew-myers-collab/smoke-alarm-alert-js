'use strict';
// Expected result for each synthetic file: the alert kind, or null for no alert.
const EXPECTED = new Map([
  ['t3_3100_clean.wav', 'T3'],
  ['t3_3400_noisy.wav', 'T3'],
  ['t3_520_square.wav', 'T3'],
  ['t3_jitter.wav', 'T3'],
  ['t3_far.wav', 'T3'],
  ['t3_dropout.wav', 'T3'],
  ['t4_co.wav', 'T4'],
  ['continuous_tone.wav', null],
  ['appliance_beeps.wav', null],
  ['t3_single_group.wav', null],
  ['music_like.wav', null],
  ['speech_like.wav', null],
]);

const LATENCY_GOAL_S = 10.0;

module.exports = { EXPECTED, LATENCY_GOAL_S };
