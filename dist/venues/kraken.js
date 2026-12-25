import { SpotClient, DerivativesClient } from '@siebly/kraken-api';
import { Decimal } from 'decimal.js';
import { check, finite } from '../planner.js';
import { bars, book, candle, contracts, fill, orderId, paginate, rules, sec, unit, } from './common.js';
async function closedOrderVolume(client, symbol, id, since) {
    // Specific-order status has a short retention window for terminal orders.
    const seen = new Set();
    let token;
    do {
        const page = await client.getOrderEvents({
            tradeable: symbol,
            since,
            opened: false,
            closed: true,
            sort: 'desc',
            count: 100,
            continuation_token: token,
        });
        for (const entry of page.elements) {
            for (const value of Object.values(entry.event)) {
                if (typeof value !== 'object' || value === null || !('order' in value))
                    continue;
                const order = value.order;
                if (typeof order === 'object' &&
                    order !== null &&
                    'uid' in order &&
                    order.uid === id &&
                    'filled' in order)
                    return finite(order.filled);
            }
        }
        token = page.continuationToken;
        if (token) {
            check(!seen.has(token), 'Repeated Kraken history cursor');
            seen.add(token);
        }
    } while (token);
    throw new Error('Kraken order status unavailable');
}
export function kraken(instrument, o) {
    const s = new SpotClient(o), f = new DerivativesClient(o), symbol = instrument.symbol, pair = symbol, spot = instrument.market === 'spot';
    return {
        instrument,
        async rules() {
            if (spot) {
                const [x] = Object.values((await s.getAssetPairs({ pair })).result);
                check(x && x.status === 'online', 'Inactive Kraken pair');
                return rules(x.wsname?.split('/')[1] ?? x.quote.replace(/^Z/, ''), x.tick_size ?? unit(x.pair_decimals), unit(x.lot_decimals), x.ordermin, x.costmin ?? 0);
            }
            const x = (await f.getInstruments()).instruments.find((x) => x.symbol.toUpperCase() === symbol.toUpperCase());
            check(x && /^PF_/i.test(symbol) && x.tradeable && x.type === 'flexible_futures', 'Unsupported Kraken perpetual');
            return rules(x.quote ?? x.pair?.split(':')[1], x.tickSize, unit(x.contractValueTradePrecision), unit(x.contractValueTradePrecision), 0, x.contractSize);
        },
        async book(r) {
            const b = spot
                ? Object.values((await s.getOrderBook({ pair, count: 50 })).result)[0]
                : (await f.getOrderbook({ symbol })).orderBook;
            return book(b.bids, b.asks, r.contractSize);
        },
        candles: paginate(async (frame, start, end, r) => {
            if (spot) {
                const rows = Object.values((await s.getCandles({ pair, interval: frame, since: Math.max(0, sec(start) - 1) }))
                    .result).find(Array.isArray);
                check(rows, 'Missing Kraken OHLC');
                return rows.map((x) => candle(Number(x[0]) * 1000, x[1], x[2], x[3], x[4], x[6]));
            }
            return (await f.getCandles({
                symbol,
                tickType: 'trade',
                resolution: bars[frame],
                from: sec(start),
                to: sec(end),
            })).candles.map((x) => candle(x.time, x.open, x.high, x.low, x.close, x.volume, r.contractSize));
        }, 720),
        async openOrderCount() {
            if (spot) {
                const x = (await s.getOpenOrders()).result;
                return x.cursor ? Infinity : Object.keys(x.open).length;
            }
            return (await f.getOpenOrders()).openOrders.length;
        },
        async place(o, r) {
            if (spot) {
                const x = await s.submitOrder({
                    pair,
                    type: o.side,
                    ordertype: 'limit',
                    volume: o.quantity,
                    price: o.price,
                    timeinforce: o.tif === 'IOC' ? 'IOC' : 'GTC',
                    ...(o.tif === 'POST_ONLY' ? { oflags: 'post' } : {}),
                });
                return orderId(x.result.txid[0]);
            }
            const x = await f.submitOrder({
                symbol,
                side: o.side,
                size: Number(contracts(o.quantity, r)),
                limitPrice: Number(o.price),
                orderType: o.tif === 'IOC' ? 'ioc' : o.tif === 'POST_ONLY' ? 'post' : 'lmt',
            });
            return orderId(x.sendStatus.order_id);
        },
        async inspect(id, r, since) {
            if (spot) {
                const x = (await s.getOrders({ txid: id })).result[id];
                return fill(x.vol_exec, x.cost, ['closed', 'canceled', 'expired'].includes(x.status));
            }
            const x = (await f.getOrderStatus({ orderIds: [id] })).orders.find((x) => x.order.orderId === id);
            const filled = x ? x.order.filled : await closedOrderVolume(f, symbol, id, since);
            const fills = (await f.getFills()).fills.filter((x) => x.order_id === id);
            const qty = fills.reduce((sum, v) => sum.plus(v.size), new Decimal(0));
            check(filled !== null && qty.eq(filled), 'Kraken fill history incomplete');
            return fill(qty.mul(r.contractSize).toNumber(), fills
                .reduce((sum, v) => sum.plus(new Decimal(v.size).mul(r.contractSize).mul(v.price)), new Decimal(0))
                .toNumber(), !x || ['FULLY_EXECUTED', 'CANCELLED', 'REJECTED'].includes(x.status));
        },
        async cancel(id) {
            if (spot)
                check((await s.cancelOrder({ txid: id })).result.count === 1, 'Kraken rejected cancel');
            else
                check((await f.cancelOrder({ order_id: id })).cancelStatus.status === 'cancelled', 'Kraken rejected cancel');
        },
    };
}
