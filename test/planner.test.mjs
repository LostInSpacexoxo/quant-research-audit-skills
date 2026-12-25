import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVolumeProfile, planPovSlice } from '../dist/index.js';
test('empty profiles have uniform normalized UTC buckets', () => {
  const profile = buildVolumeProfile([], 60);
  assert.equal(profile.weights.length, 24);
  assert.ok(profile.weights.every((x) => x === 1 / 24));
  assert.equal(profile.benchmark, null);
});
test('POV rounds down and enforces the lower participation ceiling', () => {
  assert.equal(planPovSlice(100, 19, 20, 10, 0.25), 1.75);
  assert.equal(planPovSlice(100, 0, 5, 10, 1), 0);
});
import { planVwapSchedule, defaults } from '../dist/index.js';
const config = {
  ...defaults,
  exchange: 'gateio',
  market: 'spot',
  symbol: 'TEST_USD',
  start: 0,
  quantity: 8,
  side: 'buy',
  duration: 7200000,
  slices: 2,
  frame: 60,
};
const rules = {
  quote: 'USD',
  tick: 0.1,
  step: 0.25,
  minQty: 0.25,
  minNotional: 1,
  contractSize: 1,
};
const book = { bids: [[1.9, 10]], asks: [[2, 10]] };
test('weights follow UTC candle volume, smooth sparse windows and ignore duplicates', () => {
  const candle = { time: 0, open: 2, high: 2, low: 2, close: 2, volume: 10 };
  const profile = buildVolumeProfile(
    [candle, candle, { ...candle, time: 3600000, volume: 30 }],
    60,
  );
  assert.equal(profile.samples, 2);
  assert.ok(profile.weights[1] > profile.weights[0]);
  assert.ok(profile.weights.every((x) => x > 0));
  const plan = planVwapSchedule(config, profile, rules, book, 100);
  assert.ok(plan.slices[1].quantity > plan.slices[0].quantity);
  assert.equal(plan.remaining, 0);
  assert.deepEqual(plan, planVwapSchedule(config, profile, rules, book, 100));
});
test('rounding, dust merging, per-slice caps, conservative limit and residuals', () => {
  const p = buildVolumeProfile([], 60);
  const dust = planVwapSchedule({ ...config, slices: 4, quantity: 1 }, p, rules, book, 100);
  assert.deepEqual(
    dust.slices.map((s) => s.quantity),
    [0, 0.5, 0, 0.5],
  );
  const capped = planVwapSchedule({ ...config, maxSliceNotionalUsd: 2.1 }, p, rules, book, 100);
  assert.deepEqual(
    capped.slices.map((s) => s.quantity),
    [1, 1],
  );
  assert.equal(capped.remaining, 6);
  for (const side of ['buy', 'sell']) {
    const passive = planVwapSchedule({ ...config, side, limitOffsetBps: -1 }, p, rules, book, 100);
    assert.ok(passive.slices.every((s) => s.estimatedFill === 0));
  }
  assert.throws(
    () => planVwapSchedule({ ...config, quantity: 100 }, p, rules, book, 100),
    /max notional/,
  );
  assert.throws(() => planVwapSchedule(config, p, { ...rules, quote: 'ETH' }, book, 100), /USD/);
});

test('mid reference and fixed intervals expose rounded limits and a shared volume budget', () => {
  const c = {
    ...config,
    mode: 'pov',
    quantity: 5,
    frame: 1,
    start: 0,
    duration: 45000,
    interval: 20000,
    slices: 3,
    limitReference: 'mid',
  };
  const p = planVwapSchedule(c, buildVolumeProfile([], 1), rules, book, 20);
  assert.deepEqual(
    p.slices.map((s) => s.at),
    [0, 20000, 40000],
  );
  assert.deepEqual(
    p.slices.map((s) => s.quantity),
    [1, 0, 0],
  );
  assert.equal(p.slices[0].limitPrice, 1.9);
});
