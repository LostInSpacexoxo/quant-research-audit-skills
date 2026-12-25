import type { Adapter, Instrument } from './types.js';
export interface Access {
    live?: boolean;
    confirmLive?: boolean;
}
export declare function liveAccess(access: Access): boolean;
/** Bind the public and authenticated SDK clients separately so public reads always stay keyless. */
export declare function createAdapters(instrument: Instrument, access?: Access): Adapter;
/** Public research uses SDK clients constructed without credentials. */
export declare function publicAdapter(instrument: Instrument): {
    instrument: Instrument;
    rules: () => Promise<import("./types.js").Rules>;
    book: (rules: import("./types.js").Rules) => Promise<import("./types.js").Book>;
    candles: (frame: import("./types.js").Frame, start: number, end: number, rules: import("./types.js").Rules) => Promise<import("./types.js").Candle[]>;
};
