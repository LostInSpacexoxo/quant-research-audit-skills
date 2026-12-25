import { CBAdvancedTradeClient } from 'coinbase-api';
import { check } from '../planner.js';
import type { Adapter, Instrument } from '../types.js';
import {
  contracts,
  scaled,
  book,
  candle,
  fill,
  orderId,
  paginate,
  rules,
  sec,
  type Options,
} from './common.js';
export function coinbase(instrument: Instrument, o: Options): Adapter {
  const spot = instrument.market === 'spot';
  const c = new CBAdvancedTradeClient(o),
    product_id = instrument.symbol;
  return {
    instrument,
    async rules() {
      const x = await c.getPublicProduct({ product_id });
      check(
        x.product_id === product_id &&
          !x.trading_disabled &&
          !x.is_disabled &&
          !x.cancel_only &&
          (spot ? x.product_type === 'SPOT' : isCde(x)),
        'Unsupported Coinbase product',
      );
      return rules(
        x.quote_currency_id || x.quote_display_symbol,
        x.price_increment || x.quote_increment,
        x.base_increment,
        x.base_min_size,
        x.quote_min_size || 0,
        spot ? 1 : x.future_product_details?.contract_size,
      );
    },
    async book(r) {
      const { pricebook: b } = await c.getPublicProductBook({ product_id, limit: 50 });
      return book(
        b.bids.map((x) => [x.price, x.size]),
        b.asks.map((x) => [x.price, x.size]),
        r.contractSize,
      );
    },
    candles: paginate(async (f, start, end, r) =>
      (
        await c.getPublicProductCandles({
          product_id,
          start: String(sec(start)),
          end: String(sec(end)),
          granularity: (
            {
              1: 'ONE_MINUTE',
              5: 'FIVE_MINUTE',
              15: 'FIFTEEN_MINUTE',
              60: 'ONE_HOUR',
              240: 'FOUR_HOUR',
              1440: 'ONE_DAY',
            } as const
          )[f],
        })
      ).candles.map((x) =>
        candle(Number(x.start) * 1000, x.open, x.high, x.low, x.close, x.volume, r.contractSize),
      ),
    ),
    async openOrderCount() {
      const x = await c.getOrders({
        product_ids: [product_id],
        order_status: ['OPEN', 'PENDING', 'CANCEL_QUEUED'],
      });
      return x.has_next ? Infinity : x.orders.length;
    },
    async place(o, r) {
      const limit = { base_size: contracts(o.quantity, r), limit_price: o.price };
      const x = await c.submitOrder({
        product_id,
        side: o.side === 'buy' ? 'BUY' : 'SELL',
        order_configuration:
          o.tif === 'IOC'
            ? { sor_limit_ioc: limit }
            : { limit_limit_gtc: { ...limit, post_only: o.tif === 'POST_ONLY' } },
      });
      check(x.success, 'Coinbase rejected order');
      return orderId(x.success_response?.order_id);
    },
    async inspect(id, r) {
      const { order: x } = await c.getOrder({ order_id: id });
      return fill(
        scaled(x.filled_size, r.contractSize),
        x.filled_value,
        ['FILLED', 'CANCELLED', 'EXPIRED', 'FAILED'].includes(x.status),
      );
    },
    async cancel(id) {
      const x = await c.cancelOrders({ order_ids: [id] });
      check(x.results[0]?.success, 'Coinbase rejected cancel');
    },
  };
}

type Product = Awaited<ReturnType<CBAdvancedTradeClient['getPublicProduct']>>;
function isCde(product: Product) {
  const details = product.future_product_details as
    | (Product['future_product_details'] & { funding_rate?: string })
    | undefined;
  const hasFundingRate =
    typeof details?.funding_rate === 'string' && details.funding_rate.trim() !== '';
  const hasPerpName =
    typeof product.display_name === 'string' && /\bperp\b/i.test(product.display_name);
  return (
    product.product_type === 'FUTURE' &&
    product.product_id.endsWith('-CDE') &&
    !!details?.perpetual_details &&
    (hasFundingRate || hasPerpName) &&
    !product.is_disabled &&
    !product.trading_disabled &&
    !product.cancel_only
  );
}
export async function cdeSymbol(base: string, client = new CBAdvancedTradeClient()) {
  const { products } = await client.getPublicProducts({
    product_type: 'FUTURE',
    get_all_products: true,
  });
  const matches = products.filter(
    (p) =>
      isCde(p) && (p.base_currency_id || p.future_product_details?.contract_root_unit) === base,
  );
  check(matches.length === 1, 'Expected one active Coinbase CDE perpetual for ' + base);
  return matches[0].product_id;
}
