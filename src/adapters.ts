import { createHash } from 'node:crypto';
import { binance } from './venues/binance.js';
import { bitget } from './venues/bitget.js';
import { bybit } from './venues/bybit.js';
import { coinbase } from './venues/coinbase.js';
import { gateio } from './venues/gateio.js';
import { htx } from './venues/htx.js';
import { hyperliquid } from './venues/hyperliquid.js';
import { kraken } from './venues/kraken.js';
import { kucoin } from './venues/kucoin.js';
import { okx } from './venues/okx.js';
import { check } from './planner.js';
import type { Adapter, Instrument } from './types.js';
import type { Options } from './venues/common.js';

// Several SDKs install process-wide axios tracing at module initialization.
const sdkTraceEnabled = [
  'NODE_DEBUG',
  'CBTRACE',
  'GATETRACE',
  'KUCOINTRACE',
  'BITGETTRACE',
  'HTXTRACE',
  'KRAKENTRACE',
  'BYBITTRACE',
].some((name) => Boolean(process.env[name]));
const factories = {
  binance,
  bitget,
  bybit,
  coinbase,
  gateio,
  htx,
  hyperliquid,
  kraken,
  kucoin,
  okx,
};
export interface Access {
  live?: boolean;
  confirmLive?: boolean;
}
export function liveAccess(access: Access) {
  check(
    (access.live === true) === (access.confirmLive === true),
    'Live access requires both --live and --confirm-live',
  );
  return access.live === true;
}
/** Bind the public and authenticated SDK clients separately so public reads always stay keyless. */
export function createAdapters(instrument: Instrument, access: Access = {}): Adapter {
  check(Object.hasOwn(factories, instrument.exchange), 'Unknown exchange');
  const factory = factories[instrument.exchange];
  const publicClient = factory(instrument, {}),
    live = liveAccess(access);
  let privateClient: Adapter | undefined, accountScope: string | undefined;
  if (live) {
    check(!sdkTraceEnabled, 'Disable SDK HTTP tracing before live access');
    const env = (field: string) => {
      const key = instrument.exchange.toUpperCase() + '_' + field,
        value = process.env[key];
      check(value, `Missing environment variable ${key}`);
      return value;
    };
    const options: Options =
      instrument.exchange === 'hyperliquid'
        ? { apiKey: env('ACCOUNT_ADDRESS'), apiSecret: env('PRIVATE_KEY') }
        : { apiKey: env('API_KEY'), apiSecret: env('API_SECRET') };
    if (['kucoin', 'okx', 'bitget'].includes(instrument.exchange))
      options.apiPassphrase = env('API_PASSPHRASE');
    if (instrument.exchange === 'htx' && instrument.market === 'spot') env('ACCOUNT_ID');
    accountScope = createHash('sha256')
      .update(
        JSON.stringify([
          instrument.exchange,
          options.apiKey,
          instrument.exchange === 'htx' ? process.env.HTX_ACCOUNT_ID : null,
        ]),
      )
      .digest('hex');
    try {
      privateClient = factory(instrument, options);
    } catch {
      throw new Error('SDK credential initialization failed');
    }
  }
  async function safe<T>(operation: string, fn: () => Promise<T>) {
    try {
      return await fn();
    } catch {
      throw new Error(instrument.exchange + ' ' + operation + ' failed');
    }
  }
  function authenticated() {
    check(privateClient, 'Private operation requires live access');
    return privateClient;
  }
  return {
    instrument,
    accountScope,
    rules: () => safe('instrument rules', () => publicClient.rules()),
    book: (r) => safe('order book', () => publicClient.book(r)),
    candles: (f, s, e, r) => safe('candles', () => publicClient.candles(f, s, e, r)),
    openOrderCount: () => safe('open order count', () => authenticated().openOrderCount()),
    place: (o, r) => safe('placement', () => authenticated().place(o, r)),
    inspect: (id, r, since) => safe('order lookup', () => authenticated().inspect(id, r, since)),
    cancel: (id) => safe('cancellation', () => authenticated().cancel(id)),
  };
}

/** Public research uses SDK clients constructed without credentials. */
export function publicAdapter(instrument: Instrument) {
  const { rules, book, candles } = createAdapters(instrument);
  return { instrument, rules, book, candles };
}
