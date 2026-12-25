import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url)),
  tmp = await mkdtemp(join(tmpdir(), 'quant-pack-'));
const npm = (args, cwd) =>
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, npm_config_cache: process.env.npm_config_cache || join(tmp, 'cache') },
  });
try {
  const [pack] = JSON.parse(npm(['pack', '--json', '--pack-destination', tmp], root));
  const sources = async (sub) =>
    (await readdir(join(root, 'src', sub), { withFileTypes: true })).flatMap((e) =>
      e.isFile() && e.name.endsWith('.ts') && !e.name.endsWith('.d.ts')
        ? ['.js', '.d.ts'].map(
            (ext) => 'dist/' + (sub ? sub + '/' : '') + e.name.slice(0, -3) + ext,
          )
        : [],
    );
  const names = [
    'quant-ohlcv-funding-dataset',
    'paper-strategy-sandbox',
    'fill-reconciliation-audit',
    'vwap-execution-audit',
    'hyperliquid-quant-audit',
  ];
  const files = [
    'LICENSE',
    'README.md',
    'package.json',
    ...(await sources('')),
    ...(await sources('venues')),
    ...names.map((n) => 'skills/' + n + '/SKILL.md'),
    ...[
      'claude-code.json',
      'claude-desktop.json',
      'codex.toml',
      'cursor.json',
      'opencode.json',
    ].map((n) => 'mcp-configs/' + n),
  ];
  assert.deepEqual(
    pack.files.map((f) => f.path).sort(),
    files.sort(),
    'Unexpected or missing package paths',
  );
  const cwd = join(tmp, 'consumer');
  await mkdir(cwd);
  await writeFile(
    join(cwd, 'package.json'),
    JSON.stringify({ name: 'quant-consumer', version: '1.0.0', private: true, type: 'module' }),
  );
  npm(['install', '--no-audit', '--no-fund', '--ignore-scripts', join(tmp, pack.filename)], cwd);
  const pkg = join(cwd, 'node_modules', pack.name);
  for (const name of files) {
    const text = await readFile(join(pkg, name), 'utf8');
    assert.ok(!text.includes(resolve(root)), name + ' contains checkout path');
    assert.doesNotMatch(
      text,
      /(?:file:\/\/\/|(?:\/home|\/Users|\/workspace|\/tmp)\/|[A-Z]:\\Users\\|-----BEGIN (?:EC |RSA |OPENSSH )?PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9]{20,}|AKIA[A-Z0-9]{16}|npm_[A-Za-z0-9]{30,}))/,
      name + ' contains local path or credential',
    );
  }
  const bin = join(cwd, 'node_modules', '.bin', pack.name);
  const run = (args) =>
    execFileSync(bin, args, {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_OPTIONS:
          '--import ' + JSON.stringify(new URL('../test/offline.mjs', import.meta.url).href),
      },
    });
  assert.match(run(['--help']), /reconcile-fills/);
  const skills = JSON.parse(run(['list-skills']));
  assert.deepEqual(skills.map((s) => s.name).sort(), names.sort());
  for (const s of skills) assert.equal(s.path, join(pkg, 'skills', s.name, 'SKILL.md'));
  console.log(
    pack.filename +
      ': ' +
      files.length +
      ' allowed files, installed help and five skills verified.',
  );
} finally {
  await rm(tmp, { recursive: true, force: true });
}
