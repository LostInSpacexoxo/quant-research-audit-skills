# Quant research audit skills v0.1.0

## Goal

Ship an MIT-licensed CLI, TypeScript library and five agent playbooks for repeatable market-data research, paper fills, FIFO reconciliation and bounded VWAP execution on ten Siebly SDKs.

## Decisions

Use public SDK clients for reads and their native signed methods for limit orders. Resolve instrument units before sizing. Report partial depth, data gaps and venue errors explicitly. Default to previews. Require both live flags, venue credentials, bounded order count and budget before submitting. Persist intents before network I/O and block ambiguous retries. Ship compiled files for Git installs.

## Acceptance criteria

All six commands work from the installed bin. Each venue has candle, depth, sizing and signed order coverage. Install paths are confined. The five skills and five client configurations use the published companion tools. Hyperliquid attribution and fee approval are visible before trading.

## Test plan

Exercise SDK requests with network-disabled fixtures including signed attribution, mathematical edge cases, filesystem safety, CLI and journal behavior. Run typecheck, build, Prettier, Node tests and a clean tarball installation. Verify the opt-in live runner exits 2 with opt-in unset. Leave production untouched.

## Interface decisions

Skill installation previews by default and copies on `--apply`. The library exposes keyless adapters for research and journaled entry points for execution. The one-hour VWAP schedule uses a 24-hour volume profile. Submitted children consume the run's USD budget even when they expire. Reconciliation accepts the companion ledger's linear market alias, separates fee currencies and uses venue marks for perpetuals and a labeled midpoint for spot.
