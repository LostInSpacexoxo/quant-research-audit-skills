import type { Adapter, Candle, Config, Frame, Rules } from './types.js';
export declare function recent(candles: Candle[], frame: Frame, now: number): {
    time: number;
    volume: number;
};
export declare function makePlan(c: Config, adapter: Adapter): Promise<import("./types.js").Plan>;
export declare function readVolume(adapter: Adapter, frame: Frame, now: number, r: Rules): Promise<{
    time: number;
    volume: number;
}>;
