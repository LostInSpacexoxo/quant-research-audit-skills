import { Decimal } from 'decimal.js';
import { RestClient } from 'gateio-api';
import { check } from '../planner.js';
import type { Adapter, Instrument } from '../types.js';
import {
  averageFill,
  bars,
  book,
  candle,
  contracts,
  fill,
  orderId,
  paginate,
  rules,
  sec,
  unit,
  scaled,
  type Options,
} from './common.js';
export function gateio(instrument: Instrument, o: Options): Adapter {
  const c = new RestClient(o),
    spot = instrument.market === 'spot',
    symbol = instrument.symbol;
  const pair = { currency_pair: symbol },
    p = { settle: 'usdt', contract: symbol } as const;
  return {
    instrument,
    async rules() {
      if (spot) {
        const s = await c.getSpotCurrencyPair(pair);
        check(s.id === symbol && s.trade_status === 'tradable', 'Inactive Gate pair');
        return rules(
          s.quote,
          unit(s.precision),
          unit(s.amount_precision),
          s.min_base_amount,
          s.min_quote_amount,
        );
      }
      const s = await c.getFuturesContract(p);
      check(
        s.name === symbol && s.type === 'direct' && !s.in_delisting,
        'Unsupported Gate contract',
      );
      const minContracts = Number(s.order_size_min) <= 0 ? 1 : s.order_size_min;
      return rules(
        'USDT',
        s.order_price_round,
        s.enable_decimal ? minContracts : 1,
        minContracts,
        0,
        s.quanto_multiplier,
      );
    },
    async book(r) {
      if (spot) {
        const b = await c.getSpotOrderBook({ ...pair, limit: 50 });
        return book(b.bids, b.asks);
      }
      const b = await c.getFuturesOrderBook({ ...p, limit: 50 });
      return book(
        b.bids.map((x) => [x.p, x.s]),
        b.asks.map((x) => [x.p, x.s]),
        r.contractSize,
      );
    },
    candles: paginate(async (f, start, end, r) => {
      const t = { from: sec(start), to: sec(end), interval: bars[f] };
      if (spot)
        return (await c.getSpotCandles({ ...pair, ...t })).map((x) =>
          candle(Number(x[0]) * 1000, x[5], x[3], x[4], x[2], x[6]),
        );
      return (await c.getFuturesCandles({ ...p, ...t })).map((x) =>
        candle(x.t * 1000, x.o, x.h, x.l, x.c, x.v, r.contractSize),
      );
    }),
    async openOrderCount() {
      const rows = spot
        ? await c.getSpotOrders({ ...pair, status: 'open', limit: 100 })
        : await c.getFuturesOrders({ ...p, status: 'open', limit: 100 });
      return rows.length === 100 ? Infinity : rows.length;
    },
    async place(o, r) {
      const tif = ({ POST_ONLY: 'poc', IOC: 'ioc', GTC: 'gtc' } as const)[o.tif];
      const x = spot
        ? await c.submitSpotOrder({
            ...pair,
            type: 'limit',
            account: 'spot',
            side: o.side,
            price: o.price,
            amount: o.quantity,
            time_in_force: tif,
          })
        : await c.submitFuturesOrder({
            ...p,
            price: o.price,
            size: Number(contracts(o.quantity, r)) * (o.side === 'buy' ? 1 : -1),
            tif,
          });
      return orderId(x.id);
    },
    async inspect(id, r) {
      if (spot) {
        const x = await c.getSpotOrder({ ...pair, order_id: id });
        return fill(
          x.filled_amount,
          x.filled_total,
          x.status === 'closed' || x.status === 'cancelled',
        );
      }
      const x = await c.getFuturesOrder({ ...p, order_id: id });
      return averageFill(
        scaled(
          new Decimal(x.size).abs().minus(new Decimal(x.left!).abs()).toNumber(),
          r.contractSize,
        ),
        x.fill_price,
        x.status === 'finished',
      );
    },
    async cancel(id) {
      if (spot) await c.cancelSpotOrder({ ...pair, order_id: id });
      else await c.cancelFuturesOrder({ ...p, order_id: id });
    },
  };
}
