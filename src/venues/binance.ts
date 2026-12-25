import { MainClient, USDMClient } from 'binance';
import { check } from '../planner.js';
import type { Adapter, Instrument } from '../types.js';
import {
  bars,
  book,
  fill,
  numericId,
  orderId,
  paginate,
  rules,
  standard,
  type Options,
} from './common.js';

export function binance(instrument: Instrument, o: Options): Adapter {
  const options = { api_key: o.apiKey, api_secret: o.apiSecret, baseUrl: o.baseUrl };
  const spot = instrument.market === 'spot',
    symbol = instrument.symbol;
  const main = new MainClient(options),
    futures = new USDMClient(options),
    client = spot ? main : futures;
  return {
    instrument,
    async rules() {
      const data = spot ? await main.getExchangeInfo({ symbol }) : await futures.getExchangeInfo();
      const s = data.symbols.find((s) => s.symbol === symbol);
      check(
        s &&
          s.status === 'TRADING' &&
          (spot || ('contractType' in s && s.contractType === 'PERPETUAL')),
        'Inactive or unsupported Binance symbol',
      );
      const filters = s.filters;
      const price = filters.find((f) => f.filterType === 'PRICE_FILTER'),
        lot = filters.find((f) => f.filterType === 'LOT_SIZE');
      const min = filters.find(
        (f) => f.filterType === 'NOTIONAL' || f.filterType === 'MIN_NOTIONAL',
      );
      return rules(
        s.quoteAsset,
        price && 'tickSize' in price && price.tickSize,
        lot && 'stepSize' in lot && lot.stepSize,
        lot && 'minQty' in lot && lot.minQty,
        min && ('minNotional' in min ? min.minNotional : 'notional' in min && min.notional),
      );
    },
    async book() {
      const b = await client.getOrderBook({ symbol, limit: 100 });
      return book(b.bids, b.asks);
    },
    candles: paginate(
      async (f, startTime, endTime) =>
        (await client.getKlines({ symbol, interval: bars[f], startTime, endTime, limit: 500 })).map(
          (row) => standard(row),
        ),
      500,
    ),
    async openOrderCount() {
      return (
        spot ? await main.getOpenOrders({ symbol }) : await futures.getAllOpenOrders({ symbol })
      ).length;
    },
    async place(o) {
      const params = {
        symbol,
        side: o.side === 'buy' ? ('BUY' as const) : ('SELL' as const),
        price: Number(o.price),
        quantity: Number(o.quantity),
      };
      const result = spot
        ? await main.submitNewOrder({
            ...params,
            type: o.tif === 'POST_ONLY' ? 'LIMIT_MAKER' : 'LIMIT',
            ...(o.tif === 'POST_ONLY' ? {} : { timeInForce: o.tif }),
          })
        : await futures.submitNewOrder({
            ...params,
            type: 'LIMIT',
            timeInForce: o.tif === 'POST_ONLY' ? 'GTX' : o.tif,
          });
      return orderId(result.orderId);
    },
    async inspect(id) {
      const x = await client.getOrder({ symbol, orderId: numericId(id) });
      return fill(
        x.executedQty,
        'cummulativeQuoteQty' in x ? x.cummulativeQuoteQty : x.cumQuote,
        ['CANCELED', 'EXPIRED', 'FILLED', 'REJECTED', 'EXPIRED_IN_MATCH'].includes(x.status),
      );
    },
    async cancel(id) {
      await client.cancelOrder({ symbol, orderId: numericId(id) });
    },
  };
}
