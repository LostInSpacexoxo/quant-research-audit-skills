---
name: quant-ohlcv-funding-dataset
description: Build replayable OHLCV and perpetual funding datasets and audit their coverage before using them in quant research.
---

# Build a research dataset

Start with closed bars. This keyless preview requests the last 24 complete UTC hours from all ten venues and reports the native instrument, missing opening timestamps and invalid OHLC ranges.

```sh
quant-research-audit-skills candle-audit --symbol ETH --market perp --interval 1h --limit 24 --dry-run
```

For a reproducible dataset, fix a UTC start inclusive and end exclusive, quote currency, native symbol and bar interval. Use the exporter's own instrument table for historical series. Its Coinbase Global perpetual and the audit CLI's Coinbase CDE perpetual have different contract specifications. Keep separate series.

```sh
npm install -g github:LostInSpacexoxo/ohlcv-funding-exporter
ohlcv-funding-exporter exchanges
ohlcv-funding-exporter candles --exchange okx --market perp --symbol ETH-USDT-SWAP --interval 1h \
  --start 2026-12-01T00:00:00Z --end 2026-12-02T00:00:00Z --out eth-bars.jsonl
ohlcv-funding-exporter funding --exchange okx --symbol ETH-USDT-SWAP \
  --start 2026-12-01T00:00:00Z --end 2026-12-02T00:00:00Z --out eth-funding.csv
ohlcv-funding-exporter verify --in eth-bars.jsonl --format json
ohlcv-funding-exporter verify --in eth-funding.csv --format json
```

Record the exporter revision, command, file digest, first and last timestamp and verification report alongside each file. Repeat per venue. Retention and listing dates can shorten a series. Compare the requested endpoints to the first and last observed rows as well as interior gaps.

Join realized funding to the bar containing its settlement time for cash-flow accounting. For predictive features, allow only rates observable at the decision timestamp. Keep missing observations explicit. Record funding cadence changes before interpreting a gap as a missing payment.
