import { RestClientV5 } from 'bybit-api';
import { check } from '../planner.js';
import type { Adapter, Instrument } from '../types.js';
import { book, fill, orderId, paginate, rules, standard, type Options } from './common.js';
function result<T>(r: { retCode: number; result: T }) {
  check(r.retCode === 0, 'Bybit rejected request');
  return r.result;
}
export function bybit(instrument: Instrument, o: Options): Adapter {
  const client = new RestClientV5({ key: o.apiKey, secret: o.apiSecret, baseUrl: o.baseUrl });
  const { symbol } = instrument;
  const category: 'spot' | 'linear' = instrument.market === 'spot' ? 'spot' : 'linear';
  return {
    instrument,
    async rules() {
      const s = result(await client.getInstrumentsInfo({ category, symbol })).list.find(
        (x) => x.symbol === symbol,
      );
      check(
        s &&
          s.status === 'Trading' &&
          (!('contractType' in s) || s.contractType === 'LinearPerpetual'),
        'Inactive or unsupported Bybit symbol',
      );
      const lot = s.lotSizeFilter;
      return rules(
        s.quoteCoin,
        s.priceFilter.tickSize,
        'qtyStep' in lot ? lot.qtyStep : lot.basePrecision,
        lot.minOrderQty,
        'minNotionalValue' in lot
          ? lot.minNotionalValue
          : 'minOrderAmt' in lot
            ? lot.minOrderAmt
            : 0,
      );
    },
    async book() {
      const b = result(await client.getOrderbook({ category, symbol, limit: 50 }));
      return book(b.b, b.a);
    },
    candles: paginate(
      async (f, start, end) =>
        result(
          await client.getKline({
            category,
            symbol,
            interval: ({ 1: '1', 5: '5', 15: '15', 60: '60', 240: '240', 1440: 'D' } as const)[f],
            start,
            end,
            limit: 500,
          }),
        ).list.map((row) => standard(row)),
      500,
    ),
    async openOrderCount() {
      const x = result(await client.getActiveOrders({ category, symbol, openOnly: 0, limit: 50 }));
      return x.nextPageCursor ? Infinity : x.list.length;
    },
    async place(o) {
      return orderId(
        result(
          await client.submitOrder({
            category,
            symbol,
            orderType: 'Limit',
            side: o.side === 'buy' ? 'Buy' : 'Sell',
            qty: o.quantity,
            price: o.price,
            timeInForce: o.tif === 'POST_ONLY' ? 'PostOnly' : o.tif,
          }),
        ).orderId,
      );
    },
    async inspect(id) {
      const params = { category, symbol, orderId: id };
      const x =
        result(await client.getActiveOrders(params)).list.find((x) => x.orderId === id) ??
        result(await client.getHistoricOrders(params)).list.find((x) => x.orderId === id);
      check(x, 'Bybit order status unavailable');
      return fill(
        x.cumExecQty,
        x.cumExecValue,
        ['Filled', 'Cancelled', 'Rejected', 'Deactivated', 'PartiallyFilledCanceled'].includes(
          x.orderStatus,
        ),
      );
    },
    async cancel(id) {
      result(await client.cancelOrder({ category, symbol, orderId: id }));
    },
  };
}
