---
name: paper-strategy-sandbox
description: Evaluate a strategy's proposed trade sizes against public L2 depth, lot rounding and fee assumptions in a paper account.
---

# Evaluate a paper fill

Take the strategy's side and intended quote notional at signal time. Capture the full preview with the signal timestamp. This uses displayed asks for buys and bids for sells.

```sh
quant-research-audit-skills paper-sim --exchange bybit --market spot --symbol ETH \
  --side buy --notional-usd 75 --fee-bps 10 --dry-run
```

Compare `baseQuantity`, `unfilledNotional`, `insufficientDepth`, and the side-adjusted slippage against midpoint. A remainder can arise from lot rounding even with ample depth. Attribute the estimated quote fee separately. Repeat at several signal sizes and collect observations across the trading session. Separate each observation by book snapshot time so repeated reads do not count as simultaneous liquidity.

For inventory-aware evaluation, use a fresh working directory and replay the rounded base quantity in the paper trader. The example uses a fixed test quantity. Record its own refreshed execution price.

```sh
npm install -g github:LostInSpacexoxo/exchange-paper-trader
exchange-paper-trader init --balance USDT:10000
exchange-paper-trader order --exchange bybit --market spot --symbol ETH --side buy --type market --qty 0.01
exchange-paper-trader ledger --limit 10
```

Report gross edge, spread/depth cost, fees, and fillable signal fraction before choosing a size. Passive orders need separate queue and latency assumptions. A displayed book walk estimates immediate taker liquidity.
