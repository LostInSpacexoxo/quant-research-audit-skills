import { SpotClient, FuturesClient } from '@siebly/htx-api';
import { check } from '../planner.js';
import { book, candle, contracts, fill, orderId, paginate, rules, sec, unit, scaled, } from './common.js';
class HistoricalHtxSpot extends SpotClient {
    getHistoricalCandles(params) {
        return this.get('/market/history/candles', params);
    }
}
export function htx(instrument, o) {
    const s = new HistoricalHtxSpot(o), f = new FuturesClient(o), symbol = instrument.symbol, spot = instrument.market === 'spot', p = { contract_code: symbol }, account = process.env.HTX_ACCOUNT_ID;
    return {
        instrument,
        async rules() {
            if (spot) {
                const x = (await s.getMarketSymbolsSettings({ symbols: symbol })).data.find((x) => x.symbol === symbol);
                check(x && x.state === 'online', 'Inactive HTX pair');
                return rules(x.qc, unit(x.pp), unit(x.ap), x.lominoa ?? unit(x.ap), x.minov);
            }
            const x = (await f.getLinearSwapContractInfo(p)).data.find((x) => x.contract_code === symbol);
            check(x && x.contract_status === 1 && x.business_type === 'swap', 'Inactive HTX perpetual');
            return rules(x.pair.split('-')[1], x.price_tick, 1, 1, 0, x.contract_size);
        },
        async book(r) {
            const b = (spot
                ? await s.getMarketDepth({ symbol, type: 'step0', depth: 20 })
                : await f.getLinearSwapMarketDepth({ ...p, type: 'step0' })).tick;
            return book(b.bids, b.asks, r.contractSize);
        },
        candles: paginate(async (frame, start, end) => {
            const period = frame === 1440 ? '1day' : frame === 240 ? '4hour' : `${frame}min`;
            const rows = (spot
                ? await s.getHistoricalCandles({
                    symbol,
                    period,
                    from: sec(start),
                    to: sec(end),
                    size: Math.ceil((end - start + 1) / (frame * 60000)),
                })
                : await f.getLinearSwapKlines({ ...p, period, from: sec(start), to: sec(end) })).data;
            return rows.map((x) => candle(x.id * 1000, x.open, x.high, x.low, x.close, x.amount));
        }, 2000),
        async openOrderCount() {
            if (spot) {
                const rows = (await s.getOpenOrders({ symbol, 'account-id': account, size: 500 })).data;
                return rows.length === 500 ? Infinity : rows.length;
            }
            return (await f.getLinearSwapCrossOpenOrders(p)).data.total_size;
        },
        async place(o, r) {
            if (spot) {
                check(account, 'HTX_ACCOUNT_ID is required');
                const x = await s.submitOrder({
                    symbol,
                    'account-id': account,
                    price: o.price,
                    amount: o.quantity,
                    type: `${o.side}-${o.tif === 'IOC' ? 'ioc' : o.tif === 'POST_ONLY' ? 'limit-maker' : 'limit'}`,
                });
                return orderId(x.data);
            }
            const x = await f.submitLinearSwapCrossOrder({
                ...p,
                price: o.price,
                direction: o.side,
                volume: Number(contracts(o.quantity, r)),
                lever_rate: 1,
                order_price_type: o.tif === 'IOC' ? 'ioc' : o.tif === 'POST_ONLY' ? 'post_only' : 'limit',
            });
            return orderId(x.data.order_id_str);
        },
        async inspect(id, r) {
            if (spot) {
                const x = (await s.getOrder({ orderId: id })).data;
                return fill(x['field-amount'], x['field-cash-amount'], ['filled', 'partial-canceled', 'canceled'].includes(x.state));
            }
            const [x] = (await f.getLinearSwapCrossOrderInfo({ ...p, order_id: id })).data;
            return fill(scaled(x.trade_volume, r.contractSize), x.trade_turnover, [5, 6, 7].includes(x.status));
        },
        async cancel(id) {
            if (spot)
                await s.cancelOrderById({ orderId: id });
            else
                check((await f.cancelLinearSwapCrossOrder({ ...p, order_id: id })).data.successes === id, 'HTX rejected cancel');
        },
    };
}
