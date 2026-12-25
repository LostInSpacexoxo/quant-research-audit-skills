import { constants } from 'node:fs';
import { lstat, mkdir, open, readFile, link, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, join, parse as pathParts, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { check } from './planner.js';
const root = fileURLToPath(new URL('../skills/', import.meta.url));
const names = [
    'quant-ohlcv-funding-dataset',
    'paper-strategy-sandbox',
    'fill-reconciliation-audit',
    'vwap-execution-audit',
    'hyperliquid-quant-audit',
];
export async function listSkills() {
    return Promise.all(names.map(async (name) => {
        const path = join(root, name, 'SKILL.md');
        const text = await readFile(path, 'utf8');
        const front = /^---\r?\n([\s\S]+?)\r?\n---\r?\n/.exec(text);
        const meta = front && parse(front[1]);
        check(meta?.name === name &&
            typeof meta.description === 'string' &&
            meta.description.trim() &&
            Object.keys(meta).length === 2, 'Invalid skill frontmatter for ' + name);
        return { name, description: String(meta.description), path };
    }));
}
async function ensureDirectory(path, create) {
    const parent = dirname(path);
    if (parent !== path)
        await ensureDirectory(parent, create);
    if (create)
        await mkdir(path, { mode: 0o700 }).catch((e) => {
            if (e.code !== 'EEXIST')
                throw e;
        });
    const stat = await lstat(path).catch((e) => {
        if (e.code !== 'ENOENT')
            throw e;
    });
    check(!stat || stat.isDirectory(), 'Expected a real directory at ' + path);
}
async function existing(path, content) {
    const stat = await lstat(path).catch((e) => {
        if (e.code !== 'ENOENT')
            throw e;
    });
    if (!stat)
        return false;
    check(stat.isFile(), 'Expected a regular file at ' + path);
    const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
        check((await fd.readFile()).equals(content), 'Existing skill differs at ' + path);
    }
    finally {
        await fd.close();
    }
    return true;
}
export async function installSkills(target, dir, apply = false) {
    const home = homedir();
    const roots = {
        claude: join(home, '.claude', 'skills'),
        cursor: join(home, '.cursor', 'skills'),
        codex: join(home, '.agents', 'skills'),
        opencode: join(process.env.XDG_CONFIG_HOME || join(home, '.config'), 'opencode', 'skills'),
    };
    check(target === 'dir' || Object.hasOwn(roots, target), 'Unknown skills target');
    check(target === 'dir' ? !!dir : dir === undefined, 'Use --dir only with --target dir');
    const raw = dir ?? roots[target];
    check(!raw.includes('\0') && !raw.split(/[\\/]/).includes('..'), 'Traversal in skills directory');
    const base = resolve(raw);
    check(base !== pathParts(base).root, 'Choose a skills directory below the filesystem root');
    const skills = await listSkills();
    const plan = await Promise.all(skills.map(async (s) => {
        const folder = join(base, s.name), path = join(folder, 'SKILL.md');
        check(path.startsWith(base + sep), 'Skill path escapes target');
        await ensureDirectory(folder, false);
        const content = await readFile(s.path);
        return { folder, path, content, present: await existing(path, content) };
    }));
    for (const item of plan) {
        if (!apply || item.present)
            continue;
        await ensureDirectory(item.folder, true);
        const tmp = join(item.folder, '.skill-' + randomUUID());
        const fd = await open(tmp, 'wx', 0o600);
        try {
            try {
                await fd.writeFile(item.content);
            }
            finally {
                await fd.close();
            }
            try {
                await link(tmp, item.path);
            }
            catch (e) {
                if (e.code !== 'EEXIST')
                    throw e;
                await existing(item.path, item.content);
            }
        }
        finally {
            await unlink(tmp);
        }
    }
    return { dryRun: !apply, paths: plan.map((p) => p.path) };
}
