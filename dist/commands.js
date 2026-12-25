import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { createAdapters, liveAccess } from './adapters.js';
import { resumeRun } from './execute.js';
import { resolveInstrument } from './instruments.js';
import { readFills, reconcileFills } from './ledger.js';
import { publicMark } from './marks.js';
import { candleAudit, paperFill } from './research.js';
import { budgetLimits, budgetSchedule } from './schedule.js';
import { installSkills, listSkills } from './skills.js';
import { check, finite, positive } from './planner.js';
import { exchanges } from './types.js';
import { disclosure } from './venues/hyperliquid.js';
export const help = `quant-research-audit-skills 0.1.0

  list-skills
  install-skills --target claude|cursor|codex|opencode|dir [--dir PATH] [--dry-run | --apply]
  candle-audit --symbol BASE [--market spot|perp] [--interval 1h|4h|1d] [--limit N] [--exchanges EX,...]
  paper-sim --exchange EX --symbol BASE --side buy|sell --notional-usd N [--market spot|perp] [--fee-bps N]
  reconcile-fills --input PATH [--mark-price P | --exchange EX --symbol BASE]
  vwap-plan --exchange EX --symbol BASE --side buy|sell --notional-usd N --slices K [--market spot|perp]
            [--participation-pct P] [--max-notional-usd N] [--max-open-orders N]
            [--dry-run | --live --confirm-live] [--journal PATH]
  vwap-plan --resume --journal PATH --live --confirm-live

Commands emit JSON. Market defaults to spot. Public reads require no keys.
Venues: ${exchanges.join(', ')}
${disclosure}`;
const specs = {
    'list-skills': [],
    'install-skills': ['target', 'dir', 'dry-run', 'apply'],
    'candle-audit': ['symbol', 'market', 'interval', 'limit', 'exchanges', 'dry-run'],
    'paper-sim': ['exchange', 'symbol', 'side', 'notional-usd', 'market', 'fee-bps', 'dry-run'],
    'reconcile-fills': ['input', 'mark-price', 'exchange', 'symbol', 'dry-run'],
    'vwap-plan': [
        'exchange',
        'symbol',
        'side',
        'notional-usd',
        'slices',
        'market',
        'max-notional-usd',
        'max-open-orders',
        'participation-pct',
        'live',
        'confirm-live',
        'dry-run',
        'journal',
        'resume',
    ],
};
const switches = new Set(['apply', 'dry-run', 'live', 'confirm-live', 'json', 'resume']);
function venue(value) {
    const exchange = exchanges.find((ex) => ex === value);
    check(exchange, 'Unknown exchange');
    return exchange;
}
function boundedInt(raw, max) {
    const n = positive(raw);
    check(Number.isInteger(n) && n <= max, 'Integer exceeds supported range');
    return n;
}
export async function command(argv) {
    const [name, ...args] = argv;
    check(Object.hasOwn(specs, name), 'Unknown command. See --help');
    const options = Object.fromEntries([...specs[name], 'json'].map((k) => [
        k,
        { type: switches.has(k) ? 'boolean' : 'string' },
    ]));
    // Accept both comma lists and shell-separated venue names.
    const at = args.indexOf('--exchanges');
    if (at >= 0) {
        let end = at + 1;
        while (end < args.length && !args[end].startsWith('-'))
            end++;
        if (end > at + 2)
            args.splice(at + 1, end - at - 1, args.slice(at + 1, end).join(','));
    }
    const { values: v, tokens } = parseArgs({ args, options, tokens: true });
    const flags = tokens.flatMap((t) => (t.kind === 'option' ? [t.name] : []));
    check(new Set(flags).size === flags.length, 'Repeated option');
    const string = (k) => {
        const s = v[k];
        check(typeof s === 'string' && s.trim() !== '' && !s.startsWith('--'), 'Missing --' + k);
        return s;
    };
    if (name === 'list-skills')
        return listSkills();
    if (name === 'install-skills') {
        check(!(v.apply && v['dry-run']), 'Choose preview or apply');
        return installSkills(string('target'), v.dir === undefined ? undefined : string('dir'), v.apply === true);
    }
    if (name === 'reconcile-fills') {
        check(Boolean(v.exchange) === Boolean(v.symbol) && !(v.exchange && v['mark-price']), 'Use a numeric mark or a venue/base pair');
        const rows = await readFills(string('input'));
        const report = reconcileFills(rows, v['mark-price'] === undefined ? undefined : string('mark-price'));
        if (!v.exchange)
            return report;
        check(report.positions.length === 1, 'Live valuation needs one position group');
        const [g] = report.positions;
        check(venue(v.exchange) === g.exchange, 'Mark venue differs from ledger');
        const base = string('symbol').toUpperCase(), i = await resolveInstrument(g.exchange, g.market, base);
        check([base, i.symbol.toUpperCase()].includes(g.symbol.toUpperCase()), 'Mark symbol differs from ledger');
        const r = await createAdapters(i).rules();
        check(r.quote === g.quoteCurrency, 'Mark quote currency differs from ledger');
        const mark = await publicMark(i);
        return { ...reconcileFills(rows, mark.price), valuation: { ...mark, ...i, asOf: Date.now() } };
    }
    const access = { live: v.live === true, confirmLive: v['confirm-live'] === true };
    const live = liveAccess(access);
    check(!(live && v['dry-run']), 'Choose dry-run or live');
    if (v.resume) {
        check(live && flags.every((k) => ['resume', 'journal', 'live', 'confirm-live', 'json'].includes(k)), 'Resume requires live flags and the original journal only');
        const journal = string('journal');
        return resumeRun({ ...access, journal });
    }
    const market = v.market ?? 'spot';
    check(market === 'spot' || market === 'perp', 'Invalid market');
    const base = string('symbol').toUpperCase();
    check(/^[A-Z0-9]{1,20}$/.test(base), 'Expected a base asset such as ETH');
    if (name === 'candle-audit') {
        const selected = v.exchanges === undefined ? [...exchanges] : string('exchanges').split(',').map(venue);
        check(new Set(selected).size === selected.length, 'Repeated exchange');
        const count = boundedInt(v.limit ?? 24, 1000), interval = String(v.interval ?? '1h');
        const frames = { '1h': 60, '4h': 240, '1d': 1440 };
        check(Object.hasOwn(frames, interval), 'Invalid interval');
        const now = Date.now();
        const results = await Promise.all(selected.map(async (exchange) => {
            try {
                const i = await resolveInstrument(exchange, market, base);
                return await candleAudit(createAdapters(i), frames[interval], count, now);
            }
            catch {
                return { exchange, error: 'Unable to read public rules or candles for ' + base };
            }
        }));
        return {
            results,
            complete: results.every((r) => !('error' in r) &&
                r.receivedBars > 0 &&
                !r.missingBars.length &&
                !r.invalidBars.length &&
                !r.duplicates),
        };
    }
    const exchange = venue(v.exchange), side = string('side');
    check(side === 'buy' || side === 'sell', 'Invalid side');
    const notional = positive(string('notional-usd'));
    if (name === 'paper-sim') {
        const fee = finite(v['fee-bps'] ?? 10);
        check(fee <= 10000, 'Fee exceeds 10000 bps');
        const i = await resolveInstrument(exchange, market, base), a = createAdapters(i), r = await a.rules();
        return { dryRun: true, ...i, ...paperFill(await a.book(r), r, side, notional, fee) };
    }
    const b = {
        notional,
        slices: boundedInt(string('slices'), 1000),
        maxNotionalUsd: positive(v['max-notional-usd'] ?? 100),
        maxOpenOrders: boundedInt(v['max-open-orders'] ?? 5, 50),
        participationPct: positive(v['participation-pct'] ?? 10),
    };
    budgetLimits(b);
    const journal = v.journal === undefined ? undefined : string('journal');
    check(!journal || live, 'A journal is only written for live execution');
    if (live)
        process.stderr.write('Live journal: ' + resolve(journal ?? '.quant-audit/live.jsonl') + '\n');
    return budgetSchedule(await resolveInstrument(exchange, market, base), side, b, {
        ...access,
        journal,
    });
}
