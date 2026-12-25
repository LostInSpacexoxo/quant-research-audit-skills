import { type Access } from './adapters.js';
import type { Adapter, Config, Plan } from './types.js';
export interface RunOptions extends Access {
    journal: string;
    adapter?: Adapter;
}
export declare function executeVwapRun(config: Config, opts: RunOptions): Promise<{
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
export declare function startPlannedRun(plan: Plan, opts: RunOptions, a: Adapter): Promise<{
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
export declare function refreshRun(opts: RunOptions): Promise<{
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
export declare function resumeRun(opts: RunOptions): Promise<{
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
export declare function cancelRunOrders(opts: RunOptions): Promise<{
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
