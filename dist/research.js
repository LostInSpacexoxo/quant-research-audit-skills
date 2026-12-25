import { Decimal } from 'decimal.js';
import { bps, check, finite, mid, positive, sweep, validateRules } from './planner.js';
/** Window bounds and candle open times are Unix milliseconds. */
export function auditCandles(rows, frame, start, end) {
    const step = positive(frame) * 60000;
    check(Number.isSafeInteger(start) &&
        Number.isSafeInteger(end) &&
        end > start &&
        start % step === 0 &&
        end % step === 0 &&
        (end - start) / step <= 10000, 'Invalid audit window');
    const byTime = new Map();
    const invalidBars = new Set();
    let duplicates = 0;
    for (const row of rows) {
        if (row.time < start || row.time >= end)
            continue;
        if (byTime.has(row.time))
            duplicates++;
        byTime.set(row.time, row);
        const { open, high, low, close, volume } = row;
        if (row.time % step ||
            ![open, high, low, close].every((p) => Number.isFinite(p) && p > 0) ||
            low > Math.min(open, close) ||
            high < Math.max(open, close) ||
            !Number.isFinite(volume) ||
            volume < 0)
            invalidBars.add(row.time);
    }
    let cost = 0, volume = 0, previous;
    const missingBars = [], returns = [];
    for (let time = start; time < end; time += step) {
        const row = byTime.get(time);
        if (!row)
            missingBars.push(time);
        if (!row || invalidBars.has(time)) {
            previous = undefined;
            continue;
        }
        volume += row.volume;
        cost += row.volume * ((row.high + row.low + row.close) / 3);
        if (previous)
            returns.push(Math.log(row.close / previous.close));
        previous = row;
    }
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((v, r) => v + (r - mean) ** 2, 0) / (returns.length - 1);
    return {
        start,
        end,
        frameMinutes: frame,
        expectedBars: (end - start) / step,
        receivedBars: byTime.size,
        missingBars,
        duplicates,
        invalidBars: [...invalidBars],
        volume,
        candleVwap: volume ? cost / volume : null,
        logReturnVolatility: returns.length >= 2 ? Math.sqrt(variance) : null,
    };
}
export async function candleAudit(adapter, frame, count, now = Date.now()) {
    check(Number.isInteger(count) && count >= 1 && count <= 1000, 'Use 1–1000 candles');
    const end = Math.floor(now / (frame * 60000)) * frame * 60000, start = end - count * frame * 60000;
    const rules = await adapter.rules();
    const candles = await adapter.candles(frame, start, end, rules);
    return {
        ...adapter.instrument,
        quote: rules.quote,
        ...auditCandles(candles, frame, start, end),
        candles,
    };
}
export function paperFill(book, rules, side, notional, feeBps) {
    validateRules(rules);
    check(side === 'buy' || side === 'sell', 'Invalid side');
    positive(notional);
    check(finite(feeBps) <= 10000, 'Fee exceeds 10000 bps');
    const midpoint = mid(book);
    let remaining = new Decimal(notional), quantity = new Decimal(0);
    for (const [price, size] of side === 'buy' ? book.asks : book.bids) {
        const spend = Decimal.min(remaining, new Decimal(price).mul(size));
        quantity = quantity.plus(spend.div(price));
        remaining = remaining.minus(spend);
        if (remaining.isZero())
            break;
    }
    let baseQuantity = quantity.div(rules.step).floor().mul(rules.step).toNumber();
    let { cost } = sweep(book, side, baseQuantity, side === 'buy' ? Infinity : 0);
    if (baseQuantity < rules.minQty || cost < rules.minNotional) {
        baseQuantity = 0;
        cost = 0;
    }
    const fillVwap = baseQuantity ? cost / baseQuantity : null;
    return {
        side,
        quote: rules.quote,
        notional,
        baseQuantity,
        filledNotional: cost,
        fillVwap,
        midpoint,
        slippageBps: fillVwap ? bps(fillVwap, midpoint, side) : null,
        feeBps,
        feeCost: new Decimal(cost).mul(feeBps).div(10000).toNumber(),
        unfilledNotional: new Decimal(notional).minus(cost).toNumber(),
        insufficientDepth: remaining.gt(0),
    };
}
