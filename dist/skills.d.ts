export declare function listSkills(): Promise<{
    name: "quant-ohlcv-funding-dataset" | "paper-strategy-sandbox" | "fill-reconciliation-audit" | "vwap-execution-audit" | "hyperliquid-quant-audit";
    description: string;
    path: string;
}[]>;
export declare function installSkills(target: string, dir?: string, apply?: boolean): Promise<{
    dryRun: boolean;
    paths: string[];
}>;
