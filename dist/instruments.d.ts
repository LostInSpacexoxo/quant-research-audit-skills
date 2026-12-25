import { type Exchange, type Instrument, type Market } from './types.js';
export declare function resolveInstrument(exchange: Exchange, market: Market, base: string): Promise<Instrument>;
