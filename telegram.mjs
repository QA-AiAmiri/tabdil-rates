// Posts one rates message to the Telegram channel listing, per market, only the currencies whose
// buy or sell changed since the last run. Layout: bold lines, "name flags   buy▪️sell".

const MARKETS_FA = [
  ['sarai-shahzada', 'سرای شهزاده'],
  ['khorasan-market', 'بازار خراسان'],
  ['da-afg-bank', 'د افغانستان بانک']
];
const TOMAN = 1_000_000; // sarafi's "IRR" is really toman; shown per 1M like the app

// Same Dari names as the app (tabdil-mobile/src/locales/fa/translation.json → currency).
const CURRENCY_FA = {
  USD: 'دالر امریکایی', EUR: 'یورو', GBP: 'پوند انگلیس', INR: 'روپیه هند', IRT: 'تومان ایران', PKR: 'کلدار پاکستان',
  SAR: 'ریال سعودی', AED: 'درهم امارات', CHF: 'فرانک سویس', CNY: 'یوان چین', AUD: 'دالر استرالیا', CAD: 'دالر کانادا',
  RUB: 'روبل روسیه', DKK: 'کرون دنمارک', SEK: 'کرون سویدن', NOK: 'کرون ناروی', TRY: 'لیره ترکیه', KWD: 'دینار کویت',
  QAR: 'ریال قطر', BHD: 'دینار بحرین', JPY: 'ین جاپان'
};

const flag = (code) => [...code.slice(0, 2)].map((c) => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65)).join('');
const fmt = (v) => v.toFixed(v < 1 ? 4 : 2);
const unitLabel = (u) => (u >= 1e6 ? ' (یک میلیون)' : u >= 1000 ? ' (یک هزار)' : '');

/** One bold line, e.g. "*دالر امریکایی 🇺🇸🇦🇫   67.40▪️67.45*". */
function line(r) {
  const toman = r.base === 'IRR';
  const k = toman ? TOMAN / r.unit : 1;
  const code = toman ? 'IRT' : r.base;
  return `*${CURRENCY_FA[code] ?? r.name ?? code}${unitLabel(toman ? TOMAN : r.unit)} ${flag(r.base)}🇦🇫   ${fmt(r.buy * k)}▪️${fmt(r.sell * k)}*`;
}

/** The message (Telegram Markdown), or '' when nothing changed. Stale markets are skipped. */
export function buildMessage(prev, markets) {
  const blocks = [];
  for (const [id, title] of MARKETS_FA) {
    const m = markets.find((x) => x.id === id);
    if (!m || m.stale) continue;
    const old = prev?.markets?.find((x) => x.id === id);
    const moved = m.rates.filter((r) => {
      if (r.quote !== 'AFN') return false;
      const o = old?.rates.find((x) => x.pair === r.pair);
      return o && (o.buy !== r.buy || o.sell !== r.sell);
    });
    if (moved.length) blocks.push([`*${title}     خـریــد ▪️ فـروش*`, ...moved.map(line)].join('\n'));
  }
  return blocks.join('\n\n');
}

/** Sends the message when some rate changed. Never throws: a Telegram problem must not stop the rates deploy. */
export async function postTelegram(prev, markets, { token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID } = {}) {
  if (!token || !chat) return console.log('telegram: secrets not set, skipping');
  if (!prev) return console.log('telegram: first run, nothing to compare with');
  const text = buildMessage(prev, markets);
  if (!text) return console.log('telegram: no rate changes, nothing sent');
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
