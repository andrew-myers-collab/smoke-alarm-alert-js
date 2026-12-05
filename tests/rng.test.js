'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Random } = require('../src/rng');

// Reference values come from the Python random module (seed 7, 0 and 2**40 + 5).
test('RNG: random() gives the Python values for seed 7', () => {
  const r = new Random(7);
  assert.equal(r.random(), 0.32383276483316237);
  assert.equal(r.random(), 0.15084917392450192);
});

test('RNG: gauss, randint and uniform follow the Python draws', () => {
  const r = new Random(7);
  r.random();
  r.random();
  assert.equal(r.gauss(0, 1), -0.2260961647831047);
  assert.equal(r.gauss(0, 1), -0.3150684223311854);
  assert.equal(r.randint(2, 5), 2);
  assert.equal(r.uniform(0.85, 1.15), 0.9597066750737756);
});

test('RNG: seeds 0 and 2**40 + 5 (more than one 32-bit word)', () => {
  assert.equal(new Random(0).random(), 0.8444218515250481);
  assert.equal(new Random(2n ** 40n + 5n).random(), 0.5043802970418443);
});

test('RNG: a negative seed gives the same stream as its absolute value', () => {
  assert.equal(new Random(-7).random(), new Random(7).random());
});
