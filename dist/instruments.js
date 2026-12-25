import { RestClient as Hyperliquid } from '@siebly/hyperliquid-api';
import { cdeSymbol } from './venues/coinbase.js';
import { check } from './planner.js';
import { exchanges } from './types.js';
export async function resolveInstrument(exchange, market, base) {
    check(exchanges.includes(exchange) && (market === 'spot' || market === 'perp'), 'Invalid venue or market');
    base = base.toUpperCase();
    check(/^[A-Z0-9]{1,20}$/.test(base), 'Supply a base asset such as ETH');
    const spot = market === 'spot', krakenBase = base === 'BTC' ? 'XBT' : base;
    let symbol;
    switch (exchange) {
        case 'coinbase':
            symbol = spot ? base + '-USD' : await cdeSymbol(base);
            break;
        case 'kraken':
            symbol = (spot ? '' : 'PF_') + krakenBase + 'USD';
            break;
        case 'kucoin':
            symbol = spot ? base + '-USDT' : krakenBase + 'USDTM';
            break;
        case 'gateio':
            symbol = base + '_USDT';
            break;
        case 'okx':
            symbol = base + (spot ? '-USDT' : '-USDT-SWAP');
            break;
        case 'htx':
            symbol = spot ? base.toLowerCase() + 'usdt' : base + '-USDT';
            break;
        case 'hyperliquid':
            symbol = base;
            if (spot) {
                const meta = await new Hyperliquid().getSpotMetadata();
                const token = (index) => meta.tokens.find((t) => t.index === index)?.name;
                // Unit supplies UETH and UBTC on HyperCore.
                const names = [base, ...(['ETH', 'BTC'].includes(base) ? ['U' + base] : [])];
                const pairs = meta.universe.filter((p) => names.includes(token(p.tokens[0]) ?? '') && token(p.tokens[1]) === 'USDC');
                check(pairs.length === 1, 'Expected one Hyperliquid USDC spot pair for ' + base);
                symbol = pairs[0].name;
            }
            break;
        default:
            symbol = base + 'USDT';
    }
    return { exchange, market, symbol };
}
