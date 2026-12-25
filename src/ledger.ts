import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { Decimal } from 'decimal.js';
import { parse } from 'csv-parse/sync';
import { check } from './planner.js';
import { exchanges, type Exchange, type Market } from './types.js';

const D = Decimal.clone({ precision: 64 });
function decimal(raw: unknown, name: string, positive = false) {
  check(
    (typeof raw === 'string' || typeof raw === 'number') &&
      /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(String(raw)),
    'Invalid ' + name,
  );
  const n = new D(raw);
  check(n.isFinite() && Math.abs(n.e) <= 100 && (!positive || n.gt(0)), 'Invalid ' + name);
  return n;
}
function label(value: unknown, name: string) {
  check(typeof value === 'string' && value.trim().length > 0, 'Missing ' + name);
  return value;
}
type RecordRow = Record<string, unknown>;
function object(row: unknown): asserts row is RecordRow {
  check(!!row && typeof row === 'object' && !Array.isArray(row), 'Invalid ledger row');
}
function normalize(row: RecordRow) {
  const exchange = row.exchange as Exchange;
  const market = (row.market === 'linear' ? 'perp' : row.market) as Market;
  check(
    exchanges.includes(exchange) && ['spot', 'perp'].includes(market),
    'Invalid ledger exchange or market',
  );
  const symbol = label(row.symbol, 'symbol'),
    quoteCurrency = label(row.quoteCurrency, 'quoteCurrency');
  const source = label(row.source ?? 'account', 'source');
  const side = row.side;
  check(side === 'buy' || side === 'sell', 'Invalid fill side');
  const timestamp = Number(row.timestamp);
  check(
    (typeof row.timestamp === 'number' ||
      (typeof row.timestamp === 'string' && /^\d+$/.test(row.timestamp))) &&
      Number.isSafeInteger(timestamp) &&
      timestamp >= 0,
    'Expected Unix milliseconds',
  );
  const money = (currency: unknown, amount: unknown) => ({
    currency: label(currency, 'fee currency'),
    amount: decimal(amount, 'fee').toFixed(),
  });
  const additional =
    typeof row.additionalFees === 'string' && row.additionalFees
      ? JSON.parse(row.additionalFees)
      : row.additionalFees || [];
  check(Array.isArray(additional), 'Invalid additional fees');
  const fees = [
    money(row.feeCurrency ?? quoteCurrency, row.fee ?? '0'),
    ...additional.map((f) => {
      object(f);
      return money(f.currency, f.amount);
    }),
  ];
  const liquidity = row.liquidity || 'unknown';
  check(
    liquidity === 'maker' || liquidity === 'taker' || liquidity === 'unknown',
    'Invalid liquidity',
  );
  return {
    exchange,
    market,
    symbol,
    source,
    quoteCurrency,
    timestamp,
    side,
    liquidity,
    tradeId: label(row.tradeId, 'tradeId'),
    quantity: decimal(row.quantity, 'quantity', true).toFixed(),
    price: decimal(row.price, 'price', true).toFixed(),
    fees,
  };
}
type Fill = ReturnType<typeof normalize>;
type Money = Map<string, Decimal>;
const totals = (values: Money) =>
  Object.fromEntries([...values].map(([key, v]) => [key, v.toFixed()]));
function position(rows: Fill[], mark?: Decimal) {
  const { exchange, market, symbol, quoteCurrency, source } = rows[0];
  const lots: { size: Decimal; price: Decimal }[] = [];
  let head = 0,
    realized = new D(0);
  const fees: Money = new Map(),
    buckets: Record<string, Money> = { maker: new Map(), taker: new Map(), unknown: new Map() };
  for (const row of rows) {
    for (const { currency, amount } of row.fees) {
      for (const bucket of [fees, buckets[row.liquidity]])
        bucket.set(currency, (bucket.get(currency) ?? new D(0)).plus(amount));
    }
    const price = new D(row.price);
    let qty = new D(row.quantity).mul(row.side === 'buy' ? 1 : -1);
    while (
      !qty.isZero() &&
      head < lots.length &&
      lots[head].size.isPositive() !== qty.isPositive()
    ) {
      const lot = lots[head];
      const closed = D.min(qty.abs(), lot.size.abs()).mul(lot.size.isPositive() ? 1 : -1);
      realized = realized.plus(price.minus(lot.price).mul(closed));
      lot.size = lot.size.minus(closed);
      qty = qty.plus(closed);
      if (lot.size.isZero()) head++;
    }
    if (!qty.isZero()) lots.push({ size: qty, price });
  }
  let net = new D(0),
    signedBasis = new D(0);
  for (const lot of lots.slice(head)) {
    net = net.plus(lot.size);
    signedBasis = signedBasis.plus(lot.size.mul(lot.price));
  }
  const average = net.isZero() ? null : signedBasis.div(net);
  return {
    exchange,
    market,
    symbol,
    source,
    quoteCurrency,
    fills: rows.length,
    netPosition: net.toFixed(),
    averageEntryPrice: average?.toFixed() ?? null,
    realizedPnl: realized.toFixed(),
    fees: totals(fees),
    feesByLiquidity: Object.fromEntries(Object.entries(buckets).map(([k, b]) => [k, totals(b)])),
    realizedLessQuoteFees: realized.minus(fees.get(quoteCurrency) ?? 0).toFixed(),
    markPrice: mark?.toFixed() ?? null,
    markVsEntryBps: average && mark ? mark.div(average).minus(1).mul(10000).toFixed() : null,
    unrealizedPnl: net.isZero() ? '0' : mark ? net.mul(mark).minus(signedBasis).toFixed() : null,
  };
}
export function reconcileFills(input: readonly unknown[], markPrice?: string | number) {
  const mark = markPrice === undefined ? undefined : decimal(markPrice, 'mark price', true);
  const groups = new Map<string, Fill[]>(),
    identities = new Map<string, string>(),
    lastTime = new Map<string, number>();
  let duplicates = 0,
    outOfOrder = 0,
    fundingRowsExcluded = 0;
  for (const [i, row] of input.entries()) {
    object(row);
    if (row.type === 'funding') {
      fundingRowsExcluded++;
      continue;
    }
    check(
      row.type === undefined || row.type === 'fill',
      'Unknown ledger record type at row ' + (i + 1),
    );
    let r: Fill;
    try {
      r = normalize(row);
    } catch {
      throw new Error('Invalid fill at row ' + (i + 1));
    }
    const group = JSON.stringify([r.exchange, r.market, r.symbol, r.quoteCurrency, r.source]);
    if (r.timestamp < (lastTime.get(group) ?? 0)) outOfOrder++;
    lastTime.set(group, r.timestamp);
    const id = JSON.stringify([group, r.tradeId]),
      serialized = JSON.stringify(r);
    if (identities.has(id)) {
      check(identities.get(id) === serialized, 'Conflicting duplicate fill at row ' + (i + 1));
      duplicates++;
      continue;
    }
    identities.set(id, serialized);
    const list = groups.get(group) ?? [];
    list.push(r);
    groups.set(group, list);
  }
  check(!mark || groups.size === 1, 'Mark requires one instrument and source per ledger');
  return {
    method: 'FIFO',
    rows: input.length,
    duplicates,
    outOfOrder,
    fundingRowsExcluded,
    positions: [...groups.values()].map((g) =>
      position(
        g.sort((a, b) => a.timestamp - b.timestamp),
        mark,
      ),
    ),
  };
}
export async function readFills(path: string): Promise<unknown[]> {
  const ext = extname(path).toLowerCase();
  check(['.csv', '.jsonl', '.ndjson'].includes(ext), 'Use a JSONL or CSV ledger');
  const text = await readFile(path, 'utf8');
  if (ext === '.csv')
    return parse(text, {
      columns: (header: string[]) => {
        check(header.length === new Set(header).size, 'Duplicate ledger column');
        return header;
      },
      bom: true,
      skip_empty_lines: true,
    });
  return text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .flatMap((line, i) => {
      if (!line.trim()) return [];
      try {
        return [JSON.parse(line)];
      } catch {
        throw new Error('Invalid JSONL at line ' + (i + 1));
      }
    });
}
