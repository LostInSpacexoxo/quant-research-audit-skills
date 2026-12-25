import { RestClient as Gate } from 'gateio-api';
import { FuturesClient as Kucoin } from 'kucoin-api';
import { CBAdvancedTradeClient } from 'coinbase-api';
import { RestClient as Hyperliquid } from '@siebly/hyperliquid-api';
import { DerivativesClient } from '@siebly/kraken-api';
import { FuturesClient as Htx } from '@siebly/htx-api';
import { USDMClient } from 'binance';
import { RestClientV5 } from 'bybit-api';
import { RestClient as Okx } from 'okx-api';
import { RestClientV3 } from 'bitget-api';
import { mid, positive } from './planner.js';
import { createAdapters } from './adapters.js';
import type { Instrument } from './types.js';

async function perpMark({ exchange, symbol }: Instrument) {
  switch (exchange) {
    case 'binance':
      return (await new USDMClient().getMarkPrice({ symbol })).markPrice;
    case 'kucoin':
      return (await new Kucoin().getSymbol({ symbol })).data.markPrice;
    case 'gateio':
      return (await new Gate().getFuturesContract({ settle: 'usdt', contract: symbol })).mark_price;
    case 'coinbase': {
      const p = await new CBAdvancedTradeClient().getPublicProduct({ product_id: symbol });
      const details = p.future_product_details as
        | { mark_price?: string; perpetual_details?: { mark_price?: string } }
        | undefined;
      return details?.mark_price || details?.perpetual_details?.mark_price;
    }
    case 'kraken':
      return (await new DerivativesClient().getTicker({ symbol })).ticker.markPrice;
    case 'htx':
      return (
        await new Htx().getLinearSwapMarkKlines({ contract_code: symbol, period: '1min', size: 1 })
      ).data[0]?.close;
    case 'hyperliquid': {
      const [meta, ctx] = await new Hyperliquid().getPerpAssetContexts();
      return ctx[meta.universe.findIndex((p) => p.name === symbol && !p.isDelisted)]?.markPx;
    }
    case 'bybit':
      return (await new RestClientV5().getTickers({ symbol, category: 'linear' })).result.list.find(
        (r) => r.symbol === symbol,
      )?.markPrice;
    case 'okx':
      return (await new Okx().getMarkPrice({ instType: 'SWAP', instId: symbol }))[0]?.markPx;
    case 'bitget':
      return (await new RestClientV3().getTickers({ symbol, category: 'USDT-FUTURES' })).data[0]
        ?.markPrice;
  }
}
export async function publicMark(instrument: Instrument) {
  try {
    if (instrument.market === 'perp')
      return { price: positive(await perpMark(instrument)), source: 'perpetual-mark' };
    const adapter = createAdapters(instrument);
    return { price: mid(await adapter.book(await adapter.rules())), source: 'spot-book-midpoint' };
  } catch {
    throw new Error('Public valuation price unavailable for ' + instrument.symbol);
  }
}
