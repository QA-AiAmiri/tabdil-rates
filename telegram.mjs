// Posts one rates message (all three markets) to the Telegram channel whenever a number in it changes.

// sarafi.af has no USD/PKR or AFN/PKR pair: both are derived from USD/AFN and PKR/AFN.
const per1 = (r) => ({ buy: r.buy / r.unit, sell: r.sell / r.unit });
const LINES = {
  usdAfn: { dp: 2, calc: (q) => q.USD && [q.USD.buy, q.USD.sell] },
  // PKR per 1 USD: buy USD for PKR at USD.buy and PKR.sell.
  usdPkr: { dp: 2, calc: (q) => q.USD && q.PKR && [q.USD.buy / per1(q.PKR).sell, q.USD.sell / per1(q.PKR).buy] },
  // PKR per 1000 AFN.
  afnPkr: { dp: 0, calc: (q) => q.PKR && [1000 / per1(q.PKR).sell, 1000 / per1(q.PKR).buy] },
  // AFN per 1,000,000 toman (sarafi's "IRR" is really toman).
  irtAfn: { dp: 1, calc: (q) => q.IRR && [per1(q.IRR).buy * 1e6, per1(q.IRR).sell * 1e6] }
};

// The channel's layout: market heading, then [label, line] rows, exactly as the owner wrote them.
const LAYOUT = [
  { id: 'sarai-shahzada', title: 'سرای شهزاده    ', rows: [['دالـــر به افغانۍ 🇺🇸🇦🇫   ', 'usdAfn'], ['افغانۍ کالدار 🇦🇫🇵🇰    ', 'afnPkr'], ['تومن بـه افغان🇮🇷🇦🇫   ', 'irtAfn']] },
  { id: 'khorasan-market', title: 'خراسان مارکیت     ', rows: [['دالـــر کــالدار 🇺🇸🇵🇰 ', 'usdPkr'], ['دالـــر افغانۍ 🇺🇸🇦🇫   ', 'usdAfn'], ['افغانۍ کالدار 🇦🇫🇵🇰    ', 'afnPkr']] },
  { id: 'da-afg-bank', title: 'د افغانستان بانک     ', rows: [['دالـــر کــالدار 🇺🇸🇵🇰 ', 'usdPkr'], ['دالـــر افغانۍ 🇺🇸🇦🇫   ', 'usdAfn'], ['افغانۍ کالدار 🇦🇫🇵🇰    ', 'afnPkr']] }
];

/** The whole message in Telegram Markdown (each line bold). Markets or pairs that are missing are left out. */
export function buildMessage(markets = []) {
  const blocks = [];
  for (const { id, title, rows } of LAYOUT) {
    const m = markets.find((x) => x.id === id);
    if (!m) continue;
    const q = Object.fromEntries(m.rates.filter((r) => r.quote === 'AFN').map((r) => [r.base, r]));
    const lines = [`*${title}خـریــد ▪️ فـروش*`];
    for (const [label, key] of rows) {
      const v = LINES[key].calc(q);
      if (v) lines.push(`*${label}${v[0].toFixed(LINES[key].dp)}▪️${v[1].toFixed(LINES[key].dp)}*`);
    }
    if (lines.length > 1) blocks.push(lines.join('\n'));
  }
  return blocks.join('\n\n');
}

/** Sends the message when it differs from the previous run's. Never throws: a Telegram problem must not stop the rates deploy. */
export async function postTelegram(prev, markets, { token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID } = {}) {
  if (!token || !chat) return console.log('telegram: secrets not set, skipping');
  if (!prev) return console.log('telegram: first run, nothing to compare with');
  const text = buildMessage(markets);
  if (!text || text === buildMessage(prev.markets)) return console.log('telegram: no change in the posted rates, nothing sent');
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, parse_mode: 'Markdown', disable_web_page_preview: true }),
      signal: AbortSignal.timeout(15000)
    });
    const body = await res.json();
    console.log(body.ok ? 'telegram: sent' : `telegram: failed: ${body.description}`);
  } catch (e) {
    console.error(`telegram: failed: ${e.message}`);
  }
}
