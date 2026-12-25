import {
  buildVolumeProfile,
  check,
  finite,
  planVwapSchedule,
  validate,
  validateRules,
} from './planner.js';
import type { Adapter, Candle, Config, Frame, Rules } from './types.js';
export function recent(candles: Candle[], frame: Frame, now: number) {
  const ms = frame * 60000,
    time = Math.floor(now / ms) * ms - ms;
  const last = candles.find((x) => x.time === time);
  return { time, volume: last ? finite(last.volume) : 0 };
}
export async function makePlan(c: Config, adapter: Adapter) {
  validate(c);
  check(
    adapter.instrument.exchange === c.exchange &&
      adapter.instrument.market === c.market &&
      adapter.instrument.symbol === c.symbol,
    'Adapter instrument mismatch',
  );
  const r = await adapter.rules();
  validateRules(r);
  const [book, candles] = await Promise.all([
    adapter.book(r),
    adapter.candles(c.frame, c.start - c.lookback, c.start, r),
  ]);
  return planVwapSchedule(
    c,
    buildVolumeProfile(candles, c.frame),
    r,
    book,
    recent(candles, c.frame, c.start).volume,
  );
}
export async function readVolume(adapter: Adapter, frame: Frame, now: number, r: Rules) {
  const time = Math.floor(now / (frame * 60000)) * frame * 60000;
  return recent(await adapter.candles(frame, time - frame * 60000, time, r), frame, now);
}
