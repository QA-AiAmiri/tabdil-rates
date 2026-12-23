import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMessage, postTelegram } from '../telegram.mjs';

const rate = (base, unit, buy, sell) => ({ pair: `${base}/AFN`, base, quote: 'AFN', unit, buy, sell });
const markets = (usdSell = 67.42) => [
  { id: 'sarai-shahzada', rates: [rate('USD', 1, 67.4, usdSell), rate('PKR', 1000, 235.7, 236), rate('IRR', 1000, 0.213, 0.2135)] },
  { id: 'khorasan-market', rates: [rate('USD', 1, 67.4, 67.42), rate('PKR', 1000, 235.7, 236)] },
  { id: 'da-afg-bank', rates: [rate('USD', 1, 67.5, 67.52), rate('PKR', 1000, 235.3, 235.6)] }
];

test('message follows the channel layout, with derived USD/PKR and AFN/PKR', () => {
  assert.equal(
    buildMessage(markets()),
    [
      '*سرای شهزاده    خـریــد ▪️ فـروش*',
      '*دالـــر به افغانۍ 🇺🇸🇦🇫   67.40▪️67.42*',
      '*افغانۍ کالدار 🇦🇫🇵🇰    4237▪️4243*',
      '*تومن بـه افغان🇮🇷🇦🇫   213.0▪️213.5*',
      '',
      '*خراسان مارکیت     خـریــد ▪️ فـروش*',
      '*دالـــر کــالدار 🇺🇸🇵🇰 285.59▪️286.04*',
      '*دالـــر افغانۍ 🇺🇸🇦🇫   67.40▪️67.42*',
      '*افغانۍ کالدار 🇦🇫🇵🇰    4237▪️4243*',
      '',
      '*د افغانستان بانک     خـریــد ▪️ فـروش*',
      '*دالـــر کــالدار 🇺🇸🇵🇰 286.50▪️286.95*',
      '*دالـــر افغانۍ 🇺🇸🇦🇫   67.50▪️67.52*',
      '*افغانۍ کالدار 🇦🇫🇵🇰    4244▪️4250*'
    ].join('\n')
  );
});

test('a missing market or pair is left out', () => {
  const msg = buildMessage([{ id: 'sarai-shahzada', rates: [rate('USD', 1, 67.4, 67.42)] }]);
  assert.equal(msg, '*سرای شهزاده    خـریــد ▪️ فـروش*\n*دالـــر به افغانۍ 🇺🇸🇦🇫   67.40▪️67.42*');
});

test('sent only when a posted number changes, as bold Markdown', async (t) => {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    sent.push(JSON.parse(init.body));
    return { json: async () => ({ ok: true }) };
  });
  const opts = { token: 't', chat: 'c' };
  await postTelegram(null, markets(), opts); // first run: nothing to compare
  await postTelegram({ markets: markets() }, markets(), opts); // unchanged
  assert.equal(sent.length, 0);
  await postTelegram({ markets: markets() }, markets(67.45), opts);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].parse_mode, 'Markdown');
  assert.match(sent[0].text, /67\.40▪️67\.45/);
});

test('without secrets nothing is sent', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ json: async () => ({ ok: true }) }));
  await postTelegram({ markets: markets() }, markets(67.45), { token: '', chat: '' });
  assert.equal(fetch.mock.callCount(), 0);
});
