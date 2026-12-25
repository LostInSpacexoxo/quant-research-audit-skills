import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  cancelRunOrders,
  defaults,
  executeVwapRun,
  resumeRun,
  summarizeRun,
} from '../dist/index.js';
const start = Date.UTC(2026, 1, 1, 0, 1, 10);
async function setup(t, config = {}, overrides = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'vwap-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const journal = join(dir, 'run.jsonl'),
    clock = { now: start };
  t.mock.method(Date, 'now', () => clock.now);
  const c = {
    ...defaults,
    exchange: 'binance',
    market: 'spot',
    symbol: 'TESTUSDT',
    side: 'buy',
    start,
    frame: 1,
    duration: 30000,
    slices: 1,
    quantity: 8,
    maxSpreadBps: 60,
    maxSliceNotionalUsd: 25,
    ...config,
  };
  const trace = [],
    r = { step: 0.1, tick: 0.01, minQty: 0.1, minNotional: 1, contractSize: 1, quote: 'USDT' };
  const a = {
    instrument: c,
    rules: async () => r,
    book: async () => ({
      bids: [[1.99, 10]],
      asks: [
        [2, 1],
        [2.01, 10],
      ],
    }),
    candles: async () => [{ time: start - 70000, open: 2, high: 2, low: 2, close: 2, volume: 100 }],
    place: async () => {
      throw new Error('unexpected private placement');
    },
    inspect: async () => {
      throw new Error('unexpected private lookup');
    },
    cancel: async () => {
      throw new Error('unexpected private cancel');
    },
    openOrderCount: async () => {
      throw new Error('unexpected private count');
    },
    ...overrides,
  };
  return {
    journal,
    c,
    a,
    r,
    clock,
    trace,
    opts: { journal, adapter: a },
    live: { journal, adapter: a, live: true, confirmLive: true },
  };
}
test('dry run consumes visible depth within the limit and journals exact performance', async (t) => {
  const { c, opts, journal } = await setup(t);
  const x = await executeVwapRun(c, opts);
  assert.equal(x.filledQty, 1);
  assert.equal(x.achievedVwap, 2);
  assert.equal(x.remainingQty, 7);
  assert.equal(x.benchmarkBps, 0);
  assert.ok(Math.abs(x.implementationShortfallUsd - 0.005) < 1e-12);
  assert.deepEqual(x.openOrders, []);
  assert.deepEqual(await summarizeRun(journal), x);
  assert.deepEqual(await resumeRun(opts), x);
  assert.equal((await stat(journal)).mode & 0o777, 0o600);
  await assert.rejects(executeVwapRun(c, opts), /already exists/);
});
test('both explicit live flags are required on every private operation', async (t) => {
  const { c, opts } = await setup(t);
  await assert.rejects(executeVwapRun(c, { ...opts, live: true }), /both/);
  await assert.rejects(executeVwapRun(c, { ...opts, confirmLive: true }), /both/);
  await executeVwapRun(c, opts);
  await assert.rejects(resumeRun({ ...opts, live: true, confirmLive: true }), /mode/);
  await assert.rejects(cancelRunOrders({ ...opts, live: true, confirmLive: true }), /mode/);
});
test('persist intent before placement and refuse to redispatch after an unknown result', async (t) => {
  const { c, a, live, journal } = await setup(t);
  a.openOrderCount = async () => 0;
  let calls = 0;
  a.place = async () => {
    calls++;
    assert.equal((await summarizeRun(journal)).ambiguousSlices[0], 0);
    throw new Error('unknown result');
  };
  await assert.rejects(executeVwapRun(c, live), /unknown result/);
  await assert.rejects(resumeRun(live), /Unconfirmed/);
  assert.equal(calls, 1);
  assert.deepEqual((await cancelRunOrders(live)).ambiguousSlices, [0]);
});
test('resume reconciles known IDs after a failed lookup and journal cancel preserves partial fills', async (t) => {
  const { c, a, live, opts } = await setup(t);
  let placements = 0,
    lookups = 0,
    closed = false;
  const canceled = [];
  a.accountScope = 'test-account';
  a.openOrderCount = async () => 0;
  a.place = async () => {
    placements++;
    return 'owned';
  };
  a.inspect = async (id) => {
    assert.equal(id, 'owned');
    if (++lookups === 1) throw new Error('lookup unavailable');
    return { filled: 1, cost: 2, terminal: closed };
  };
  a.cancel = async (id) => {
    canceled.push(id);
    closed = true;
  };
  await assert.rejects(executeVwapRun(c, live), /unavailable/);
  await assert.rejects(cancelRunOrders(opts), /mode/);
  await assert.rejects(
    cancelRunOrders({ ...live, adapter: { ...a, accountScope: 'other-account' } }),
    /different account/,
  );
  assert.deepEqual((await resumeRun(live)).openOrders, ['owned']);
  assert.equal(placements, 1);
  const x = await cancelRunOrders(live);
  assert.deepEqual(canceled, ['owned']);
  assert.equal(x.filledQty, 1);
  assert.equal(x.stopped, true);
  await cancelRunOrders(live);
  assert.deepEqual(canceled, ['owned']);
});
test('successive POV slices cannot spend the same candle participation twice', async (t) => {
  const { c, a, live, clock } = await setup(t, {
    mode: 'pov',
    slices: 2,
    duration: 2000,
    quantity: 20,
    participationPct: 20,
    maxParticipationPct: 5,
  });
  const sent = [];
  a.openOrderCount = async () => 0;
  a.place = async (o) => {
    sent.push(o);
    clock.now += 1000;
    return 'one';
  };
  a.inspect = async () => ({ filled: 5, cost: 10, terminal: true });
  const x = await executeVwapRun(c, live);
  assert.equal(x.processedSlices, 2);
  assert.deepEqual(
    sent.map((x) => x.quantity),
    ['5'],
  );
  assert.equal(x.remainingQty, 15);
});
test('venue open orders, stale volume, spread and slippage each fail closed', async (t) => {
  for (const kind of ['capacity', 'stale', 'spread', 'slippage', 'invalid'])
    await t.test(kind, async (t) => {
      const { c, a, live } = await setup(t);
      a.openOrderCount = async () =>
        kind === 'capacity' ? c.maxOpenOrders : kind === 'invalid' ? NaN : 0;
      if (kind === 'stale') a.candles = async () => [];
      if (kind === 'spread') c.maxSpreadBps = 1;
      if (kind === 'slippage') c.limitOffsetBps = 100;
      if (kind === 'invalid') return assert.rejects(executeVwapRun(c, live), /open order count/);
      const x = await executeVwapRun(c, live);
      assert.equal(x.filledQty, 0);
      assert.equal(x.processedSlices, 1);
    });
});
test('journal lock excludes a concurrent resume during placement', async (t) => {
  const { c, a, live } = await setup(t);
  a.openOrderCount = async () => 0;
  let ack;
  const hold = new Promise((resolve) => {
    ack = resolve;
  });
  let entered;
  const dispatching = new Promise((resolve) => {
    entered = resolve;
  });
  a.place = async () => {
    entered();
    await hold;
    return 'one';
  };
  a.inspect = async () => ({ filled: 0, cost: 0, terminal: true });
  const run = executeVwapRun(c, live);
  await dispatching;
  try {
    await assert.rejects(cancelRunOrders(live), /busy/);
    await assert.rejects(resumeRun(live), /Unconfirmed/);
  } finally {
    ack();
  }
  await run;
});
test('VWAP catch-up reallocates a partial fill within the slice notional cap', async (t) => {
  const { c, a, live, clock } = await setup(t, {
    quantity: 8,
    slices: 2,
    duration: 2000,
    catchUp: true,
    maxSliceNotionalUsd: 10,
  });
  const sent = [];
  a.openOrderCount = async () => 0;
  a.place = async (o) => {
    sent.push(o.quantity);
    clock.now += 1000;
    return String(sent.length);
  };
  a.inspect = async (id) => ({
    filled: id === '1' ? 1 : 5,
    cost: id === '1' ? 2 : 10,
    terminal: true,
  });
  const x = await executeVwapRun(c, live);
  assert.deepEqual(sent, ['4', '5']);
  assert.equal(x.remainingQty, 2);
});
test('an expired child still consumes its dispatched USD budget', async (t) => {
  const { c, a, live, clock } = await setup(t, {
    quantity: 8,
    slices: 2,
    duration: 2000,
    catchUp: true,
    maxNotionalUsd: 16,
  });
  const sent = [];
  a.openOrderCount = async () => 0;
  a.place = async (o) => {
    sent.push(Number(o.quantity) * Number(o.price));
    clock.now += 1000;
    return String(sent.length);
  };
  a.inspect = async () => ({ filled: 0, cost: 0, terminal: true });
  await executeVwapRun(c, live);
  assert.deepEqual(sent, [8, 8]);
});
