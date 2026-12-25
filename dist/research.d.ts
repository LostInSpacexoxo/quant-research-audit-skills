import type { Adapter, Book, Candle, Frame, Rules, Side } from './types.js';
/** Window bounds and candle open times are Unix milliseconds. */
export declare function auditCandles(rows: readonly Candle[], frame: Frame, start: number, end: number): {
    start: number;
    end: number;
    frameMinutes: Frame;
    expectedBars: number;
    receivedBars: number;
    missingBars: number[];
    duplicates: number;
    invalidBars: number[];
    volume: number;
    candleVwap: number | null;
    logReturnVolatility: number | null;
};
export declare function candleAudit(adapter: Pick<Adapter, 'instrument' | 'rules' | 'candles'>, frame: Frame, count: number, now?: number): Promise<{
    candles: Candle[];
    start: number;
    end: number;
    frameMinutes: Frame;
    expectedBars: number;
    receivedBars: number;
    missingBars: number[];
    duplicates: number;
    invalidBars: number[];
    volume: number;
    candleVwap: number | null;
    logReturnVolatility: number | null;
    quote: string;
    exchange: import("./types.js").Exchange;
    market: import("./types.js").Market;
    symbol: string;
}>;
export declare function paperFill(book: Book, rules: Rules, side: Side, notional: number, feeBps: number): {
    side: Side;
    quote: string;
    notional: number;
    baseQuantity: number;
    filledNotional: number;
    fillVwap: number | null;
    midpoint: number;
    slippageBps: number | null;
    feeBps: number;
    feeCost: number;
    unfilledNotional: number;
    insufficientDepth: boolean;
};
