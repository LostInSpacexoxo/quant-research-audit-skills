---
name: hyperliquid-quant-audit
description: Audit Hyperliquid spot and perp research samples, simulated fills and execution attribution using the SDK's asset metadata.
---

# Audit a Hyperliquid research run

**Referral and fee approval.** On signed order flow, `@siebly/hyperliquid-api` sets referral code `SIEBLY` and can approve a **0.1% builder fee** with the main wallet. Account for the approval and fee before authorizing live execution.

```sh
quant-research-audit-skills candle-audit --exchanges hyperliquid --market perp --symbol ETH --interval 4h --limit 12
quant-research-audit-skills paper-sim --exchange hyperliquid --market spot --symbol UETH --side buy --notional-usd 60 --fee-bps 10
quant-research-audit-skills vwap-plan --exchange hyperliquid --market perp --symbol ETH --side buy --notional-usd 60 --slices 3 --dry-run
```

Record the resolved spot pair ID and both token names. The USDC spot book and ETH perpetual have different asset IDs, price precision, and funding exposure. Use the returned base quantity and rounded child prices when comparing fills. In the paper simulator, `--fee-bps` is the entire assumed cost. For a live-cost scenario include the applicable builder charge and venue taker fee.

For a matched study, export ETH perpetual bars and realized funding with `ohlcv-funding-exporter` over the same UTC window. Compare paper fill VWAP with the arrival midpoint, then check recorded executions against those hypothetical costs by venue order ID. Attribute builder charges from actual fill records separately from funding. Public samples and paper orders require no wallet.
