import { SpotClient, FuturesClient } from 'kucoin-api';
import { randomUUID } from 'node:crypto';
import { check } from '../planner.js';
import { book, candle, contracts, fill, orderId, paginate, rules, sec, standard, scaled, } from './common.js';
export function kucoin(instrument, o) {
    const s = new SpotClient(o), f = new FuturesClient(o), spot = instrument.market === 'spot', symbol = instrument.symbol;
    return {
        instrument,
        async rules() {
            if (spot) {
                const x = (await s.getSymbol({ symbol })).data;
                check(x.symbol === symbol && x.enableTrading, 'Inactive Kucoin pair');
                return rules(x.quoteCurrency, x.priceIncrement, x.baseIncrement, x.baseMinSize, x.minFunds);
            }
            const x = (await f.getSymbol({ symbol })).data;
            check(x.symbol === symbol && !x.isInverse && !x.expireDate && x.status === 'Open', 'Unsupported Kucoin contract');
            return rules(x.quoteCurrency, x.tickSize, x.lotSize, x.lotSize, 0, x.multiplier);
        },
        async book(r) {
            const b = (spot
                ? await s.getOrderBookLevel20({ symbol })
                : await f.getPartOrderBookLevel2Depth20({ symbol })).data;
            return book(b.bids, b.asks, r.contractSize);
        },
        candles: paginate(async (frame, start, end, r) => {
            if (spot)
                return (await s.getKlines({
                    symbol,
                    type: frame === 1440
                        ? '1day'
                        : frame === 240
                            ? '4hour'
                            : frame === 60
                                ? '1hour'
                                : `${frame}min`,
                    startAt: sec(start),
                    endAt: sec(end),
                })).data.map((x) => candle(Number(x[0]) * 1000, x[1], x[3], x[4], x[2], x[5]));
            return (await f.getKlines({ symbol, granularity: frame, from: start, to: end })).data.map((x) => standard(x, r.contractSize));
        }),
        async openOrderCount() {
            if (spot)
                return (await s.getHFActiveOrders({ symbol })).data.length;
            // The pinned SDK types require side and type even though both are optional venue filters.
            // @ts-expect-error All active orders must be counted regardless of side or order type.
            return (await f.getOrders({ symbol, status: 'active', pageSize: 1 })).data.totalNum;
        },
        async place(o, r) {
            const args = {
                symbol,
                side: o.side,
                type: 'limit',
                price: o.price,
                clientOid: randomUUID(),
                postOnly: o.tif === 'POST_ONLY',
                timeInForce: o.tif === 'IOC' ? 'IOC' : 'GTC',
            };
            const x = spot
                ? await s.submitHFOrder({ ...args, size: o.quantity })
                : await f.submitOrder({ ...args, size: Number(contracts(o.quantity, r)), leverage: 1 });
            return orderId(x.data.orderId);
        },
        async inspect(id, r) {
            if (spot) {
                const x = (await s.getHFOrderDetailsByOrderId({ symbol, orderId: id })).data;
                return fill(x.dealSize, x.dealFunds, x.active === false);
            }
            const x = (await f.getOrderByOrderId({ orderId: id })).data;
            return fill(scaled(x.dealSize, r.contractSize), x.dealValue, x.isActive === false);
        },
        async cancel(id) {
            if (spot)
                await s.cancelHFOrder({ orderId: id, symbol });
            else
                await f.cancelOrderById({ orderId: id });
        },
    };
}
