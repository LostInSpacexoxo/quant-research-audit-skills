import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { Decimal } from 'decimal.js';
import { createAdapters, liveAccess } from './adapters.js';
import { readJournal, replay, summary, transaction, validateFill } from './journal.js';
import { makePlan, readVolume } from './market.js';
import { bps, check, limit, mid, planPovSlice, sweep, validateRules } from './planner.js';
function bind(c, opts) {
    const a = opts.adapter ?? createAdapters(c, opts);
    check(a.instrument.exchange === c.exchange &&
        a.instrument.market === c.market &&
        a.instrument.symbol === c.symbol, 'Adapter instrument mismatch');
    return a;
}
async function reconcile(events, append, a) {
    const { run, positions } = replay(events);
    for (const [slice, p] of positions) {
        if (!p.id || p.fill.terminal || !run.live)
            continue;
        const fill = await a.inspect(p.id, p.intent.rules, run.plan.config.start);
        validateFill(fill, p);
        if (fill.terminal || fill.filled !== p.fill.filled || fill.cost !== p.fill.cost)
            await append({ type: 'fill', slice, fill });
    }
}
async function dispatch(events, append, a, slice) {
    const { run, positions, done, stopped } = replay(events);
    if (stopped || done.has(slice))
        return;
    const { plan } = run, c = plan.config, item = plan.slices[slice];
    const skip = (reason) => append({ type: 'skip', slice, reason });
    const entries = [...positions.values()];
    check(entries.every((p) => p.id), 'Unconfirmed dispatch intent. Reconcile this journal with the venue before further execution.');
    if (Date.now() >= (plan.slices[slice + 1]?.at ?? c.start + c.duration))
        return skip('slice window expired');
    if (entries.filter((p) => !p.fill.terminal).length >= c.maxOpenOrders)
        return skip('open order cap');
    if (run.live) {
        const count = await a.openOrderCount();
        check(count === Infinity || (Number.isSafeInteger(count) && count >= 0), 'Invalid venue open order count');
        if (count >= c.maxOpenOrders)
            return skip('venue open order cap');
    }
    const r = await a.rules();
    validateRules(r);
    const now = Date.now(), [book, volume] = await Promise.all([a.book(r), readVolume(a, c.frame, now, r)]);
    const midpoint = mid(book), price = limit(c, book, r), riskPrice = Math.max(price, book.asks[0][0], midpoint);
    if (((book.asks[0][0] - book.bids[0][0]) / midpoint) * 10000 > c.maxSpreadBps)
        return skip('spread guard');
    if (Math.max(bps(price, midpoint, c.side), bps(price, plan.arrival, c.side)) > c.maxSlippageBps)
        return skip('slippage guard');
    if (c.tif === 'POST_ONLY' &&
        (c.side === 'buy' ? price >= book.asks[0][0] : price <= book.bids[0][0]))
        return skip('post-only would cross');
    let committedQty = new Decimal(0), committedCost = new Decimal(0), volumeUsed = new Decimal(0);
    for (const p of entries) {
        const leaves = p.fill.terminal
            ? new Decimal(0)
            : new Decimal(p.intent.quantity).minus(p.fill.filled);
        committedQty = committedQty.plus(p.fill.filled).plus(leaves);
        // A dispatched child consumes its submission budget even if an IOC expires unfilled.
        committedCost = committedCost.plus(new Decimal(p.intent.quantity).mul(p.intent.riskPrice));
        if (p.intent.volumeTime === volume.time)
            volumeUsed = volumeUsed.plus(p.intent.quantity);
    }
    const participation = c.mode === 'pov' ? Math.min(c.participationPct, c.maxParticipationPct) : c.maxParticipationPct;
    const volumeBudget = Decimal.max(0, new Decimal(volume.volume).mul(participation).div(100).minus(volumeUsed));
    const target = c.mode === 'pov'
        ? c.quantity
        : c.catchUp
            ? plan.slices
                .slice(0, slice + 1)
                .reduce((sum, x) => sum.plus(x.quantity), new Decimal(0))
                .minus(committedQty)
                .toNumber()
            : item.quantity;
    const available = Decimal.max(0, Decimal.min(target, new Decimal(c.quantity).minus(committedQty), volumeBudget, new Decimal(c.maxNotionalUsd).minus(committedCost).div(riskPrice), new Decimal(c.maxSliceNotionalUsd).div(riskPrice)));
    const quantity = planPovSlice(available.toNumber(), volume.volume, participation, c.maxParticipationPct, r.step);
    if (quantity === 0 || quantity < r.minQty || new Decimal(quantity).mul(price).lt(r.minNotional))
        return skip('dust or exhausted budget');
    if (new Decimal(quantity).gt(available) ||
        new Decimal(quantity).mul(riskPrice).gt(c.maxSliceNotionalUsd))
        return skip('risk cap');
    const simulated = sweep(book, c.side, quantity, price);
    if (Date.now() >= (plan.slices[slice + 1]?.at ?? c.start + c.duration) ||
        Math.floor(Date.now() / (c.frame * 60000)) !== Math.floor(now / (c.frame * 60000)))
        return skip('snapshot expired');
    const intent = {
        type: 'intent',
        slice,
        quantity,
        price,
        riskPrice,
        volumeTime: volume.time,
        rules: r,
    };
    if (!run.live) {
        await append(intent, { type: 'ack', slice, id: 'sim-' + slice }, { type: 'fill', slice, fill: simulated });
        return;
    }
    await append(intent);
    const id = await a.place({
        side: c.side,
        quantity: new Decimal(quantity).toFixed(),
        price: new Decimal(price).toFixed(),
        tif: c.tif,
    }, r);
    await append({ type: 'ack', slice, id });
    await append({ type: 'fill', slice, fill: await a.inspect(id, r, c.start) });
}
async function drive(opts, a) {
    const state = replay(await readJournal(opts.journal)), { run } = state;
    check(run.live === liveAccess(opts), 'Journal mode and live flags differ');
    check(run.accountScope === a.accountScope, 'Journal belongs to a different account credential');
    for (const [slice, item] of run.plan.slices.entries()) {
        if (state.done.has(slice) || state.stopped)
            continue;
        while (item.at > Date.now()) {
            await sleep(Math.min(60000, item.at - Date.now()));
            const events = await readJournal(opts.journal);
            if (replay(events).stopped)
                return summary(events);
        }
        const stopped = await transaction(opts.journal, false, async (events, append) => {
            if (replay(events).stopped)
                return true;
            await reconcile(events, append, a);
            await dispatch(events, append, a, slice);
            return false;
        });
        if (stopped)
            break;
    }
    return transaction(opts.journal, false, async (events, append) => {
        await reconcile(events, append, a);
        return summary(events);
    });
}
export async function executeVwapRun(config, opts) {
    const a = bind(config, opts), plan = await makePlan(config, a);
    return startPlannedRun(plan, opts, a);
}
export async function startPlannedRun(plan, opts, a) {
    const live = liveAccess(opts);
    await transaction(opts.journal, true, async (_, append) => append({
        type: 'run',
        version: 1,
        runId: randomUUID(),
        live,
        accountScope: a.accountScope,
        plan,
    }));
    return drive(opts, a);
}
export async function refreshRun(opts) {
    return transaction(opts.journal, false, async (events, append) => {
        const { run } = replay(events);
        check(run.live === liveAccess(opts), 'Journal mode and live flags differ');
        const a = bind(run.plan.config, opts);
        check(run.accountScope === a.accountScope, 'Journal belongs to a different account credential');
        await reconcile(events, append, a);
        return summary(events);
    });
}
export async function resumeRun(opts) {
    const { run, positions } = replay(await readJournal(opts.journal));
    check(run.live === liveAccess(opts), 'Journal mode and live flags differ');
    check([...positions.values()].every((p) => p.id), 'Unconfirmed dispatch intent. Review venue records before resuming.');
    return drive(opts, bind(run.plan.config, opts));
}
export async function cancelRunOrders(opts) {
    return transaction(opts.journal, false, async (events, append) => {
        const { run, stopped } = replay(events);
        check(run.live === liveAccess(opts), 'Journal mode and live flags differ');
        const a = bind(run.plan.config, opts);
        check(a.accountScope === run.accountScope, 'Journal belongs to a different account credential');
        if (!stopped)
            await append({ type: 'stop' });
        let unresolved = 0;
        for (const [slice, p] of replay(events).positions) {
            if (!run.live || !p.id || p.fill.terminal)
                continue;
            try {
                const fill = await a.inspect(p.id, p.intent.rules, run.plan.config.start);
                validateFill(fill, p);
                await append({ type: 'fill', slice, fill });
                if (fill.terminal)
                    continue;
            }
            catch {
                /* A temporarily unavailable lookup must not prevent a scoped cancel. */
            }
            try {
                await a.cancel(p.id);
            }
            catch {
                /* The order may have closed while cancel was in flight. */
            }
            try {
                const fill = await a.inspect(p.id, p.intent.rules, run.plan.config.start);
                await append({ type: 'fill', slice, fill });
                if (!fill.terminal)
                    unresolved++;
            }
            catch {
                unresolved++;
            }
        }
        check(!unresolved, 'Cancellation unconfirmed for recorded orders. Retry cancel to reconcile.');
        return summary(events);
    });
}
