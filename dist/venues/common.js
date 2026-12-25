import { Decimal } from 'decimal.js';
import { check, finite, positive, validateRules } from '../planner.js';
export const bars = { 1: '1m', 5: '5m', 15: '15m', 60: '1h', 240: '4h', 1440: '1d' };
export const sec = (ms) => Math.floor(ms / 1000);
export const unit = (precision) => new Decimal(10).pow(-finite(precision)).toNumber();
export function rules(quote, tick, step, minQty, minNotional, ...contract) {
    const size = contract.length ? positive(contract[0]) : 1;
    const r = {
        quote: String(quote).toUpperCase(),
        tick: positive(tick),
        step: new Decimal(positive(step)).mul(size).toNumber(),
        minQty: new Decimal(finite(minQty)).mul(size).toNumber(),
        minNotional: finite(minNotional),
        contractSize: size,
    };
    validateRules(r);
    return r;
}
export function scaled(value, multiplier) {
    return new Decimal(finite(value)).mul(positive(multiplier)).toNumber();
}
export function contracts(quantity, r) {
    return new Decimal(quantity).div(r.contractSize).toFixed();
}
export function candle(time, open, high, low, close, volume, scale = 1) {
    return {
        time: finite(time),
        open: positive(open),
        high: positive(high),
        low: positive(low),
        close: positive(close),
        volume: scaled(volume, scale),
    };
}
export function standard(row, scale = 1) {
    return candle(row[0], row[1], row[2], row[3], row[4], row[5], scale);
}
export function book(bids, asks, size = 1) {
    const levels = (rows) => rows.map(([p, q]) => [positive(p), scaled(positive(q), size)]);
    return { bids: levels(bids), asks: levels(asks) };
}
export function orderId(id) {
    check((typeof id === 'string' && /^[A-Za-z0-9._:-]+$/.test(id)) ||
        (typeof id === 'number' && Number.isSafeInteger(id) && id > 0), 'Missing or unsafe order ID');
    return String(id);
}
export function numericId(id) {
    const n = Number(id);
    check(Number.isSafeInteger(n) && String(n) === id, 'Unsafe numeric order ID');
    return n;
}
export function fill(qty, cost, terminal) {
    return { filled: finite(qty), cost: finite(cost), terminal };
}
export function averageFill(qty, price, terminal) {
    return fill(qty, qty === 0 ? 0 : scaled(qty, positive(price)), terminal);
}
export function paginate(page, count = 200) {
    return async (frame, start, end, r) => {
        check([1, 5, 15, 60, 240, 1440].includes(frame) &&
            Number.isSafeInteger(start) &&
            Number.isSafeInteger(end) &&
            end >= start, 'Invalid candle window');
        const step = frame * 60000, rows = new Map();
        for (let from = Math.floor(start / step) * step; from < end; from += count * step) {
            const until = Math.min(end, from + count * step);
            for (const row of await page(frame, from, until - 1, r))
                if (row.time >= start && row.time + step <= end)
                    rows.set(row.time, row);
        }
        return [...rows.values()].sort((a, b) => a.time - b.time);
    };
}
