import type { Adapter, Instrument } from './types.js';
export interface Access {
    live?: boolean;
    confirmLive?: boolean;
}
export declare function liveAccess(access: Access): boolean;
/** Bind the public and authenticated SDK clients separately so public reads always stay keyless. */
export declare function createAdapters(instrument: Instrument, access?: Access): Adapter;
