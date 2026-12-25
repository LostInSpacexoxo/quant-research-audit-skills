import type { Book, Candle, Frame, Rules } from '../types.js';
export interface Options {
    apiKey?: string;
    apiSecret?: string;
    apiPassphrase?: string;
    baseUrl?: string;
}
export declare const bars: {
    readonly 1: "1m";
    readonly 5: "5m";
    readonly 15: "15m";
    readonly 60: "1h";
    readonly 240: "4h";
    readonly 1440: "1d";
};
export declare const sec: (ms: number) => number;
export declare const unit: (precision: unknown) => number;
export declare function rules(quote: unknown, tick: unknown, step: unknown, minQty: unknown, minNotional: unknown, ...contract: [] | [unknown]): Rules;
export declare function scaled(value: unknown, multiplier: number): number;
export declare function contracts(quantity: string, r: Rules): string;
export declare function candle(time: unknown, open: unknown, high: unknown, low: unknown, close: unknown, volume: unknown, scale?: number): Candle;
export declare function standard(row: readonly unknown[], scale?: number): Candle;
export declare function book(bids: readonly (readonly unknown[])[], asks: readonly (readonly unknown[])[], size?: number): Book;
export declare function orderId(id: unknown): string;
export declare function numericId(id: string): number;
export declare function fill(qty: unknown, cost: unknown, terminal: boolean): {
    filled: number;
    cost: number;
    terminal: boolean;
};
export declare function averageFill(qty: number, price: unknown, terminal: boolean): {
    filled: number;
    cost: number;
    terminal: boolean;
};
export type Page = (frame: Frame, start: number, end: number, rules: Rules) => Promise<Candle[]>;
export declare function paginate(page: Page, count?: number): Page;
