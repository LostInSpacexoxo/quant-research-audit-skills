import { type Frame } from './types.js';
export declare const help: string;
export declare function command(argv: string[]): Promise<{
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
} | {
    method: string;
    rows: number;
    duplicates: number;
    outOfOrder: number;
    fundingRowsExcluded: number;
    positions: {
        exchange: "gateio" | "kucoin" | "coinbase" | "hyperliquid" | "kraken" | "htx" | "binance" | "bybit" | "okx" | "bitget";
        market: import("./types.js").Market;
        symbol: string;
        source: string;
        quoteCurrency: string;
        fills: number;
        netPosition: string;
        averageEntryPrice: string | null;
        realizedPnl: string;
        fees: {
            [k: string]: string;
        };
        feesByLiquidity: {
            [k: string]: {
                [k: string]: string;
            };
        };
        realizedLessQuoteFees: string;
        markPrice: string | null;
        markVsEntryBps: string | null;
        unrealizedPnl: string | null;
    }[];
} | {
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
} | {
    name: "quant-ohlcv-funding-dataset" | "paper-strategy-sandbox" | "fill-reconciliation-audit" | "vwap-execution-audit" | "hyperliquid-quant-audit";
    description: string;
    path: string;
}[] | {
    dryRun: boolean;
    paths: string[];
} | {
    valuation: {
        asOf: number;
        exchange: import("./types.js").Exchange;
        market: import("./types.js").Market;
        symbol: string;
        price: number;
        source: string;
    };
    method: string;
    rows: number;
    duplicates: number;
    outOfOrder: number;
    fundingRowsExcluded: number;
    positions: {
        exchange: "gateio" | "kucoin" | "coinbase" | "hyperliquid" | "kraken" | "htx" | "binance" | "bybit" | "okx" | "bitget";
        market: import("./types.js").Market;
        symbol: string;
        source: string;
        quoteCurrency: string;
        fills: number;
        netPosition: string;
        averageEntryPrice: string | null;
        realizedPnl: string;
        fees: {
            [k: string]: string;
        };
        feesByLiquidity: {
            [k: string]: {
                [k: string]: string;
            };
        };
        realizedLessQuoteFees: string;
        markPrice: string | null;
        markVsEntryBps: string | null;
        unrealizedPnl: string | null;
    }[];
    results?: undefined;
    complete?: undefined;
} | {
    results: ({
        candles: import("./types.js").Candle[];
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
    } | {
        exchange: "gateio" | "kucoin" | "coinbase" | "hyperliquid" | "kraken" | "htx" | "binance" | "bybit" | "okx" | "bitget";
        error: string;
    })[];
    complete: boolean;
} | {
    side: import("./types.js").Side;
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
    exchange: import("./types.js").Exchange;
    market: import("./types.js").Market;
    symbol: string;
    dryRun: boolean;
    results?: undefined;
    complete?: undefined;
}>;
