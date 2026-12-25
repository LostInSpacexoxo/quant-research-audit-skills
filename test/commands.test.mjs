import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm, symlink, stat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { MainClient } from 'binance';
import { command } from '../dist/commands.js';
import { listSkills, installSkills } from '../dist/index.js';
const workspace = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'quant-audit-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
};
test('catalog metadata, fee disclosure and the executable live warning', async () => {
  const skills = await listSkills();
  assert.equal(new Set(skills.map((s) => s.name)).size, 5);
  for (const s of skills) {
    assert.ok(s.description.trim());
    assert.match(
      await readFile(s.path, 'utf8'),
      /quant-research-audit-skills (?:paper-sim|vwap-plan|candle-audit|reconcile-fills)/,
    );
  }
  for (const path of ['README.md', skills.find((s) => s.name === 'hyperliquid-quant-audit').path]) {
    const top = (await readFile(path, 'utf8')).split('\n').slice(0, 12).join('\n');
    assert.match(top, /SIEBLY/);
    assert.match(top, /0\.1%/);
  }
  const proc = spawnSync(
    process.execPath,
    ['--import', './test/offline.mjs', 'dist/cli.js', 'vwap-plan', '--live'],
    { encoding: 'utf8' },
  );
  assert.equal(proc.status, 1);
  assert.match(proc.stderr, /SIEBLY.*0\.1%/);
  assert.match(proc.stderr, /both/);
});
test('install preview, apply, idempotency, conflicts and path confinement', async (t) => {
  const root = await workspace(t),
    dest = join(root, 'skills'),
    outside = join(root, 'elsewhere');
  await mkdir(outside);
  const preview = await command(['install-skills', '--target', 'dir', '--dir', dest]);
  assert.equal(preview.dryRun, true);
  await assert.rejects(stat(dest), { code: 'ENOENT' });
  const args = ['install-skills', '--target', 'dir', '--dir', dest, '--apply'];
  const installed = await command(args);
  assert.equal(installed.paths.length, 5);
  assert.deepEqual(await command(args), installed);
  const [first, second] = installed.paths;
  await writeFile(first, 'local edits');
  await assert.rejects(command(args), /differs/);
  assert.equal(await readFile(first, 'utf8'), 'local edits');
  await rm(first);
  await symlink(join(outside, 'target'), first);
  await assert.rejects(command(args), /regular file/);
  await rm(first);
  await rm(join(dest, 'paper-strategy-sandbox'), { recursive: true });
  await symlink(outside, join(dest, 'paper-strategy-sandbox'), 'dir');
  await assert.rejects(command(args), /real directory/);
  await assert.rejects(stat(join(outside, 'SKILL.md')), { code: 'ENOENT' });
  assert.ok(second.endsWith('SKILL.md'));
  await assert.rejects(installSkills('dir', root + '/../escape', true), /Traversal/);
  await assert.rejects(
    installSkills('dir', join(dest, 'paper-strategy-sandbox', 'child'), true),
    /real directory/,
  );
});
const instrument = [
  '--exchange',
  'binance',
  '--symbol',
  'ETH',
  '--side',
  'buy',
  '--notional-usd',
  '50',
];
const plan = ['vwap-plan', ...instrument, '--slices', '2'];
test('invalid input fails before SDK reads or submissions', async (t) => {
  for (const [args, expected] of [
    [[...plan, '--live'], /both/],
    [[...plan, '--confirm-live'], /both/],
    [[...plan, '--max-open-orders', '51'], /range/],
    [[...plan, '--max-notional-usd', '10001'], /cap/],
    [[...plan, '--max-notional-usd', '49'], /cap/],
    [[...plan, '--live', '--confirm-live', '--dry-run'], /Choose/],
    [['paper-sim', ...instrument, '--fee-bps', '-1'], /numeric|ambiguous/],
    [['candle-audit', '--symbol', 'ETH', '--exchanges', 'unknown'], /exchange/],
    [['candle-audit', '--symbol', 'ETH', '--limit', '0'], /positive/],
    [['reconcile-fills', '--input', 'example.csv', '--symbol', 'ETH'], /pair/],
    [['vwap-plan', '--api-secret', 'example'], /Unknown option/],
    [['install-skills', '--target', 'codex', '--dir', 'example'], /--dir/],
  ])
    await assert.rejects(command(args), expected);
  const original = process.env.BINANCE_API_KEY;
  delete process.env.BINANCE_API_KEY;
  t.after(() => {
    if (original !== undefined) process.env.BINANCE_API_KEY = original;
  });
  await assert.rejects(
    command([...plan, '--live', '--confirm-live']),
    /Missing environment variable BINANCE_API_KEY/,
  );
});
test('preview commands use base symbols, closed windows and live rules without private access', async (t) => {
  const now = Date.UTC(2026, 1, 1, 12, 3);
  t.mock.method(Date, 'now', () => now);
  const api = MainClient.prototype;
  t.mock.method(api, 'getExchangeInfo', async ({ symbol }) => {
    assert.equal(symbol, 'ETHUSDT');
    return {
      symbols: [
        {
          symbol,
          quoteAsset: 'USDT',
          status: 'TRADING',
          filters: [
            { filterType: 'PRICE_FILTER', tickSize: '0.01' },
            { filterType: 'LOT_SIZE', stepSize: '0.1', minQty: '0.1' },
            { filterType: 'MIN_NOTIONAL', minNotional: '1' },
          ],
        },
      ],
    };
  });
  t.mock.method(api, 'getOrderBook', async () => ({ bids: [[9.99, 10]], asks: [[10, 10]] }));
  const frames = { '1h': 60, '4h': 240, '1d': 1440, '5m': 5 };
  t.mock.method(api, 'getKlines', async ({ startTime, endTime, interval }) => {
    const rows = [],
      step = frames[interval] * 60000;
    for (let i = startTime; i <= endTime; i += step) rows.push([i, 10, 11, 9, 10, 50]);
    return rows;
  });
  for (const interval of ['1h', '4h', '1d']) {
    const report = await command([
      'candle-audit',
      '--exchanges',
      'binance',
      '--symbol',
      'ETH',
      '--interval',
      interval,
      '--limit',
      '4',
    ]);
    assert.equal(report.complete, true);
    assert.equal(report.results[0].candles.length, 4);
  }
  assert.equal((await command(['paper-sim', ...instrument])).baseQuantity, 5);
  const p = await command(plan);
  assert.equal(p.dryRun, true);
  assert.equal(p.plan.slices.length, 2);
  assert.ok(p.plan.slices.every((s) => s.limitPrice === 10 && s.quantity > 0));
  const root = await workspace(t),
    path = join(root, 'fills.csv');
  await writeFile(
    path,
    'exchange,market,symbol,tradeId,side,quantity,price,fee,feeCurrency,quoteCurrency,timestamp\nbinance,spot,ETHUSDT,"x,y",buy,1,8,0.1,USDT,USDT,42\n',
  );
  const ledger = await command([
    'reconcile-fills',
    '--input',
    path,
    '--exchange',
    'binance',
    '--symbol',
    'ETH',
  ]);
  assert.equal(ledger.valuation.source, 'spot-book-midpoint');
  assert.equal(ledger.positions[0].unrealizedPnl, '1.995');
  await assert.rejects(
    command(['reconcile-fills', '--input', path, '--exchange', 'binance', '--symbol', 'BTC']),
    /symbol differs/,
  );
  const json = join(root, 'fills.jsonl');
  await writeFile(json, '{}\nbad json\n');
  await assert.rejects(command(['reconcile-fills', '--input', json]), /line 2/);
});
