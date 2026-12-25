import { Decimal } from 'decimal.js';
import {
  exchanges,
  type Book,
  type Candle,
  type Config,
  type Frame,
  type Plan,
  type Profile,
  type Rules,
  type Side,
} from './types.js';

export function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
export function finite(value: unknown, minimum = 0): number {
  check(
    (typeof value === 'string' && value.trim() !== '') || typeof value === 'number',
    'Missing numeric market data',
  );
  const n = Number(value);
  check(Number.isFinite(n) && n >= minimum, 'Invalid numeric value');
  return n;
}
export function positive(value: unknown) {
  const n = finite(value);
  check(n > 0, 'Expected a positive value');
  return n;
}
export function round(value: number, step: number, up = false) {
  const units = new Decimal(finite(value)).div(positive(step));
  return (up ? units.ceil() : units.floor()).mul(step).toNumber();
}
export const defaults = {
  duration: 3600000,
  slices: 12,
  frame: 5,
  lookback: 86400000,
  mode: 'vwap',
  participationPct: 5,
  maxParticipationPct: 10,
  maxNotionalUsd: 100,
  maxSliceNotionalUsd: 25,
  maxOpenOrders: 5,
  limitReference: 'bbo',
  limitOffsetBps: 0,
  maxSlippageBps: 50,
  maxSpreadBps: 50,
  tif: 'IOC',
  catchUp: false,
} as const;
export function validate(c: Config) {
  check(
    exchanges.includes(c.exchange) &&
      ['spot', 'perp'].includes(c.market) &&
      /^[A-Za-z0-9@._:/-]{1,100}$/.test(c.symbol),
    'Invalid instrument',
  );
  check(
    ['buy', 'sell'].includes(c.side) &&
      ['vwap', 'pov'].includes(c.mode) &&
      ['IOC', 'GTC', 'POST_ONLY'].includes(c.tif),
    'Invalid order configuration',
  );
  check(c.maxNotionalUsd <= 10000 && c.maxOpenOrders <= 50, 'Hard execution cap exceeded');
  for (const n of [
    c.quantity,
    c.duration,
    c.slices,
    c.lookback,
    c.maxOpenOrders,
    c.maxNotionalUsd,
    c.maxSliceNotionalUsd,
    c.participationPct,
    c.maxParticipationPct,
  ])
    positive(n);
  check(
    [1, 5, 15, 60].includes(c.frame) &&
      [c.start, c.duration, c.lookback, c.maxOpenOrders, c.slices].every(Number.isSafeInteger) &&
      c.start >= 0 &&
      c.slices <= Math.min(c.duration, 10000) &&
      Number.isSafeInteger(c.start + c.duration) &&
      c.duration <= 30 * 86400000 &&
      c.lookback <= 30 * 86400000,
    'Invalid schedule bounds',
  );
  check(
    c.participationPct <= 100 &&
      c.maxParticipationPct <= 100 &&
      Number.isFinite(c.limitOffsetBps) &&
      Math.abs(c.limitOffsetBps) < 10000,
    'Invalid percentage or offset',
  );
  if (c.interval !== undefined)
    check(
      Number.isSafeInteger(c.interval) &&
        c.interval > 0 &&
        c.slices === Math.ceil(c.duration / c.interval),
      'Invalid slice interval',
    );
  check(['bbo', 'mid'].includes(c.limitReference ?? 'bbo'), 'Invalid limit reference');
  finite(c.maxSpreadBps);
  finite(c.maxSlippageBps);
}
export function validateRules(r: Rules) {
  positive(r.step);
  positive(r.tick);
  positive(r.contractSize);
  finite(r.minQty);
  finite(r.minNotional);
  check(
    ['USD', 'USDT', 'USDC'].includes(r.quote),
    'USD caps require a USD, USDT or USDC instrument',
  );
}
export function buildVolumeProfile(candles: Candle[], frame: Frame = 5): Profile {
  check([1, 5, 15, 60].includes(frame), 'Invalid candle frame');
  const ms = frame * 60000,
    buckets: number[] = Array(1440 / frame).fill(0),
    counts = buckets.slice();
  let volume = 0,
    cost = 0;
  const unique = new Map(candles.map((c) => [c.time, c]));
  for (const c of unique.values()) {
    const i = Math.floor(finite(c.time) / ms) % buckets.length;
    const price = (positive(c.high) + positive(c.low) + positive(c.close)) / 3;
    buckets[i] += finite(c.volume);
    counts[i]++;
    volume += c.volume;
    cost += c.volume * price;
  }
  const mean = unique.size ? volume / unique.size : 0;
  const smooth = buckets.map((v, i) => (counts[i] ? (v + mean * 0.1) / (counts[i] + 0.1) : mean));
  const sum = smooth.reduce((a, b) => a + b, 0);
  return {
    frame,
    weights: smooth.map((v) => (sum ? v / sum : 1 / buckets.length)),
    benchmark: volume ? cost / volume : null,
    samples: unique.size,
  };
}
export function planPovSlice(
  remaining: number,
  volume: number,
  participationPct: number,
  maxParticipationPct: number,
  step: number,
) {
  check(
    positive(participationPct) <= 100 && positive(maxParticipationPct) <= 100,
    'Invalid participation',
  );
  return round(
    Decimal.min(
      finite(remaining),
      new Decimal(finite(volume)).mul(Math.min(participationPct, maxParticipationPct)).div(100),
    ).toNumber(),
    step,
  );
}
export function mid(book: Book) {
  for (const [levels, sign] of [
    [book.asks, 1],
    [book.bids, -1],
  ] as const) {
    check(levels.length, 'Empty book');
    levels.forEach(([p, q], i) => {
      positive(p);
      positive(q);
      check(i === 0 || sign * (p - levels[i - 1][0]) >= 0, 'Unsorted book');
    });
  }
  check(book.asks[0][0] >= book.bids[0][0], 'Crossed book');
  return new Decimal(book.asks[0][0]).plus(book.bids[0][0]).div(2).toNumber();
}
export function limit(c: Config, book: Book, r: Rules) {
  const buy = c.side === 'buy';
  const bestBid = book.bids[0][0],
    bestAsk = book.asks[0][0];
  const touch = buy ? bestAsk : bestBid,
    passive = buy ? bestBid : bestAsk;
  const base =
    c.limitReference === 'mid' ? (bestBid + bestAsk) / 2 : c.tif === 'POST_ONLY' ? passive : touch;
  const raw = new Decimal(base)
    .mul(
      new Decimal(c.limitOffsetBps)
        .mul(buy ? 1 : -1)
        .div(10000)
        .plus(1),
    )
    .toNumber();
  const tick =
    r.significantDigits && raw < 10 ** (r.significantDigits - 1)
      ? Math.max(r.tick, 10 ** (Math.floor(Math.log10(raw)) - r.significantDigits + 1))
      : r.significantDigits
        ? Math.max(1, r.tick)
        : r.tick;
  let price = round(raw, tick, !buy);
  for (const tier of r.priceSteps ?? [])
    if (Math.max(raw, price) >= tier.above) price = round(raw, Math.max(tick, tier.tick), !buy);
  return positive(price);
}
export function sweep(book: Book, side: Side, quantity: number, price: number) {
  let filled = new Decimal(0),
    cost = new Decimal(0);
  for (const [p, q] of side === 'buy' ? book.asks : book.bids) {
    if (side === 'buy' ? p > price : p < price) break;
    const take = Decimal.min(q, new Decimal(quantity).minus(filled));
    filled = filled.plus(take);
    cost = cost.plus(take.mul(p));
    if (filled.eq(quantity)) break;
  }
  return { filled: filled.toNumber(), cost: cost.toNumber(), terminal: true };
}
export function bps(price: number, ref: number, side: Side) {
  return (side === 'buy' ? 1 : -1) * (price / ref - 1) * 10000;
}
export function planVwapSchedule(
  c: Config,
  profile: Profile,
  rules: Rules,
  book: Book,
  recentVolume: number,
): Plan {
  validate(c);
  validateRules(rules);
  const arrival = mid(book),
    price = limit(c, book, rules),
    riskPrice = Math.max(price, arrival, book.asks[0][0]);
  check(new Decimal(c.quantity).mul(riskPrice).lte(c.maxNotionalUsd), 'Run exceeds max notional');
  const ms = profile.frame * 60000;
  check(
    profile.weights.length === 86400000 / ms &&
      profile.weights.every((w) => Number.isFinite(w) && w >= 0),
    'Invalid profile',
  );
  const times = Array.from(
    { length: c.slices },
    (_, i) =>
      c.start +
      (c.interval === undefined ? Math.floor((c.duration * i) / c.slices) : i * c.interval),
  );
  const weights = times.map((at, i) => {
    const end = times[i + 1] ?? c.start + c.duration;
    let mass = 0;
    while (at < end) {
      const bucket = Math.floor(at / ms),
        next = Math.min(end, (bucket + 1) * ms);
      mass += (next - at) * profile.weights[bucket % profile.weights.length];
      at = next;
    }
    return mass;
  });
  const sum = positive(weights.reduce((a, b) => a + b, 0));
  const pct =
    c.mode === 'pov' ? Math.min(c.participationPct, c.maxParticipationPct) : c.maxParticipationPct;
  const candleBudget = new Decimal(finite(recentVolume)).mul(pct).div(100);
  let currentCandle = -1,
    volumeSpent = new Decimal(0);
  let used = new Decimal(0),
    cumulative = 0;
  const slices = times.map((at, i) => {
    const bucket = Math.floor(at / (c.frame * 60000));
    if (bucket !== currentCandle) {
      currentCandle = bucket;
      volumeSpent = new Decimal(0);
    }
    cumulative += weights[i];
    const target =
      c.mode === 'pov' || i === times.length - 1 ? c.quantity : (c.quantity * cumulative) / sum;
    const wanted = Decimal.max(0, new Decimal(target).minus(used)).toNumber();
    const available = Decimal.min(
      wanted,
      Decimal.max(0, candleBudget.minus(volumeSpent)),
      new Decimal(c.maxSliceNotionalUsd).div(riskPrice),
    ).toNumber();
    let quantity = planPovSlice(
      available,
      recentVolume,
      c.mode === 'pov' ? c.participationPct : c.maxParticipationPct,
      c.maxParticipationPct,
      rules.step,
    );
    if (quantity < rules.minQty || new Decimal(quantity).mul(price).lt(rules.minNotional))
      quantity = 0;
    used = used.plus(quantity);
    volumeSpent = volumeSpent.plus(quantity);
    const fill = sweep(book, c.side, quantity, price),
      estimatedPrice = fill.filled ? fill.cost / fill.filled : null;
    return {
      at,
      quantity,
      limitPrice: price,
      estimatedPrice,
      estimatedFill: fill.filled,
      slippageBps: estimatedPrice ? bps(estimatedPrice, arrival, c.side) : null,
      benchmarkBps:
        estimatedPrice && profile.benchmark ? bps(estimatedPrice, profile.benchmark, c.side) : null,
    };
  });
  return {
    config: c,
    arrival,
    benchmark: profile.benchmark,
    slices,
    remaining: new Decimal(c.quantity).minus(used).toNumber(),
  };
}
