import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMessage, postTelegram } from '../telegram.mjs';

const rate = (base, unit, buy, sell) => ({ pair: `${base}/AFN`, base, quote: 'AFN', unit, buy, sell });
const before = {
  markets: [
    { id: 'sarai-shahzada', rates: [rate('USD', 1, 67.4, 67.42), rate('EUR', 1, 73.7, 73.9), rate('IRR', 1000, 0.23, 0.24)] },
    { id: 'khorasan-market', rates: [rate('USD', 1, 67.4, 67.45)] },
    { id: 'da-afg-bank', rates: [rate('USD', 1, 67.36, 67.56)] }
  ]
};
const after = [
  { id: 'sarai-shahzada', rates: [rate('USD', 1, 67.4, 67.45), rate('EUR', 1, 73.7, 73.9), rate('IRR', 1000, 0.23, 0.25)] },
  { id: 'khorasan-market', rates: [rate('USD', 1, 67.4, 67.45)] },
  { id: 'da-afg-bank', rates: [rate('USD', 1, 67.4, 67.56)] }
];

test('only changed currencies, per market, in the bold "name flags   buy▪️sell" layout', () => {
  assert.equal(
    buildMessage(before, after),
    [
      '*سرای شهزاده     خـریــد ▪️ فـروش*',
      '*دالر امریکایی 🇺🇸🇦🇫   67.40▪️67.45*',
      '*تومان ایران (یک میلیون) 🇮🇷🇦🇫   230.00▪️250.00*',
      '',
      '*د افغانستان بانک     خـریــد ▪️ فـروش*',
      '*دالر امریکایی 🇺🇸🇦🇫   67.40▪️67.56*'
    ].join('\n')
  ); // EUR and Khorasan unchanged → left out
});

test('nothing changed, or a stale market, gives no message', () => {
  assert.equal(buildMessage(before, before.markets), '');
  assert.equal(buildMessage(before, [{ ...after[0], stale: true }]), '');
});

test('sent as Markdown only when something changed', async (t) => {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    sent.push(JSON.parse(init.body));
    return { json: async () => ({ ok: true }) };
  });
  const opts = { token: 't', chat: 'c' };
  await postTelegram(null, after, opts); // first run
  await postTelegram(before, before.markets, opts); // unchanged
  assert.equal(sent.length, 0);
  await postTelegram(before, after, opts);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].parse_mode, 'Markdown');
});

test('without secrets nothing is sent', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ json: async () => ({ ok: true }) }));
  await postTelegram(before, after, { token: '', chat: '' });
  assert.equal(fetch.mock.callCount(), 0);
});
