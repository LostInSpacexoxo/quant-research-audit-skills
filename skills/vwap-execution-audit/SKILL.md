---
name: vwap-execution-audit
description: Compare a historical volume-profile child-order schedule with current executable depth and inspect bounded VWAP execution journals.
---

# Audit a VWAP schedule

```sh
quant-research-audit-skills vwap-plan --exchange coinbase --market spot --symbol ETH --side buy \
  --notional-usd 90 --slices 4 --participation-pct 5 --max-notional-usd 100 --max-open-orders 3 --dry-run
```

Inspect each slice's timestamp, rounded base quantity, limit price, estimated fill and benchmark deviation. The one-hour schedule weights five-minute UTC buckets from the preceding 24 hours. Depth comes from the current book. The latest closed bar supplies the participation budget. A zero-size slice or positive remainder can be the correct result under the venue minimum.

Cross-check a different horizon against the companion's native-symbol preview. Set its quantity to the intended base size.

```sh
npx -y github:LostInSpacexoxo/vwap-order-executor plan --exchange coinbase --symbol ETH-USD \
  --side buy --quantity 0.01 --duration 30m --slices 6 --max-slice-notional-usd 25 --json
```

For an explicitly authorized live schedule, use the reviewed parameters, set venue credentials in the environment, and replace `--dry-run` with `--live --confirm-live --journal RUN.jsonl`. Use a new local journal for a new schedule. Each IOC limit submission rechecks book, volume and open-order headroom. Record achieved VWAP and remaining exposure from the run summary.

After interruption, inspect the journal. An intent with a matching acknowledgement is attributable to a venue order ID. Resume that same file with `vwap-plan --resume --journal RUN.jsonl --live --confirm-live`. An unacknowledged intent blocks replay. Reconcile it against venue records before authorizing any fresh run.
