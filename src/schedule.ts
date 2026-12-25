import { Decimal } from 'decimal.js';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createAdapters, liveAccess, type Access } from './adapters.js';
import {
  buildVolumeProfile,
  check,
  defaults,
  mid,
  planVwapSchedule,
  positive,
  round,
  validateRules,
} from './planner.js';
import { recent } from './market.js';
import { startPlannedRun } from './execute.js';
import type { Instrument, Side } from './types.js';
export interface Budget {
  notional: number;
  slices: number;
  maxNotionalUsd?: number;
  maxOpenOrders?: number;
  participationPct?: number;
}
export function budgetLimits(b: Budget) {
  const maxNotionalUsd = b.maxNotionalUsd ?? 100,
    maxOpenOrders = b.maxOpenOrders ?? 5,
    participation = b.participationPct ?? 10;
  check(
    positive(maxNotionalUsd) <= 10000 && positive(b.notional) <= maxNotionalUsd,
    'Notional exceeds cap',
  );
  check(
    Number.isInteger(maxOpenOrders) && maxOpenOrders >= 1 && maxOpenOrders <= 50,
    'Open order cap must be 1–50',
  );
  check(Number.isInteger(b.slices) && b.slices >= 1 && b.slices <= 1000, 'Use 1–1000 slices');
  check(positive(participation) <= 100, 'Participation must be at most 100 percent');
  return { maxNotionalUsd, maxOpenOrders, participation };
}
export async function budgetSchedule(
  i: Instrument,
  side: Side,
  b: Budget,
  opts: Access & { journal?: string } = {},
) {
  const caps = budgetLimits(b),
    live = liveAccess(opts),
    a = createAdapters(i, opts);
  const r = await a.rules();
  validateRules(r);
  const start = Date.now(),
    frame = defaults.frame,
    lookback = defaults.lookback;
  const [book, candles] = await Promise.all([
    a.book(r),
    a.candles(frame, start - lookback, start, r),
  ]);
  mid(book);
  const quantity = round(new Decimal(b.notional).div(book.asks[0][0]).toNumber(), r.step);
  check(quantity > 0, 'Requested notional is below one lot');
  const config = {
    ...defaults,
    ...i,
    start,
    side,
    quantity,
    slices: b.slices,
    maxParticipationPct: caps.participation,
    maxOpenOrders: caps.maxOpenOrders,
    maxNotionalUsd: b.notional,
    maxSliceNotionalUsd: b.notional,
  };
  const plan = planVwapSchedule(
    config,
    buildVolumeProfile(candles, frame),
    r,
    book,
    recent(candles, frame, start).volume,
  );
  if (!live) return { dryRun: true, caps, plan };
  const journal = resolve(opts.journal ?? '.quant-audit/live.jsonl');
  if (!opts.journal) await mkdir('.quant-audit', { mode: 0o700, recursive: true });
  return { dryRun: false, journal, result: await startPlannedRun(plan, { ...opts, journal }, a) };
}
