import { type Market } from './types.js';
export declare function reconcileFills(input: readonly unknown[], markPrice?: string | number): {
    method: string;
    rows: number;
    duplicates: number;
    outOfOrder: number;
    fundingRowsExcluded: number;
    positions: {
        exchange: "gateio" | "kucoin" | "coinbase" | "hyperliquid" | "kraken" | "htx" | "binance" | "bybit" | "okx" | "bitget";
        market: Market;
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
};
export declare function readFills(path: string): Promise<unknown[]>;
