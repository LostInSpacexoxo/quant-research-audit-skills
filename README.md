# quant-research-audit-skills

Five agent skills and a TypeScript CLI for candle continuity checks, L2 paper fills, FIFO reconciliation and bounded VWAP execution on ten exchanges.

**Hyperliquid fee notice.** On signed order flow, `@siebly/hyperliquid-api` sets referral code `SIEBLY` and can approve a **0.1% builder fee** with the main wallet. Include that charge in live cost estimates. Public reads and dry runs require no credentials.

## Install from GitHub

Use Node.js 20+ and Git. The repository ships compiled ESM, declarations and the executable.

```sh
npm install -g github:LostInSpacexoxo/quant-research-audit-skills
quant-research-audit-skills --help
npx github:LostInSpacexoxo/quant-research-audit-skills list-skills
```

Preview the destination paths, then apply the install. Existing identical skills are reusable. A conflict stops installation.

```sh
quant-research-audit-skills install-skills --target claude --dry-run
quant-research-audit-skills install-skills --target claude --apply
quant-research-audit-skills install-skills --target dir --dir ./team-skills --apply
```

| Target   | User skills directory                                                        |
| -------- | ---------------------------------------------------------------------------- |
| claude   | `~/.claude/skills`                                                           |
| cursor   | `~/.cursor/skills`                                                           |
| codex    | `~/.agents/skills`                                                           |
| opencode | `$XDG_CONFIG_HOME/opencode/skills` (defaults to `~/.config/opencode/skills`) |

The optional [MCP configurations](mcp-configs/) launch the OHLCV research, paper trading and multi-exchange trading servers via stdio with their default trading guards. Merge the matching entries into Claude Code's `.mcp.json`, Claude Desktop's `claude_desktop_config.json`, Cursor's `mcp.json`, Codex's `config.toml`, or OpenCode's `opencode.json`.

## Research and paper trading

```sh
quant-research-audit-skills candle-audit --symbol ETH --market perp --interval 4h --limit 24
quant-research-audit-skills candle-audit --symbol ETH --exchanges gateio,kraken --interval 1d
quant-research-audit-skills paper-sim --exchange binance --market spot --symbol ETH --side buy --notional-usd 50 --fee-bps 10
```

Commands emit JSON. Supply a base asset. The response includes the resolved venue symbol. Coinbase perpetuals use the active CDE product for the contract root unit. Gate.io decimal contracts with a nonpositive size minimum use one contract times the venue multiplier.

The candle audit requests 1–1,000 completed bars per venue. `missingBars` lists absent UTC opens in milliseconds, including at the edges. `invalidBars` flags OHLC or grid violations. `candleVwap` weights each bar's typical price by base volume. Volatility is the sample standard deviation of consecutive close-to-close log returns per bar. Inspect `complete` before using the series. A failed venue or empty series also sets a nonzero exit status.

Paper simulation spends the quote notional against displayed depth, rounds down to the base lot, then reprices the fill. Positive slippage is adverse versus the midpoint. Fees default to 10 bps on filled quote value. USD, USDT and USDC are valued at parity for sizing.

## Reconcile a fill ledger

```sh
quant-research-audit-skills reconcile-fills --input fills.jsonl
quant-research-audit-skills reconcile-fills --input fills.csv --mark-price 2500
quant-research-audit-skills reconcile-fills --input fills.csv --exchange bybit --symbol ETH
```

Use one account per ledger. JSONL objects and CSV headers follow the normalized [exchange-fill-ledger schema](https://github.com/LostInSpacexoxo/exchange-fill-ledger). A minimal JSONL file can contain this line.

```json
{
  "exchange": "bybit",
  "market": "spot",
  "symbol": "ETHUSDT",
  "timestamp": 1735689600000,
  "tradeId": "example-1",
  "side": "buy",
  "quantity": "0.02",
  "price": "2500",
  "quoteCurrency": "USDT",
  "fee": "0.05",
  "feeCurrency": "USDT"
}
```

Quantities are base units and timestamps are Unix milliseconds. FIFO inventory is separate per exchange, market, symbol, quote and source. Identical IDs within a group count once. Conflicting records fail. The report includes gross realized PnL, signed executed position, remaining average entry and maker/taker fees per currency. Quote fees are expensed as incurred. Positive fees are costs and negative fees are rebates. Wallet balances can also reflect transfers, base fees and funding.

A mark values one position group per file. Supply a price for offline valuation, or a matching exchange and base to use a public perpetual mark or spot book midpoint. Missing venue marks produce an error. For a runnable local CSV example see the [fill reconciliation skill](skills/fill-reconciliation-audit/SKILL.md).

## Preview and execute a VWAP schedule

```sh
quant-research-audit-skills vwap-plan --exchange bybit --market perp --symbol ETH --side buy \
  --notional-usd 75 --slices 3 --participation-pct 5 --max-notional-usd 100 --max-open-orders 5
```

The preview covers one hour. Slice weights use the prior 24 hours of completed five-minute bars. Each child shows its native-tick limit, rounded base quantity, executable depth and estimated slippage. Participation defaults to 10% of the latest completed bar's base volume, shared across orders in that bar. Minimum lots and insufficient volume can leave a residual.

Live execution requires **both** `--live --confirm-live` on the same command plus venue credentials. The process waits for each scheduled time and submits IOC limit orders. Each dispatch refreshes venue rules, depth, volume and open-order headroom. The requested notional bounds the run. `--max-notional-usd` defaults to 100 and permits at most 10,000. `--max-open-orders` defaults to 5 and permits at most 50. Counts include the run's pending orders and the venue's current open-order snapshot for the queried market/instrument. Other account activity can change the snapshot.

The default journal is `.quant-audit/live.jsonl`. A new run requires a new file. Use `--journal PATH` for another local path with an existing parent directory. The private journal records the plan, flushed pre-submission intent, exchange ID and cumulative fills. Keep its sibling lock with it on a local filesystem. To continue an interrupted live run, use the same credentials and journal.

```sh
quant-research-audit-skills vwap-plan --resume --journal .quant-audit/live.jsonl --live --confirm-live
```

Resume skips expired slices and reconciles acknowledged orders. An intent without an acknowledgement blocks further dispatch. Check the venue's order history before starting another run. The final summary gives filled quantity, achieved VWAP and remaining exposure.

Use uppercase `<EXCHANGE>_API_KEY` and `<EXCHANGE>_API_SECRET` environment variables for the selected market. KuCoin, OKX and Bitget also require `<EXCHANGE>_API_PASSPHRASE`. HTX spot needs `HTX_ACCOUNT_ID`. Hyperliquid uses `HYPERLIQUID_ACCOUNT_ADDRESS` and `HYPERLIQUID_PRIVATE_KEY`. Coinbase uses its CDP key name and signing key. Keep SDK tracing disabled during live execution.

## SDKs and library

The pack uses the Siebly SDKs because their typed clients, request signing and WebSocket reconnects make them easy to use. This CLI calls SDK REST methods and preserves built-in broker and referral attribution. The adapter and execution code builds on the MIT-licensed [vwap-order-executor](https://github.com/LostInSpacexoxo/vwap-order-executor).

| Venue       | npm                                                                              | GitHub                                                                  |
| ----------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| gateio      | [gateio-api](https://www.npmjs.com/package/gateio-api)                           | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api)           |
| kucoin      | [kucoin-api](https://www.npmjs.com/package/kucoin-api)                           | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api)           |
| coinbase    | [coinbase-api](https://www.npmjs.com/package/coinbase-api)                       | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api)       |
| hyperliquid | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) |
| kraken      | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api)           | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api)           |
| htx         | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api)                 | [sieblyio/htx-api](https://github.com/sieblyio/htx-api)                 |
| binance     | [binance](https://www.npmjs.com/package/binance)                                 | [sieblyio/binance](https://github.com/sieblyio/binance)                 |
| bybit       | [bybit-api](https://www.npmjs.com/package/bybit-api)                             | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api)             |
| okx         | [okx-api](https://www.npmjs.com/package/okx-api)                                 | [sieblyio/okx-api](https://github.com/sieblyio/okx-api)                 |
| bitget      | [bitget-api](https://www.npmjs.com/package/bitget-api)                           | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api)           |

```ts
import { readFills, reconcileFills } from 'quant-research-audit-skills';

const report = reconcileFills(await readFills('fills.jsonl'), '2500');
console.log(report.positions);
```

## Verified live output (25 Dec 2026, keyless)

`QUANT_SKILLS_LIVE_DATA=1 npm run test:live` passed across all 10 spot and 10 perpetual venues (`complete: true`, 0 missing bars, 0 invalid bars).

```sh
quant-research-audit-skills candle-audit --symbol ETH --market perp --limit 4
```

| Venue       | Resolved symbol | Bars | Missing | Candle VWAP |
| ----------- | --------------- | ---- | ------- | ----------- |
| gateio      | ETH_USDT        | 4/4  | 0       | 1584.19     |
| kucoin      | ETHUSDTM        | 4/4  | 0       | 1588.61     |
| coinbase    | ETP-20DEC30-CDE | 4/4  | 0       | 1581.77     |
| hyperliquid | ETH             | 4/4  | 0       | 1585.77     |
| kraken      | PF_ETHUSD       | 4/4  | 0       | 1589.00     |
| htx         | ETH-USDT        | 4/4  | 0       | 1585.29     |
| binance     | ETHUSDT         | 4/4  | 0       | 1586.43     |
| bybit       | ETHUSDT         | 4/4  | 0       | 1586.29     |
| okx         | ETH-USDT-SWAP   | 4/4  | 0       | 1585.79     |
| bitget      | ETHUSDT         | 4/4  | 0       | 1585.13     |

```sh
quant-research-audit-skills paper-sim --exchange bybit --market perp --symbol ETH --side buy --notional-usd 75 --dry-run
```

```json
{
  "dryRun": true,
  "exchange": "bybit",
  "market": "perp",
  "symbol": "ETHUSDT",
  "side": "buy",
  "quote": "USDT",
  "notional": 75,
  "baseQuantity": 0.04,
  "filledNotional": 63.0168,
  "fillVwap": 1575.42,
  "midpoint": 1575.415,
  "slippageBps": 0.03173766912389908,
  "feeBps": 10,
  "feeCost": 0.0630168,
  "unfilledNotional": 11.9832,
  "insufficientDepth": false
}
```

## Verification

```sh
npm ci
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

Offline tests allow loopback traffic only. The optional public-data smoke test requires `QUANT_SKILLS_LIVE_DATA=1 npm run test:live`. It exits 2 without opt-in. The package has no telemetry or install-time build script. [MIT license](LICENSE).
