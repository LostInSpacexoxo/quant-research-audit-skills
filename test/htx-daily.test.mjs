import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SpotClient } from '@siebly/htx-api';
import { htx } from '../dist/venues/htx.js';

test('HTX aggregates complete UTC days and leaves gaps when an intraday bar is absent', async (t) => {
  const day = 86400000,
    start = Date.UTC(2026, 1, 1);
  const data = Array.from({ length: 12 }, (_, i) => ({
    id: (start + (i * day) / 6) / 1000,
    open: 12 + i,
    high: 14 + i,
    low: 11 + i,
    close: 13 + i,
    amount: 2,
  }));
  data.splice(8, 1);
  t.mock.method(SpotClient.prototype, 'getKlines', async ({ period }) => {
    assert.equal(period, '4hour');
    return { data: [...data].reverse() };
  });
  const a = htx({ exchange: 'htx', market: 'spot', symbol: 'ethusdt' }, {});
  assert.deepEqual(await a.candles(1440, start, start + 2 * day, {}), [
    { time: start, open: 12, high: 19, low: 11, close: 18, volume: 12 },
  ]);
});
