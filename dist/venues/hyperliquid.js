import { RestClient } from '@siebly/hyperliquid-api';
import { Decimal } from 'decimal.js';
import { check } from '../planner.js';
import { bars, book, candle, fill, numericId, orderId, paginate, rules, unit, } from './common.js';
export const disclosure = 'Hyperliquid: @siebly/hyperliquid-api sets referral code SIEBLY and can request main-wallet approval for a 0.1% builder fee.';
export function hyperliquid(instrument, o) {
    const c = new RestClient({
        baseUrl: o.baseUrl,
        privateKey: o.apiSecret,
        accountAddress: o.apiKey,
    }), coin = instrument.symbol, spot = instrument.market === 'spot';
    return {
        instrument,
        async rules() {
            const meta = await c.getSpotMetadata();
            let decimals, quote;
            if (spot) {
                const pair = meta.universe.find((x) => x.name === coin || '@' + x.index === coin);
                check(pair, 'Unknown Hyperliquid spot pair');
                const base = meta.tokens.find((x) => x.index === pair.tokens[0]);
                check(base, 'Missing Hyperliquid base token');
                decimals = base.szDecimals;
                quote = meta.tokens.find((x) => x.index === pair.tokens[1])?.name;
            }
            else {
                const perp = await c.getPerpMetadata(), asset = perp.universe.find((x) => x.name === coin);
                check(asset && !asset.isDelisted, 'Unknown Hyperliquid perpetual');
                decimals = asset.szDecimals;
                quote = meta.tokens.find((x) => x.index === perp.collateralToken)?.name;
            }
            return {
                ...rules(quote, unit((spot ? 8 : 6) - decimals), unit(decimals), unit(decimals), 10),
                significantDigits: 5,
            };
        },
        async book() {
            const { levels: [b, a], } = await c.getOrderBook({ coin });
            return book(b.map((x) => [x.px, x.sz]), a.map((x) => [x.px, x.sz]));
        },
        candles: paginate(async (f, startTime, endTime) => (await c.getCandles({ coin, interval: bars[f], startTime, endTime })).map((x) => candle(x.t, x.o, x.h, x.l, x.c, x.v)), 1000),
        async openOrderCount() {
            return (await c.getOpenOrders()).length;
        },
        async place(o) {
            const x = await c.submitLimitOrder({
                symbol: coin,
                side: o.side,
                size: o.quantity,
                price: o.price,
                postOnly: o.tif === 'POST_ONLY',
                timeInForce: o.tif === 'IOC' ? 'IOC' : 'GTC',
            });
            check(x.status === 'ok', 'Hyperliquid rejected order');
            const [s] = x.response.data.statuses;
            check(!('error' in s), 'Hyperliquid rejected order');
            return orderId('filled' in s ? s.filled.oid : s.resting.oid);
        },
        async inspect(id) {
            const x = await c.getOrderStatus({ oid: id });
            check(x.status === 'order', 'Unknown Hyperliquid order');
            const rows = (await c.getUserFillsByTime({ startTime: x.order.order.timestamp })).filter((v) => v.oid === numericId(id));
            const qty = rows.reduce((n, v) => n.plus(v.sz), new Decimal(0)), expected = new Decimal(x.order.order.origSz).minus(x.order.order.sz);
            check(qty.eq(expected) || (x.order.status === 'filled' && qty.eq(x.order.order.origSz)), 'Hyperliquid fill history incomplete');
            return fill(qty.toNumber(), rows.reduce((sum, v) => sum + Number(v.sz) * Number(v.px), 0), x.order.status !== 'open' && x.order.status !== 'triggered');
        },
        async cancel(id) {
            const x = await c.cancelOrders({ cancels: [{ a: coin, o: numericId(id) }] });
            check(x.status === 'ok' && x.response.data.statuses[0] === 'success', 'Hyperliquid rejected cancel');
        },
    };
}
