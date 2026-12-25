import { open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import native from 'fs-native-extensions';
import { Decimal } from 'decimal.js';
import { bps, check, finite, positive, validate } from './planner.js';
import type { Fill, Plan, Rules } from './types.js';

export type Entry =
  | { type: 'run'; version: 1; runId: string; live: boolean; accountScope?: string; plan: Plan }
  | {
      type: 'intent';
      slice: number;
      quantity: number;
      price: number;
      riskPrice: number;
      volumeTime: number;
      rules: Rules;
    }
  | { type: 'ack'; slice: number; id: string }
  | { type: 'fill'; slice: number; fill: Fill }
  | { type: 'skip'; slice: number; reason: string }
  | { type: 'stop' };
type Intent = Extract<Entry, { type: 'intent' }>;
export interface Position {
  intent: Intent;
  id?: string;
  fill: Fill;
}
export function replay(events: Entry[]) {
  const run = events[0];
  check(
    run?.type === 'run' && run.version === 1 && typeof run.live === 'boolean',
    'Invalid journal header',
  );
  const c = run.plan.config;
  validate(c);
  positive(run.plan.arrival);
  check(run.plan.slices.length === c.slices, 'Invalid journal schedule');
  const positions = new Map<number, Position>(),
    done = new Set<number>(),
    ids = new Set<string>();
  let stopped = false;
  for (const e of events.slice(1)) {
    if (e.type === 'stop') {
      stopped = true;
      continue;
    }
    check(
      e.type !== 'run' && Number.isInteger(e.slice) && e.slice >= 0 && e.slice < c.slices,
      'Invalid journal event',
    );
    if (e.type === 'intent' || e.type === 'skip') {
      check(!stopped && !done.has(e.slice), 'Duplicate or stopped slice');
      done.add(e.slice);
      if (e.type === 'intent') {
        positive(e.quantity);
        positive(e.price);
        positive(e.riskPrice);
        positions.set(e.slice, { intent: e, fill: { filled: 0, cost: 0, terminal: false } });
      }
      continue;
    }
    const p = positions.get(e.slice);
    check(p, 'Missing dispatch intent');
    if (e.type === 'ack') {
      check(
        !p.id && typeof e.id === 'string' && /^[a-zA-Z0-9._:-]+$/.test(e.id) && !ids.has(e.id),
        'Invalid order acknowledgement',
      );
      ids.add(e.id);
      p.id = e.id;
    } else {
      check(e.type === 'fill' && p.id && !p.fill.terminal, 'Unexpected fill event');
      validateFill(e.fill, p);
      p.fill = e.fill;
    }
  }
  return { run, positions, done, stopped };
}
export function validateFill(f: Fill, p: Position) {
  check(
    typeof f.terminal === 'boolean' &&
      finite(f.filled) >= p.fill.filled &&
      f.filled <= p.intent.quantity &&
      finite(f.cost) >= p.fill.cost &&
      (f.filled === 0) === (f.cost === 0),
    'Invalid cumulative fill',
  );
}
export async function readJournal(path: string): Promise<Entry[]> {
  const contents = await readFile(path, 'utf8');
  check(contents.endsWith('\n'), 'Incomplete journal');
  try {
    return contents
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line));
  } catch {
    throw new Error('Invalid journal JSONL');
  }
}
/** On a local filesystem rename publishes all bytes at once. The stable sibling
 * lock survives replacement and the kernel releases it when the owner exits. */
export async function transaction<T>(
  path: string,
  create: boolean,
  work: (events: Entry[], append: (...entries: Entry[]) => Promise<void>) => Promise<T>,
) {
  const lock = await open(path + '.lock', 'a+', 0o600);
  try {
    check(native.tryLock(lock.fd), 'Journal is busy');
    let events: Entry[];
    try {
      events = await readJournal(path);
      check(!create, 'Journal already exists');
      replay(events);
    } catch (e) {
      if (!create || (e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      events = [];
    }
    const append = async (...entries: Entry[]) => {
      const recorded = entries.map((e) => ({ ...e, recordedAt: Date.now() }));
      const next = [...events, ...recorded];
      replay(next);
      const tmp = path + '.' + randomUUID(),
        file = await open(tmp, 'wx', 0o600);
      try {
        try {
          await file.writeFile(next.map((v) => JSON.stringify(v) + '\n').join(''));
          await file.sync();
        } finally {
          await file.close();
        }
        await rename(tmp, path);
        const dir = await open(dirname(path), 'r');
        try {
          await dir.sync();
        } finally {
          await dir.close();
        }
      } finally {
        await unlink(tmp).catch((e) => {
          if (e.code !== 'ENOENT') throw e;
        });
      }
      events.push(...recorded);
    };
    return await work(events, append);
  } finally {
    await lock.close();
  }
}
export function summary(events: Entry[]) {
  const { run, positions, done, stopped } = replay(events),
    { config: c, arrival, benchmark } = run.plan;
  let quantity = new Decimal(0),
    notional = new Decimal(0);
  const openOrders: string[] = [],
    ambiguousSlices: number[] = [];
  for (const [index, p] of positions) {
    quantity = quantity.plus(p.fill.filled);
    notional = notional.plus(p.fill.cost);
    if (!p.id) ambiguousSlices.push(index);
    else if (!p.fill.terminal) openOrders.push(p.id);
  }
  const vwap = quantity.gt(0) ? notional.div(quantity).toNumber() : null;
  return {
    runId: run.runId,
    live: run.live,
    instrument: { exchange: c.exchange, market: c.market, symbol: c.symbol },
    stopped,
    processedSlices: done.size,
    totalSlices: c.slices,
    filledQty: quantity.toNumber(),
    remainingQty: new Decimal(c.quantity).minus(quantity).toNumber(),
    notional: notional.toNumber(),
    achievedVwap: vwap,
    benchmarkVwap: benchmark,
    arrivalMid: arrival,
    benchmarkBps: vwap && benchmark ? bps(vwap, benchmark, c.side) : null,
    arrivalBps: vwap ? bps(vwap, arrival, c.side) : null,
    implementationShortfallUsd: notional
      .minus(quantity.mul(arrival))
      .mul(c.side === 'buy' ? 1 : -1)
      .toNumber(),
    openOrders,
    ambiguousSlices,
  };
}
export async function summarizeRun(journal: string) {
  return summary(await readJournal(journal));
}
