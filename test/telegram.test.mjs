import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMessage, changedMarkets, kabulClock, postTelegram, toJalali } from '../telegram.mjs';

test('Solar Hijri conversion matches known dates', () => {
  assert.deepEqual(toJalali(2025, 3, 21), [1404, 1, 1]);
  assert.deepEqual(toJalali(2026, 11, 28), [1405, 9, 7]);
});

const usd = (buy, sell) => ({ pair: 'USD/AFN', base: 'USD', quote: 'AFN', unit: 1, buy, sell });
const irr = { pair: 'IRR/AFN', base: 'IRR', quote: 'AFN', unit: 1000, buy: 0.234, sell: 0.235 };
const market = (id, rates, stale = false) => ({ id, name: id, stale, rates });

test('only markets whose buy or sell moved count as changed', () => {
  const prev = { markets: [market('a', [usd(66.8, 66.85)]), market('b', [usd(66.8, 66.85)])] };
  const now = [market('a', [usd(66.8, 66.85)]), market('b', [usd(66.8, 66.9)]), market('c', [usd(1, 1)], true)];
  assert.deepEqual(changedMarkets(prev, now).map((m) => m.id), ['b']);
  assert.deepEqual(changedMarkets(null, now), []); // first run sends nothing
  assert.deepEqual(changedMarkets({ markets: [] }, [market('a', [usd(1, 1)])]).map((m) => m.id), ['a']);
});

test('change post lists only moved currencies, green up / red down', () => {
  const eur = (buy, sell) => ({ pair: 'EUR/AFN', base: 'EUR', quote: 'AFN', unit: 1, buy, sell });
  const msg = buildMessage(
    market('sarai-shahzada', [usd(66.8, 66.9), eur(72.5, 72.6), irr]),
    market('sarai-shahzada', [usd(66.8, 66.85), eur(72.6, 72.7), irr]),
    Date.UTC(2026, 10, 27, 10, 0)
  );
  assert.match(msg, /^📊 تغییر نرخ$/m);
  assert.match(msg, /📅 جمعه 6 قوس 1405 · ساعت 14:30/); // Kabul is UTC+4:30; 27 Nov 2026 = 6 Qaws 1405
  assert.match(msg, /^🇺🇸 دالر امریکایی\nخرید 66\.80 · فروش 66\.90 🟢▲ \+0\.05$/m);
  assert.match(msg, /^🇪🇺 یورو\nخرید 72\.50 · فروش 72\.60 🔴▼ -0\.10$/m);
  assert.doesNotMatch(msg, /تومان/); // unchanged, so not listed
});

test('toman is shown per 1M', () => {
  const msg = buildMessage(market('sarai-shahzada', [{ ...irr, sell: 0.236 }]), market('sarai-shahzada', [irr]), Date.UTC(2026, 10, 28, 3, 30));
  assert.match(msg, /^🇮🇷 تومان ایران \(یک میلیون\)\nخرید 234\.00 · فروش 236\.00 🟢▲ \+1\.00$/m);
  // Every non-empty line starts with Dari text (after an emoji), so Telegram renders it right to left.
  for (const line of msg.split('\n').filter(Boolean)) assert.match(line, /^[^\p{L}]*[؀-ۿ]/u, line);
});

test('without secrets nothing is sent', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ json: async () => ({ ok: true }) }));
  await postTelegram({ markets: [] }, [market('a', [usd(1, 1)])], { token: '', chat: '' });
  assert.equal(fetch.mock.callCount(), 0);
});

test('kabulClock reads the Kabul date, weekday and time', () => {
  assert.deepEqual(kabulClock(Date.UTC(2026, 10, 28, 3, 30)), { date: '2026-11-28', day: 6, minutes: 480 });
});

test('only markets that changed get a post; unchanged and stale ones do not', async (t) => {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    sent.push(JSON.parse(init.body).text);
    return { json: async () => ({ ok: true }) };
  });
  const prev = { markets: [market('sarai-shahzada', [usd(66.8, 66.85)]), market('da-afg-bank', [usd(66.9, 67)])] };
  const now = [market('sarai-shahzada', [usd(66.8, 66.85)]), market('da-afg-bank', [usd(66.9, 67.1)]), market('khorasan-market', [usd(1, 1)], true)];
  await postTelegram(prev, now, { now: Date.UTC(2026, 10, 28, 3, 30), token: 't', chat: 'c' });
  assert.equal(sent.length, 1);
  assert.match(sent[0], /د افغانستان بانک/);
  assert.doesNotMatch(sent[0], /بازار باز شد/);
});
