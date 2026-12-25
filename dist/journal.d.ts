import type { Fill, Plan, Rules } from './types.js';
export type Entry = {
    type: 'run';
    version: 1;
    runId: string;
    live: boolean;
    accountScope?: string;
    plan: Plan;
} | {
    type: 'intent';
    slice: number;
    quantity: number;
    price: number;
    riskPrice: number;
    volumeTime: number;
    rules: Rules;
} | {
    type: 'ack';
    slice: number;
    id: string;
} | {
    type: 'fill';
    slice: number;
    fill: Fill;
} | {
    type: 'skip';
    slice: number;
    reason: string;
} | {
    type: 'stop';
};
type Intent = Extract<Entry, {
    type: 'intent';
}>;
export interface Position {
    intent: Intent;
    id?: string;
    fill: Fill;
}
export declare function replay(events: Entry[]): {
    run: {
        type: "run";
        version: 1;
        runId: string;
        live: boolean;
        accountScope?: string;
        plan: Plan;
    };
    positions: Map<number, Position>;
    done: Set<number>;
    stopped: boolean;
};
export declare function validateFill(f: Fill, p: Position): void;
export declare function readJournal(path: string): Promise<Entry[]>;
/** On a local filesystem rename publishes all bytes at once. The stable sibling
 * lock survives replacement and the kernel releases it when the owner exits. */
export declare function transaction<T>(path: string, create: boolean, work: (events: Entry[], append: (...entries: Entry[]) => Promise<void>) => Promise<T>): Promise<T>;
export declare function summary(events: Entry[]): {
    runId: string;
    live: boolean;
    instrument: {
        exchange: "gateio" | "kucoin" | "coinbase" | "hyperliquid" | "kraken" | "htx" | "binance" | "bybit" | "okx" | "bitget";
        market: import("./types.js").Market;
        symbol: string;
    };
    stopped: boolean;
    processedSlices: number;
    totalSlices: number;
    filledQty: number;
    remainingQty: number;
    notional: number;
    achievedVwap: number | null;
    benchmarkVwap: number | null;
    arrivalMid: number;
    benchmarkBps: number | null;
    arrivalBps: number | null;
    implementationShortfallUsd: number;
    openOrders: string[];
    ambiguousSlices: number[];
};
export declare function summarizeRun(journal: string): Promise<{
    runId: string;
    live: boolean;
    instrument: {
        exchange: "gateio" | "kucoin" | "coinbase" | "hyperliquid" | "kraken" | "htx" | "binance" | "bybit" | "okx" | "bitget";
        market: import("./types.js").Market;
        symbol: string;
    };
    stopped: boolean;
    processedSlices: number;
    totalSlices: number;
    filledQty: number;
    remainingQty: number;
    notional: number;
    achievedVwap: number | null;
    benchmarkVwap: number | null;
    arrivalMid: number;
    benchmarkBps: number | null;
    arrivalBps: number | null;
    implementationShortfallUsd: number;
    openOrders: string[];
    ambiguousSlices: number[];
}>;
export {};
