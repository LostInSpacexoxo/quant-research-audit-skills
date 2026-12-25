---
name: fill-reconciliation-audit
description: Audit a normalized JSONL or CSV fill ledger for FIFO closes, remaining entry basis, fee currency and differences from a valuation mark.
---

# Reconcile an execution ledger

Use one account per file and include opening inventory history. The following fixture buys two units and sells one. It realizes 10 USDT gross, leaves one unit at 100 and values the remainder at a gain of 5.

```sh
cat > example-fills.csv <<'CSV'
exchange,market,symbol,timestamp,tradeId,side,quantity,price,quoteCurrency,fee,feeCurrency
binance,spot,ETHUSDT,1000,a,buy,2,100,USDT,0.2,USDT
binance,spot,ETHUSDT,2000,b,sell,1,110,USDT,0.1,USDT
CSV
quant-research-audit-skills reconcile-fills --input example-fills.csv --mark-price 105
```

For a public sample in the same schema, generate a simulated ledger with the companion.

```sh
npx -y github:LostInSpacexoxo/exchange-fill-ledger sync --demo --exchange binance --market spot --symbol ETHUSDT --out demo.jsonl
quant-research-audit-skills reconcile-fills --input demo.jsonl --exchange binance --symbol ETH
```

Read duplicate and out-of-order counts first. Resolve conflicting trade IDs at source. Ties in millisecond timestamps retain input order. For each instrument compare signed executed base, remaining FIFO average entry and gross realized PnL to the venue's records. An average-cost venue can report a different entry after partial closes.

The spot valuation uses the book midpoint. Perpetual valuation uses the venue's public mark. Record the source, quote currency and observation time for every live comparison. Reconcile fees by currency and liquidity role, including rebates. Base-denominated fees change the wallet balance relative to executed quantity. Funding rows have a separate excluded count and require a cash-flow reconciliation.
