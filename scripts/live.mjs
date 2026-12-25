import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
if (process.env.QUANT_SKILLS_LIVE_DATA !== '1') {
  process.stderr.write('Set QUANT_SKILLS_LIVE_DATA=1 to read public exchange data.\n');
  process.exit(2);
}
const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
function run(args) {
  const { status, stdout, stderr, error } = spawnSync(process.execPath, [cli, ...args], {
    encoding: 'utf8',
    timeout: 120000,
    env: { PATH: process.env.PATH, HOME: process.env.HOME },
    maxBuffer: 8 * 1024 * 1024,
  });
  if (status !== 0 || error)
    throw new Error(args[0] + ' failed: ' + (stderr || stdout || error?.message));
  return JSON.parse(stdout);
}
for (const market of ['spot', 'perp']) {
  const { results } = run(['candle-audit', '--symbol', 'ETH', '--market', market, '--limit', '4']);
  if (results.length !== 10 || results.some((r) => !r.receivedBars || r.invalidBars.length))
    throw new Error('Invalid public candle result for ' + market);
}
const common = [
  '--exchange',
  'bybit',
  '--symbol',
  'ETH',
  '--side',
  'buy',
  '--notional-usd',
  '75',
  '--dry-run',
];
const paper = run(['paper-sim', ...common]);
const plan = run(['vwap-plan', ...common, '--slices', '3']);
if (!paper.dryRun || paper.baseQuantity <= 0 || !plan.dryRun || plan.plan.slices.length !== 3)
  throw new Error('Unexpected public preview');
console.log('Public spot and perpetual audits, paper fill and VWAP preview passed.');
