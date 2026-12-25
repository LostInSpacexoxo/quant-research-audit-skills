import { RestClientV2 } from 'bitget-api';
import { check } from '../planner.js';
import type { Adapter, Instrument } from '../types.js';
import {
  book,
  fill,
  orderId,
  paginate,
  rules,
  standard,
  unit,
  scaled,
  type Options,
} from './common.js';
function data<T>(x: { code: string; data: T }) {
  check(x.code === '00000', 'Bitget rejected request');
  return x.data;
}
export function bitget(instrument: Instrument, o: Options): Adapter {
  const c = new RestClientV2({ ...o, apiPass: o.apiPassphrase }),
    symbol = instrument.symbol,
    spot = instrument.market === 'spot';
  const productType = symbol.endsWith('USDC') ? 'USDC-FUTURES' : 'USDT-FUTURES',
    p = { symbol, productType } as const;
  return {
    instrument,
    async rules() {
      if (spot) {
        const s = data(await c.getSpotSymbolInfo({ symbol })).find((x) => x.symbol === symbol);
        check(s && s.status === 'online', 'Inactive Bitget spot symbol');
        return rules(
          s.quoteCoin,
          unit(s.pricePrecision),
          unit(s.quantityPrecision),
          s.minTradeAmount,
          s.minTradeUSDT,
        );
      }
      const s = data(await c.getFuturesContractConfig(p)).find((x) => x.symbol === symbol);
      check(
        s && s.symbolType === 'perpetual' && s.symbolStatus === 'normal',
        'Inactive Bitget perpetual',
      );
      return rules(
        s.quoteCoin,
        scaled(s.priceEndStep, unit(s.pricePlace)),
        s.sizeMultiplier,
        s.minTradeNum,
        s.minTradeUSDT,
      );
    },
    async book() {
      const b = spot
        ? data(await c.getSpotOrderBookDepth({ symbol, limit: '50' }))
        : data(await c.getFuturesMergeDepth({ ...p, limit: '50' }));
      return book(b.bids, b.asks);
    },
    candles: paginate(async (f, start, end) => {
      const args = { ...p, startTime: String(start), endTime: String(end), limit: '100' };
      const rows = spot
        ? data(
            await c.getSpotCandles({
              ...args,
              granularity:
                f === 1440 ? '1Dutc' : f === 240 ? '4h' : f === 60 ? '1h' : (`${f}min` as const),
            }),
          )
        : data(
            await c.getFuturesCandles({
              ...args,
              granularity:
                f === 1440 ? '1Dutc' : f === 240 ? '4H' : f === 60 ? '1H' : (`${f}m` as const),
            }),
          );
      return rows.map((row) => standard(row));
    }, 100),
    async openOrderCount() {
      if (spot) {
        const rows = data(await c.getSpotOpenOrders({ symbol, limit: '100' }));
        return rows.length === 100 ? Infinity : rows.length;
      }
      const pages = await Promise.all(
        (['live', 'partially_filled'] as const).map((status) =>
          c.getFuturesOpenOrders({ ...p, status, limit: '100' }),
        ),
      );
      return pages.reduce((sum, page) => {
        const rows = data(page).entrustedList;
        const count = rows === null ? 0 : rows.length;
        return sum + (count === 100 ? Infinity : count);
      }, 0);
    },
    async place(o, r) {
      const args = {
        symbol,
        side: o.side,
        orderType: 'limit',
        size: o.quantity,
        price: o.price,
        force: ({ IOC: 'ioc', GTC: 'gtc', POST_ONLY: 'post_only' } as const)[o.tif],
      } as const;
      return orderId(
        (spot
          ? data(await c.spotSubmitOrder(args))
          : data(
              await c.futuresSubmitOrder({
                ...args,
                productType,
                marginMode: 'crossed',
                marginCoin: r.quote,
              }),
            )
        ).orderId,
      );
    },
    async inspect(id) {
      const x = spot
        ? data(await c.getSpotOrder({ orderId: id }))[0]
        : data(await c.getFuturesOrder({ ...p, orderId: id }));
      return fill(
        x.baseVolume,
        x.quoteVolume,
        ['filled', 'cancelled', 'canceled'].includes('state' in x ? x.state : x.status),
      );
    },
    async cancel(id) {
      if (spot) data(await c.spotCancelOrder({ symbol, orderId: id }));
      else data(await c.futuresCancelOrder({ ...p, orderId: id }));
    },
  };
}
