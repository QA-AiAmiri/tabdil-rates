import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanHistory, screenRates, updateHistory, kabulDate, withSeed } from '../history.mjs';

const eur = (buy, sell) => ({ pair: 'EUR/AFN', buy, sell, unit: 1 });

test('a wild jump is held back until seen 3 runs in a row', () => {
  const old = [eur(72.8, 73)];
  let r = screenRates('k', [eur(3903.1, 3903.1)], old, {});
  assert.deepEqual(r.rates, old); // typo held, old rate kept
  assert.equal(r.pending['k|EUR/AFN'].n, 1);
  r = screenRates('k', [eur(73.5, 73.7)], old, r.pending); // back to normal: accepted, pending cleared
  assert.deepEqual(r.rates, [eur(73.5, 73.7)]);
  assert.deepEqual(r.pending, {});
  // A real level change (e.g. a unit switch) is accepted on the third sighting.
  let p = {};
  for (const n of [1, 2]) {
    r = screenRates('k', [eur(100, 101)], old, p);
    assert.deepEqual(r.rates, old, `run ${n}`);
    p = r.pending;
  }
  assert.deepEqual(screenRates('k', [eur(100, 101)], old, p).rates, [eur(100, 101)]);
  // Normal moves pass straight through.
  assert.deepEqual(screenRates('k', [eur(74, 74.2)], old, {}).rates, [eur(74, 74.2)]);
});

test('cleanHistory removes one-day spikes and the opens/wicks they leave', () => {
  const h = {
    marketId: 'khorasan-market',
    pairs: {
      'EUR/AFN': {
        intraday: [[1, 72.9], [2, 3903.1], [3, 73.5]],
        daily: [
          ['2026-11-28', 72.6, 72.9, 72.6, 72.9],
          ['2026-11-29', 72.9, 3903.1, 72.9, 3903.1],
          ['2026-11-30', 3903.1, 3903.1, 73.5, 73.5],
          ['2026-12-01', 73.5, 73.8, 73.5, 73.8]
        ]
      },
      'PKR/AFN': {
        intraday: [],
        daily: [
          ['2026-10-31', 229, 229.5, 229, 229.5],
          ['2026-11-01', 229.5, 229.5, 0.26, 0.26],
          ['2026-11-02', 0.26, 230.5, 0.26, 230.5]
        ]
      },
      // A real, gradual move is left alone.
      'INR/AFN': { intraday: [], daily: [['a', 693, 694, 693, 694], ['b', 694, 703, 694, 703], ['c', 703, 709, 703, 709]] }
    }
  };
  const c = cleanHistory(h).pairs;
  assert.deepEqual(c['EUR/AFN'].intraday, [[1, 72.9], [3, 73.5]]);
  assert.deepEqual(c['EUR/AFN'].daily, [
    ['2026-11-28', 72.6, 72.9, 72.6, 72.9],
    ['2026-11-30', 72.9, 73.5, 72.9, 73.5],
    ['2026-12-01', 73.5, 73.8, 73.5, 73.8]
  ]);
  assert.deepEqual(c['PKR/AFN'].daily, [
    ['2026-10-31', 229, 229.5, 229, 229.5],
    ['2026-11-02', 229.5, 230.5, 229.5, 230.5]
  ]);
  assert.deepEqual(c['INR/AFN'], h.pairs['INR/AFN']);
});

const market = (buy, sell) => ({ id: 'm', rates: [{ pair: 'USD/AFN', buy, sell, unit: 1 }] });
const T = Date.parse('2026-11-26T05:00:00Z'); // 09:30 Kabul

test('builds intraday points and one daily candle per Kabul day', () => {
  let h = updateHistory(null, market(66, 67), T);
  h = updateHistory(h, market(67, 68), T + 15 * 60e3);
  h = updateHistory(h, market(65, 66), T + 30 * 60e3);
  const p = h.pairs['USD/AFN'];
  assert.deepEqual(p.intraday.map(([, v]) => v), [66.5, 67.5, 65.5]);
  assert.deepEqual(p.daily, [['2026-11-26', 66.5, 67.5, 65.5, 65.5]]);
});

test('drops intraday points older than 24h and starts a new day', () => {
  let h = updateHistory(null, market(66, 67), T);
  h = updateHistory(h, market(68, 69), T + 864e5 + 1);
  const p = h.pairs['USD/AFN'];
  assert.equal(p.intraday.length, 1);
  assert.equal(p.daily.length, 2);
  assert.equal(p.daily[1][0], kabulDate(T + 864e5 + 1));
});

test('seed fills missing days; recorded days win', () => {
  const seed = { marketId: 'm', pairs: { 'USD/AFN': { intraday: [], daily: [['2026-11-24', 66, 67, 66, 67], ['2026-11-25', 67, 67, 66.5, 66.8]] } } };
  const own = updateHistory(null, market(66, 67), T); // 2026-11-26
  own.pairs['USD/AFN'].daily.unshift(['2026-11-25', 1, 1, 1, 1]);
  const h = withSeed(own, seed);
  assert.deepEqual(h.pairs['USD/AFN'].daily.map((d) => [d[0], d[4]]), [['2026-11-24', 67], ['2026-11-25', 1], ['2026-11-26', 66.5]]);
  assert.equal(h.pairs['USD/AFN'].intraday.length, 1);
  assert.equal(withSeed(null, seed).pairs['USD/AFN'].daily.length, 2);
  assert.equal(withSeed(own, null), own);
});
