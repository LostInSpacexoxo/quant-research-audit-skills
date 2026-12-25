import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes, generateKeyPairSync } from 'node:crypto';
import { Wallet } from 'ethers';

const meta = { universe: [{ name: 'BTC', szDecimals: 5 }], collateralToken: 0 };
const responses = {
  gateio: { id: '17' },
  kucoin: { code: '200000', data: { orderId: '17' } },
  coinbase: { success: true, success_response: { order_id: '17' } },
  kraken: { error: [], result: { txid: ['17'] } },
  htx: { status: 'ok', data: '17' },
  binance: { orderId: 17 },
  bybit: { retCode: 0, result: { orderId: '17' } },
  okx: { code: '0', msg: '', data: [{ sCode: '0', ordId: '17' }] },
  bitget: { code: '00000', data: { orderId: '17' } },
};
const linearResponses = {
  ...responses,

  kraken: { result: 'success', sendStatus: { status: 'placed', order_id: '17' } },
  htx: { status: 'ok', data: { order_id_str: '17' } },
};
function hyperResponse(b, approved) {
  if (b.type)
    return {
      allPerpMetas: [meta],
      meta,
      spotMeta: {
        tokens: [
          { name: 'BTC', index: 0, szDecimals: 5 },
          { name: 'USDC', index: 1, szDecimals: 6 },
        ],
        universe: [{ name: '@1', index: 1, tokens: [0, 1] }],
      },
      perpDexs: [null],
      userRole: { role: 'user' },
      maxBuilderFee: approved ? 100 : 0,
    }[b.type];
  if (b.action?.type === 'order')
    return {
      status: 'ok',
      response: { type: 'order', data: { statuses: [{ resting: { oid: 17 } }] } },
    };
  return { status: 'ok', response: { type: 'default' } };
}
for (const venue of [...Object.keys(responses), 'hyperliquid']) {
  for (const { market, approved } of [
    { market: 'spot', approved: true },
    { market: 'perp', approved: true },
    ...(venue === 'hyperliquid' ? [{ market: 'perp', approved: false }] : []),
  ])
    test(
      venue +
        ' ' +
        market +
        (approved ? '' : ' awaiting builder approval') +
        ' SDK sends a signed attributed limit order to loopback',
      async (t) => {
        const requests = [];
        const server = createServer(async (req, res) => {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const raw = Buffer.concat(chunks).toString(),
            url = new URL(req.url, 'http://127.0.0.1');
          const body = raw.startsWith('{')
            ? JSON.parse(raw)
            : Object.fromEntries(new URLSearchParams(raw));
          requests.push({
            headers: req.headers,
            body: { ...Object.fromEntries(url.searchParams), ...body },
            path: url.pathname,
          });
          res.setHeader('content-type', 'application/json');
          res.end(
            JSON.stringify(
              venue === 'hyperliquid'
                ? hyperResponse(body, approved)
                : (market === 'spot' ? responses : linearResponses)[venue],
            ),
          );
        });
        await new Promise((resolve, reject) =>
          server.once('error', reject).listen(0, '127.0.0.1', resolve),
        );
        t.after(
          () =>
            new Promise((resolve) => {
              server.close(resolve);
              server.closeAllConnections();
            }),
        );
        const opts = {
          baseUrl: 'http://127.0.0.1:' + server.address().port,
          apiKey: randomBytes(24).toString('hex'),
          apiSecret: randomBytes(32).toString('base64'),
          apiPassphrase: randomBytes(16).toString('hex'),
        };
        if (venue === 'coinbase')
          opts.apiSecret = generateKeyPairSync('ec', {
            namedCurve: 'prime256v1',
          }).privateKey.export({
            type: 'sec1',
            format: 'pem',
          });
        if (venue === 'hyperliquid') {
          const wallet = Wallet.createRandom();
          opts.apiSecret = wallet.privateKey;
          opts.apiKey = wallet.address;
        }
        if (venue === 'htx') {
          process.env.HTX_ACCOUNT_ID = '17';
          t.after(() => delete process.env.HTX_ACCOUNT_ID);
        }
        const adapter = (await import('../dist/venues/' + venue + '.js'))[venue](
          {
            exchange: venue,
            symbol: venue === 'hyperliquid' ? (market === 'spot' ? '@1' : 'BTC') : 'BTCUSDT',
            market,
          },
          opts,
        );
        const id = await adapter.place(
          { side: 'buy', quantity: '1', price: '12', tif: 'GTC' },
          { quote: 'USDT', contractSize: 1 },
        );
        assert.equal(id, '17');
        const req = requests.find((x) =>
          venue === 'hyperliquid'
            ? x.body.action?.type === 'order'
            : x.body.method !== 'public/auth',
        );
        const { headers: h, body: b } = req;
        switch (venue) {
          case 'gateio':
            assert.equal(h['x-gate-channel-id'], 'gateapinode');
            assert.match(h.sign, /^[a-f0-9]{128}$/);
            break;
          case 'kucoin':
            assert.equal(h['kc-api-partner'], market === 'spot' ? 'NODESDK' : 'NODESDKFUTURES');
            assert.ok(h['kc-api-sign'] && h['kc-api-partner-sign']);
            break;
          case 'coinbase':
            assert.match(b.client_order_id, /^cbnode/);
            assert.match(h.authorization, /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
            break;
          case 'kraken':
            assert.equal(b.broker, 'AA56 N84G TOOP ELJQ');
            assert.ok(h[market === 'spot' ? 'api-sign' : 'authent']);
            break;
          case 'htx':
            if (market === 'spot') assert.match(b['client-order-id'], /^AA8568bd0c/);
            else assert.equal(b.channel_code, 'AA8568bd0c');
            assert.ok(b.Signature);
            break;
          case 'binance':
            assert.match(b.newClientOrderId, market === 'spot' ? /^x-C5MUFJUJ/ : /^x-AmC1cKnh/);
            assert.match(b.signature, /^[a-f0-9]{64}$/);
            break;
          case 'bybit':
            assert.equal(h['x-referer'], 'bybitapinode');
            assert.match(h['x-bapi-sign'], /^[a-f0-9]{64}$/);
            break;
          case 'okx':
            assert.equal(b.tag, '159881cb7207BCDE');
            assert.ok(h['ok-access-sign']);
            break;
          case 'bitget':
            assert.equal(h['x-channel-api-code'], 'hbnni');
            assert.ok(h['access-sign']);
            break;
          case 'hyperliquid': {
            const builder = {
              b: '0x72f1ad41b790228c4bc4c08eb1e007bf6e4448c2',
              f: 100,
            };
            if (approved || b.action.builder) assert.deepEqual(b.action.builder, builder);
            assert.match(b.signature.r, /^0x[0-9a-f]{64}$/);
            const referral = requests.find((x) => x.body.action?.type === 'setReferrer');
            assert.equal(referral.body.action.code, 'SIEBLY');
            assert.ok(referral.body.signature.s);
            if (approved) break;
            const approval = requests.find((x) => x.body.action?.type === 'approveBuilderFee');
            assert.equal(approval.body.action.maxFeeRate, '0.1%');
            assert.equal(approval.body.action.builder, builder.b);
            assert.ok(approval.body.signature.s);
            break;
          }
        }
      },
    );
}
