export declare const exchanges: readonly ["gateio", "kucoin", "coinbase", "hyperliquid", "kraken", "htx", "binance", "bybit", "okx", "bitget"];
export type Exchange = (typeof exchanges)[number];
export type Market = 'spot' | 'perp';
export type Side = 'buy' | 'sell';
export type Tif = 'IOC' | 'GTC' | 'POST_ONLY';
export type Frame = 1 | 5 | 15 | 60 | 240 | 1440;
export interface Instrument {
    exchange: Exchange;
    market: Market;
    symbol: string;
}
export interface Candle {
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
}
export interface Book {
    bids: [number, number][];
    asks: [number, number][];
}
export interface Rules {
    tick: number;
    step: number;
    minQty: number;
    minNotional: number;
    contractSize: number;
    quote: string;
    /** Hyperliquid price precision depends on magnitude as well as decimal places. */
    significantDigits?: number;
    priceSteps?: {
        above: number;
        tick: number;
    }[];
}
export interface Order {
    side: Side;
    quantity: string;
    price: string;
    tif: Tif;
}
export interface Fill {
    filled: number;
    cost: number;
    terminal: boolean;
}
export interface Adapter {
    accountScope?: string;
    instrument: Instrument;
    rules(): Promise<Rules>;
    book(rules: Rules): Promise<Book>;
    candles(frame: Frame, start: number, end: number, rules: Rules): Promise<Candle[]>;
    openOrderCount(): Promise<number>;
    place(order: Order, rules: Rules): Promise<string>;
    inspect(id: string, rules: Rules, since?: number): Promise<Fill>;
    cancel(id: string): Promise<void>;
}
export interface Profile {
    frame: Frame;
    weights: number[];
    benchmark: number | null;
    samples: number;
}
export interface Config extends Instrument {
    side: Side;
    quantity: number;
    start: number;
    duration: number;
    slices: number;
    interval?: number;
    frame: Frame;
    lookback: number;
    mode: 'vwap' | 'pov';
    participationPct: number;
    maxParticipationPct: number;
    maxNotionalUsd: number;
    maxSliceNotionalUsd: number;
    maxOpenOrders: number;
    limitReference?: 'bbo' | 'mid';
    limitOffsetBps: number;
    maxSlippageBps: number;
    maxSpreadBps: number;
    tif: Tif;
    catchUp: boolean;
}
export interface Slice {
    at: number;
    quantity: number;
    limitPrice: number;
    estimatedPrice: number | null;
    estimatedFill: number;
    slippageBps: number | null;
    benchmarkBps: number | null;
}
export interface Plan {
    config: Config;
    slices: Slice[];
    benchmark: number | null;
    arrival: number;
    remaining: number;
}
