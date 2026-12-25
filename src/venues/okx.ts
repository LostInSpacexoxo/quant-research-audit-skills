import { RestClient } from 'okx-api';
import { check } from '../planner.js';
import type { Adapter, Instrument } from '../types.js';
import {
  averageFill,
  bars,
  book,
  contracts,
  orderId,
  paginate,
  rules,
  standard,
  scaled,
  type Options,
} from './common.js';
export function okx(instrument: Instrument, o: Options): Adapter {
  const c = new RestClient({ ...o, apiPass: o.apiPassphrase }),
    instId = instrument.symbol,
    spot = instrument.market === 'spot';
  return {
    instrument,
    async rules() {
      const s = (await c.getInstruments({ instType: spot ? 'SPOT' : 'SWAP', instId })).find(
        (x) => x.instId === instId,
      );
      check(
        s && s.state === 'live' && (spot || s.ctType === 'linear'),
        'Inactive or unsupported OKX instrument',
      );
      return rules(
        spot ? s.quoteCcy : s.settleCcy,
        s.tickSz,
        s.lotSz,
        s.minSz,
        0,
        spot ? 1 : s.ctVal,
      );
    },
    async book(r) {
      const [b] = await c.getOrderBook({ instId, sz: '50' });
      return book(b.bids, b.asks, r.contractSize);
    },
    candles: paginate(
      async (f, start, end, r) =>
        (
          await c.getHistoricCandles({
            instId,
            bar: f === 1440 ? '1Dutc' : f === 240 ? '4H' : f === 60 ? '1H' : bars[f],
            after: String(end + 1),
            limit: '100',
          })
        ).map((row) => standard(row, r.contractSize)),
      100,
    ),
    async openOrderCount() {
      const rows = await c.getOrderList({ instType: spot ? 'SPOT' : 'SWAP', instId, limit: '100' });
      return rows.length === 100 ? Infinity : rows.length;
    },
    async place(o, r) {
      const [x] = await c.submitOrder({
        instId,
        tdMode: spot ? 'cash' : 'cross',
        side: o.side,
        ordType: o.tif === 'IOC' ? 'ioc' : o.tif === 'POST_ONLY' ? 'post_only' : 'limit',
        px: o.price,
        sz: contracts(o.quantity, r),
      });
      check(x.sCode === '0', 'OKX rejected order');
      return orderId(x.ordId);
    },
    async inspect(id, r) {
      const [x] = await c.getOrderDetails({ instId, ordId: id });
      return averageFill(
        scaled(x.accFillSz, r.contractSize),
        x.avgPx,
        ['filled', 'canceled', 'mmp_canceled'].includes(x.state),
      );
    },
    async cancel(id) {
      const [x] = await c.cancelOrder({ instId, ordId: id });
      check(x.sCode === '0', 'OKX rejected cancel');
    },
  };
}
