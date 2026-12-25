import test from 'node:test';
import assert from 'node:assert/strict';
import { auditCandles, paperFill, reconcileFills } from '../dist/index.js';
const hour = 3600000;
const bar = { time: 0, open: 11, high: 12, low: 10, close: 11, volume: 2 };
test('checks both window edges, duplicates and OHLC bounds without bridging missing bars', () => {
  const x = auditCandles(
    [
      { ...bar, time: hour },
      { ...bar, time: hour },
      { ...bar, time: 3 * hour, high: 9 },
    ],
    60,
    0,
    5 * hour,
  );
  assert.deepEqual(x.missingBars, [0, 2 * hour, 4 * hour]);
  assert.equal(x.duplicates, 1);
  assert.deepEqual(x.invalidBars, [3 * hour]);
  assert.equal(x.candleVwap, 11);
  assert.equal(x.logReturnVolatility, null);
});
const rules = { step: 0.1, tick: 0.01, minQty: 0.1, minNotional: 1, contractSize: 1, quote: 'USD' };
test('paper walk rounds total base quantity then reprices against the book', () => {
  const book = {
    bids: [[9, 8]],
    asks: [
      [10, 1],
      [12, 1],
    ],
  };
  const x = paperFill(book, rules, 'buy', 20, 10);
  assert.equal(x.baseQuantity, 1.8);
  assert.equal(x.filledNotional, 19.6);
  assert.equal(x.feeCost, 0.0196);
  assert.equal(x.fillVwap, 19.6 / 1.8);
  assert.ok(x.slippageBps > 0);
  assert.equal(x.insufficientDepth, false);
  assert.equal(paperFill(book, rules, 'sell', 100, 0).insufficientDepth, true);
});
const row = {
  exchange: 'binance',
  market: 'spot',
  symbol: 'ETHUSDT',
  quoteCurrency: 'USDT',
  side: 'buy',
  price: '10',
  quantity: '2',
  fee: '0.1',
  feeCurrency: 'USDT',
  timestamp: 0,
  tradeId: 'a',
};
test('FIFO handles scale-in, partial closes, reversal, rebates and duplicate fills', () => {
  const rows = [
    row,
    { ...row, price: '15', timestamp: 1, tradeId: 'b' },
    { ...row, side: 'sell', price: '20', quantity: '3', timestamp: 2, tradeId: 'c', fee: '-0.01' },
  ];
  const x = reconcileFills([rows[2], ...rows], '17');
  const g = x.positions[0];
  assert.equal(g.realizedPnl, '25');
  assert.equal(g.netPosition, '1');
  assert.equal(g.averageEntryPrice, '15');
  assert.equal(g.unrealizedPnl, '2');
  assert.deepEqual(g.fees, { USDT: '0.19' });
  assert.equal(x.duplicates, 1);
  assert.equal(x.outOfOrder, 1);
  const close = reconcileFills([...rows, { ...rows[2], tradeId: 'd', timestamp: 3 }], '21')
    .positions[0];
  assert.equal(close.netPosition, '-2');
  assert.equal(close.unrealizedPnl, '-2');
  assert.throws(() => reconcileFills([row, { ...row, price: '11' }]), /Conflicting/);
});

test('fees retain their currency and liquidity role while inventory stays scoped', () => {
  const x = reconcileFills([
    { ...row, liquidity: 'maker', additionalFees: [{ currency: 'BNB', amount: '0.001' }] },
    { ...row, exchange: 'bybit', liquidity: 'taker', side: 'sell' },
  ]);
  assert.equal(x.positions.length, 2);
  assert.deepEqual(x.positions[0].feesByLiquidity.maker, { USDT: '0.1', BNB: '0.001' });
  assert.equal(x.positions[1].netPosition, '-2');
  assert.equal(x.positions[0].unrealizedPnl, null);
  assert.throws(() => reconcileFills([row, { ...row, exchange: 'bybit' }], '12'), /one instrument/);
  assert.throws(() => reconcileFills([{ ...row, timestamp: true }]), /Invalid fill/);
});
