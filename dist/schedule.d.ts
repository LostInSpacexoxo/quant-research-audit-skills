import { type Access } from './adapters.js';
import type { Instrument, Side } from './types.js';
export interface Budget {
    notional: number;
    slices: number;
    maxNotionalUsd?: number;
    maxOpenOrders?: number;
    participationPct?: number;
}
export declare function budgetLimits(b: Budget): {
    maxNotionalUsd: number;
    maxOpenOrders: number;
    participation: number;
};
export declare function budgetSchedule(i: Instrument, side: Side, b: Budget, opts?: Access & {
    journal?: string;
}): Promise<{
    dryRun: boolean;
    caps: {
        maxNotionalUsd: number;
        maxOpenOrders: number;
        participation: number;
    };
    plan: import("./types.js").Plan;
    journal?: undefined;
    result?: undefined;
} | {
    dryRun: boolean;
    journal: string;
    result: {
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
    caps?: undefined;
    plan?: undefined;
}>;
