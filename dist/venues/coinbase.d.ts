import { CBAdvancedTradeClient } from 'coinbase-api';
import type { Adapter, Instrument } from '../types.js';
import { type Options } from './common.js';
export declare function coinbase(instrument: Instrument, o: Options): Adapter;
export declare function cdeSymbol(base: string, client?: CBAdvancedTradeClient): Promise<string>;
