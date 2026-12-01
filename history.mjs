const DAY = 864e5;
const KEEP_DAYS = 400;

export const kabulDate = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Kabul' });

// Adds this run's mid rate per pair: a 15-minute line for the last 24h and a
// daily [date, open, high, low, close] candle (Kabul calendar day) for longer ranges.
export function updateHistory(prev, market, now) {
  const pairs = { ...(prev?.pairs ?? {}) };
  for (const r of market.rates) {
    const mid = Math.round(((r.buy + r.sell) / 2) * 1e4) / 1e4;
    const old = pairs[r.pair] ?? { intraday: [], daily: [] };
    const intraday = [...old.intraday.filter(([t]) => t > now - DAY), [now, mid]];
    const day = kabulDate(now);
    const daily = old.daily.slice(-KEEP_DAYS);
    const last = daily.at(-1);
    if (last && last[0] === day) daily[daily.length - 1] = [day, last[1], Math.max(last[2], mid), Math.min(last[3], mid), mid];
    else daily.push([day, mid, mid, mid, mid]);
    pairs[r.pair] = { intraday, daily };
  }
  return { marketId: market.id, updatedAt: new Date(now).toISOString(), pairs };
}

const JUMP = 0.15; // a move this large between neighbouring points is treated as a source error
const off = (a, b) => Math.abs(a - b) / b > JUMP;
const midOf = (r) => (r.buy + r.sell) / 2;

/**
 * Holds back a pair whose mid jumped more than 15% since the last published rate (a typo at the
 * source, e.g. EUR 3903.1 instead of 73.9): the previous rate stays. If the same new level is seen
 * in 3 runs in a row it is accepted as real. `pending` carries that count between runs.
 */
export function screenRates(marketId, rates, oldRates = [], pending = {}) {
  const next = { ...pending };
  const out = rates.map((r) => {
    const o = oldRates.find((x) => x.pair === r.pair);
    const key = `${marketId}|${r.pair}`;
    if (!o || !off(midOf(r), midOf(o))) {
      delete next[key];
      return r;
    }
    const p = next[key];
    const n = p && Math.abs(midOf(r) - p.mid) / p.mid <= 0.02 ? p.n + 1 : 1;
    if (n >= 3) {
      delete next[key];
      return r;
    }
    next[key] = { mid: midOf(r), n };
    console.warn(`${key}: ${o.buy}/${o.sell} → ${r.buy}/${r.sell} held back (${n}/3)`);
    return o;
  });
  return { rates: out, pending: next };
}

/** Removes one-point spikes (far from both neighbours, which agree) and the wicks/opens they left behind. */
export function cleanHistory(history) {
  if (!history) return history;
  const pairs = {};
  for (const [pair, { intraday, daily }] of Object.entries(history.pairs)) {
    const spike = (prev, v, next) => prev !== undefined && next !== undefined && off(v, prev) && off(v, next) && !off(prev, next);
    const it = intraday.filter((p, i) => !spike(intraday[i - 1]?.[1], p[1], intraday[i + 1]?.[1]));
    const kept = daily.filter((d, i) => !spike(daily[i - 1]?.[4], d[4], daily[i + 1]?.[4]));
    const dl = kept.map(([day, o, h, l, c], i) => {
      const open = off(o, c) ? (kept[i - 1]?.[4] ?? c) : o;
      const top = Math.max(open, c);
      const bottom = Math.min(open, c);
      return [day, open, off(h, top) ? top : Math.max(h, top), off(l, bottom) ? bottom : Math.min(l, bottom), c];
    });
    pairs[pair] = { intraday: it, daily: dl };
  }
  return { ...history, pairs };
}

// Fills days missing from `history` with candles from a seed file (the one-time
// backfill in seed/). Days this job recorded itself always win.
export function withSeed(history, seed) {
  if (!seed) return history;
  const pairs = { ...(history?.pairs ?? {}) };
  for (const [pair, s] of Object.entries(seed.pairs)) {
    const own = pairs[pair] ?? { intraday: [], daily: [] };
    const days = new Map(s.daily.map((d) => [d[0], d]));
    for (const d of own.daily) days.set(d[0], d);
    pairs[pair] = { intraday: own.intraday, daily: [...days.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-KEEP_DAYS) };
  }
  return { ...(history ?? { marketId: seed.marketId }), pairs };
}
