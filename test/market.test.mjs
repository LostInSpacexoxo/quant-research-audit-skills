import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { exchanges } from '../dist/index.js';

const time = Date.UTC(2026, 1, 1);
const bars = [[time, 10, 12, 9, 11, 20, 220]],
  depth = { bids: [[10, 5]], asks: [[11, 10]] };
const objectBars = [{ id: time / 1000, open: 10, high: 12, low: 9, close: 11, amount: 20 }];
const filter = [
  { filterType: 'PRICE_FILTER', tickSize: '0.1' },
  { filterType: 'LOT_SIZE', stepSize: '1', minQty: '1' },
  { filterType: 'MIN_NOTIONAL', minNotional: '1' },
];
function fixtures(exchange, spot, symbol) {
  const pair = { symbol };
  switch (exchange) {
    case 'binance':
      return [
        {
          symbols: [
            {
              ...pair,
              quoteAsset: 'USDT',
              status: 'TRADING',
              contractType: 'PERPETUAL',
              filters: filter,
            },
          ],
        },
        depth,
        bars,
      ];
    case 'bybit':
      return [
        {
          list: [
            {
              ...pair,
              status: 'Trading',
              quoteCoin: 'USDT',
              ...(spot ? {} : { contractType: 'LinearPerpetual' }),
              priceFilter: { tickSize: 0.1 },
              lotSizeFilter: {
                minOrderQty: 1,
                ...(spot
                  ? { basePrecision: 1, minOrderAmt: 1 }
                  : { qtyStep: 1, minNotionalValue: 1 }),
              },
            },
          ],
        },
        { b: depth.bids, a: depth.asks },
        { list: bars },
      ].map((result) => ({ retCode: 0, result }));
    case 'kucoin':
      return [
        spot
          ? {
              ...pair,
              enableTrading: true,
              quoteCurrency: 'USDT',
              priceIncrement: 0.1,
              baseIncrement: 1,
              baseMinSize: 1,
              minFunds: 1,
            }
          : {
              ...pair,
              status: 'Open',
              quoteCurrency: 'USDT',
              tickSize: 0.1,
              lotSize: 1,
              multiplier: 0.01,
              isInverse: false,
            },
        depth,
        spot ? [[time / 1000, 10, 11, 12, 9, 20, 220]] : bars,
      ].map((data) => ({ code: '200000', data }));
    case 'gateio':
      return [
        spot
          ? {
              id: symbol,
              quote: 'USDT',
              trade_status: 'tradable',
              precision: 1,
              amount_precision: 0,
              min_base_amount: 1,
              min_quote_amount: 1,
            }
          : {
              name: symbol,
              type: 'direct',
              order_price_round: 0.1,
              enable_decimal: true,
              order_size_min: 0,
              quanto_multiplier: 0.01,
            },
        spot ? depth : { bids: [{ p: 10, s: 5 }], asks: [{ p: 11, s: 10 }] },
        spot
          ? [[time / 1000, 220, 11, 12, 9, 10, 20, true]]
          : [{ t: time / 1000, h: 12, l: 9, o: 10, c: 11, v: 20 }],
      ];
    case 'okx':
      return [
        [
          {
            instId: symbol,
            state: 'live',
            quoteCcy: 'USDT',
            settleCcy: 'USDT',
            ctType: 'linear',
            ctVal: 0.01,
            tickSz: 0.1,
            lotSz: 1,
            minSz: 1,
          },
        ],
        [depth],
        bars,
      ].map((data) => ({ code: '0', msg: '', data }));
    case 'bitget':
      return [
        [
          spot
            ? {
                ...pair,
                status: 'online',
                quoteCoin: 'USDT',
                pricePrecision: 1,
                quantityPrecision: 0,
                minTradeAmount: 1,
                minTradeUSDT: 1,
              }
            : {
                ...pair,
                symbolStatus: 'normal',
                symbolType: 'perpetual',
                quoteCoin: 'USDT',
                priceEndStep: 1,
                pricePlace: 1,
                sizeMultiplier: 1,
                minTradeNum: 1,
                minTradeUSDT: 1,
              },
        ],
        depth,
        bars,
      ].map((data) => ({ code: '00000', data }));
    case 'htx':
      return [
        {
          status: 'ok',
          data: [
            spot
              ? { ...pair, state: 'online', qc: 'usdt', ap: 0, pp: 1, minov: 1 }
              : {
                  contract_code: symbol,
                  contract_status: 1,
                  business_type: 'swap',
                  pair: 'BTC-USDT',
                  price_tick: 0.1,
                  contract_size: 0.01,
                },
          ],
        },
        { status: 'ok', tick: depth },
        { status: 'ok', data: objectBars },
      ];
    case 'kraken':
      return spot
        ? [
            {
              error: [],
              result: {
                X: {
                  wsname: 'XBT/USD',
                  status: 'online',
                  tick_size: 0.1,
                  lot_decimals: 0,
                  ordermin: 1,
                  costmin: 1,
                },
              },
            },
            { error: [], result: { X: depth } },
            {
              error: [],
              result: { last: time / 1000, X: [[time / 1000, 10, 12, 9, 11, 10, 20, 1]] },
            },
          ]
        : [
            {
              result: 'success',
              instruments: [
                {
                  ...pair,
                  tradeable: true,
                  type: 'flexible_futures',
                  quote: 'USD',
                  contractSize: 0.01,
                  tickSize: 0.1,
                  contractValueTradePrecision: 0,
                },
              ],
            },
            { result: 'success', orderBook: depth },
            { candles: [{ time, open: 10, high: 12, low: 9, close: 11, volume: 20 }] },
          ];
    case 'hyperliquid': {
      const meta = {
        tokens: [
          { name: 'BTC', index: 0, szDecimals: 2 },
          { name: 'USDC', index: 1, szDecimals: 2 },
        ],
        universe: [{ name: '@1', index: 1, tokens: [0, 1] }],
      };
      return [
        meta,
        ...(spot ? [] : [{ universe: [{ name: symbol, szDecimals: 2 }], collateralToken: 1 }]),
        { levels: [[{ px: 10, sz: 5 }], [{ px: 11, sz: 10 }]] },
        [{ t: time, o: 10, h: 12, l: 9, c: 11, v: 20 }],
      ];
    }
    case 'coinbase':
      return [
        {
          product_id: symbol,
          product_type: spot ? 'SPOT' : 'FUTURE',
          quote_currency_id: 'USD',
          base_currency_id: spot ? 'ETH' : '',
          future_product_details: spot
            ? undefined
            : {
                contract_root_unit: 'ETH',
                funding_rate: '0.000005',
                perpetual_details: {},
                contract_size: 0.01,
              },
          price_increment: 0.1,
          base_increment: 1,
          base_min_size: 1,
          quote_min_size: 1,
        },
        { pricebook: { bids: [{ price: 10, size: 5 }], asks: [{ price: 11, size: 10 }] } },
        { candles: [{ start: time / 1000, open: 10, high: 12, low: 9, close: 11, volume: 20 }] },
      ];
  }
}
for (const exchange of exchanges)
  for (const market of ['spot', 'perp']) {
    test(exchange + ' ' + market + ' reads keyless SDK market data in base units', async (t) => {
      const spot = market === 'spot',
        symbol =
          exchange === 'coinbase' && !spot
            ? 'ETP-20DEC30-CDE'
            : exchange === 'hyperliquid' && spot
              ? '@1'
              : exchange === 'kraken' && !spot
                ? 'PF_XBTUSD'
                : 'BTCUSDT';
      const replies = fixtures(exchange, spot, symbol),
        requests = [];
      const spotMeta = exchange === 'hyperliquid' ? replies[0] : null;
      const server = createServer(async (req, res) => {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
        requests.push(req.headers);
        let response;
        if (exchange === 'hyperliquid' && body.type === 'allPerpMetas')
          response = [{ universe: [{ name: symbol, szDecimals: 2 }] }];
        else if (exchange === 'hyperliquid' && body.type === 'perpDexs') response = [null];
        else if (exchange === 'hyperliquid' && body.type === 'spotMeta' && replies[0] !== spotMeta)
          response = spotMeta;
        else response = replies.shift();
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(response));
      });
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      t.after(
        () =>
          new Promise((resolve) => {
            server.close(resolve);
            server.closeAllConnections();
          }),
      );
      const factory = (await import('../dist/venues/' + exchange + '.js'))[exchange];
      const a = factory(
        { exchange, market, symbol },
        { baseUrl: 'http://127.0.0.1:' + server.address().port },
      );
      const r = await a.rules(),
        b = await a.book(r),
        cs = await a.candles(60, time, time + 3600000, r);
      const scale =
        !spot && ['coinbase', 'gateio', 'kucoin', 'okx', 'kraken', 'htx'].includes(exchange)
          ? 0.01
          : 1;
      assert.deepEqual(b, { bids: [[10, 5 * scale]], asks: [[11, 10 * scale]] });
      assert.deepEqual(cs, [
        {
          time,
          open: 10,
          high: 12,
          low: 9,
          close: 11,
          volume: 20 * (exchange === 'htx' ? 1 : scale),
        },
      ]);
      if (!spot && exchange === 'gateio') assert.equal(r.minQty, 0.01);
      assert.ok(r.step > 0 && r.tick > 0);
      assert.equal(replies.length, 0);
      for (const headers of requests)
        assert.ok(
          !Object.keys(headers).some((h) => /authorization|api-key|api-sign|access-sign/.test(h)),
        );
    });
  }

test('Kraken reconciles archived partial orders and rejects gaps in fill history', async (t) => {
  const { DerivativesClient } = await import('@siebly/kraken-api');
  const { kraken } = await import('../dist/venues/kraken.js');
  const api = DerivativesClient.prototype;
  t.mock.method(api, 'getOrderStatus', async () => ({ orders: [] }));
  t.mock.method(api, 'getOrderEvents', async (p) => {
    assert.equal(p.closed, true);
    assert.equal(p.opened, false);
    return p.continuation_token
      ? { elements: [{ event: { OrderCancelled: { order: { uid: 'owned', filled: '3' } } } }] }
      : { elements: [], continuationToken: 'next' };
  });
  const fills = [{ order_id: 'owned', size: 3, price: 10 }];
  t.mock.method(api, 'getFills', async () => ({ fills }));
  const adapter = kraken({ exchange: 'kraken', symbol: 'PF_XBTUSD', market: 'perp' }, {});
  assert.deepEqual(await adapter.inspect('owned', { contractSize: 0.1 }, time), {
    filled: 0.3,
    cost: 3,
    terminal: true,
  });
  fills.length = 0;
  await assert.rejects(adapter.inspect('owned', { contractSize: 0.1 }, time), /incomplete/);
});

test('missing contract size fails closed on a derivative instrument', async () => {
  const { rules } = await import('../dist/venues/common.js');
  assert.equal(rules('USD', 0.01, 0.1, 0.1, 1).contractSize, 1);
  assert.throws(() => rules('USD', 0.01, 1, 1, 0, undefined), /numeric market data/);
});

test('Coinbase discovers the ETH CDE product when base_currency_id is empty', async () => {
  const { cdeSymbol } = await import('../dist/venues/coinbase.js');
  const product = {
    product_type: 'FUTURE',
    product_id: 'ETP-20DEC30-CDE',
    display_name: 'ETH Perp',
    base_currency_id: '',
    future_product_details: {
      contract_root_unit: 'ETH',
      funding_rate: '0.000005',
      perpetual_details: {},
    },
  };
  const expiring = {
    product_type: 'FUTURE',
    product_id: 'ET-29JAN27-CDE',
    display_name: 'ETH 29-Jan 27',
    base_currency_id: '',
    future_product_details: {
      contract_root_unit: 'ETH',
      funding_rate: '',
      perpetual_details: {},
    },
  };
  const client = {
    getPublicProducts: async (p) => {
      assert.equal(p.product_type, 'FUTURE');
      return {
        products: [
          { ...product, is_disabled: true },
          { ...product, future_product_details: {} },
          expiring,
          product,
        ],
      };
    },
  };
  assert.equal(await cdeSymbol('ETH', client), 'ETP-20DEC30-CDE');
  await assert.rejects(cdeSymbol('BTC', client), /one active/);
});
