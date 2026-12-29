// Pure functions. No network, no model. Everything that touches a rupee lives here.

const IST = 5.5 * 3600e3;
const DAY = 864e5;

export const CATEGORIES = [
  'food_delivery', 'chai_snacks', 'eating_out', 'groceries', 'transport', 'shopping',
  'bills', 'health', 'education', 'entertainment', 'transfer', 'cash', 'other',
];

export const dayKey = (ts) => new Date(ts + IST).toISOString().slice(0, 10);
export const inr = (n) => '₹' + (Math.round(n * 100) / 100).toLocaleString('en-IN');

const CUR = '(?:rs\\.?|inr|₹)';
const NUM = '\\d[\\d,]*(?:\\.\\d{1,2})?';
const toNum = (s) => Number(String(s).replace(/,/g, ''));

/** One-time passwords must never leave the box, not even to be classified. */
export function looksLikeOtp(text) {
  const code = /\b\d{4,8}\b\s+(?:is|as)\b[^.]{0,40}\b(?:otp|code|password|pin)\b/i;
  const code2 = /\b(?:otp|one[- ]?time (?:password|passcode)|verification code|passcode)\b[^.\d]{0,30}\b\d{4,8}\b/i;
  if (code.test(text) || code2.test(text)) return true;
  const mentions = /\b(?:otp|one[- ]?time (?:password|passcode)|verification code)\b/i.test(text);
  const done = /\b(?:debited|credited|spent|paid|sent|received|withdrawn|deducted)\b/i.test(text);
  return mentions && !done;
}

/** Strip what the model does not need: balances, account, card, phone and reference numbers, links. */
export function redact(text) {
  return String(text)
    .slice(0, 1000)
    .replace(/https?:\/\/\S+|\b(?:www\.)\S+/gi, '[link]')
    .replace(new RegExp(`\\b(?:avl|avail(?:able)?|clear|closing|total)?\\.?\\s*(?:bal(?:ance)?|lmt|limit)\\.?\\s*(?:is|:|-)?\\s*${CUR}\\s*${NUM}`, 'gi'), ' [balance hidden]')
    .replace(new RegExp(`(${CUR}\\s*${NUM})|(\\+?\\d[\\d -]{4,}\\d)`, 'gi'), (m, money) => money || '[number]')
    .replace(/\b(a\/c|ac|acct?|account|card)\b(\s*(?:no\.?|ending|with)?\s*)[x*]*\d{2,}/gi, '$1$2[hidden]')
    .replace(/[x*]{2,}\d{2,}/gi, '[hidden]')
    .replace(/\s+/g, ' ')
    .trim();
}

export function refTail(text) {
  const m = String(text).match(/\b(?:ref(?:erence)?|upi|utr|txn|rrn)\b[^\d]{0,14}(\d{9,})/i);
  return m ? m[1].slice(-6) : null;
}

export function amountsIn(text) {
  const out = new Set();
  for (const m of asciiDigits(text).matchAll(/\d[\d,]*(?:\.\d{1,2})?/g)) out.add(toNum(m[0]));
  return out;
}

/** Works without a model. Used to check the model, and as the fallback when it is down. */
export function quickParse(text) {
  const t = redact(text);
  const m = t.match(new RegExp(`${CUR}\\s*(${NUM})`, 'i'));
  if (!m) return null;
  const debit = t.search(/\b(?:debited|spent|paid|sent|withdrawn|deducted|purchase|debit)\b/i);
  const credit = t.search(/\b(?:credited|received|refund(?:ed)?|deposited|credit)\b/i);
  if (debit < 0 && credit < 0) return null;
  // "debited from you ... X credited": the first verb is about the user's own account.
  const direction = debit >= 0 && (credit < 0 || debit < credit) ? 'out' : 'in';
  const who = t.match(/\b(?:to|at|towards|from|by)\s+(?:vpa\s+)?([a-z][\w&.' -]{1,30}?)(?=@|\s+(?:on|via|ref|upi|using|dated|for|not|avl)\b|[.;,(]|$)/i);
  const merchant = who && !/^(?:a\/c|ac|acct|account|your|card|vpa|upi)\b/i.test(who[1]) ? shopName(who[1]) : '';
  return { direction, amount: toNum(m[1]), merchant, category: 'other' };
}

/** Fallback for when Prism cannot be reached: wording that means no money has moved. */
export const notCompleted = (t) => /\b(?:failed|declined|unsuccessful|not (?:been )?(?:debited|processed)|(?:is|are|amount) due|due (?:on|date|by)|will be (?:auto-?)?debited|request(?:ed|s|ing)?|offer|cashback|pay now|reminder)\b/i.test(t);

export function cleanName(s) {
  return String(s || '').replace(/[\p{C}<>{}[\]`]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
}

/** "APOLLO PHARMACY PVT LTD" -> "Apollo Pharmacy", so that it is said as words. Initials such as IRCTC stay. */
export function shopName(s) {
  return cleanName(s)
    .replace(/\b(?:pvt|private|ltd|limited|llp)\b\.?/gi, '')
    .replace(/\b[A-Z][A-Z]{3,}\b/g, (w) => (/[AEIOU]/.test(w.slice(1)) ? w[0] + w.slice(1).toLowerCase() : w))
    .replace(/\s+/g, ' ').trim()
    .replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}

export function validAmount(n) {
  const v = Math.round(Number(n) * 100) / 100;
  return Number.isFinite(v) && v > 0 && v <= 1e7 ? v : null;
}

export function totals(entries, now) {
  const today = dayKey(now);
  const weekAgo = now - 7 * DAY;
  const month = today.slice(0, 7);
  const out = entries.filter((e) => e.direction === 'out');
  const sum = (l) => Math.round(l.reduce((s, e) => s + e.amount, 0) * 100) / 100;
  return {
    today: sum(out.filter((e) => dayKey(e.ts) === today)),
    week: sum(out.filter((e) => e.ts > weekAgo)),
    month: sum(out.filter((e) => dayKey(e.ts).startsWith(month))),
    kept: sum(entries.filter((e) => e.direction === 'kept')),
  };
}

export function habit(entries, category, now) {
  const l = entries.filter((e) => e.direction === 'out' && e.category === category && e.ts > now - 7 * DAY);
  return { count: l.length, amount: Math.round(l.reduce((s, e) => s + e.amount, 0) * 100) / 100 };
}

/** What a price means against today's limit and the goal. */
export function affordability(price, cfg, t) {
  const left = Math.round((cfg.limit - t.today) * 100) / 100;
  const goalLeft = Math.max(0, cfg.goalAmount - t.kept);
  return {
    leftToday: left,
    fitsToday: price <= left,
    daysOfLimit: Math.max(1, Math.round(price / cfg.limit)),
    goalPercent: cfg.goalAmount ? Math.round((price / cfg.goalAmount) * 100) : 0,
    goalLeft,
  };
}

/** Prism says how needed it was. This decides how loud the box gets. A real need is never shouted, even over the limit. */
export function volume(needP, overLimit, direction = 'out') {
  if (direction !== 'out') return { level: 1, gain: 0.8 };
  let level = needP >= 0.65 ? 0 : needP >= 0.4 ? 1 : 2;
  if (overLimit && level > 0) level += 1;
  return { level, gain: [0.35, 0.7, 1.15, 1.7][level] };
}

const ZEROS = [0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66];
export function asciiDigits(s) {
  return String(s).replace(/\p{Nd}/gu, (c) => {
    const p = c.codePointAt(0);
    const z = ZEROS.find((b) => p >= b && p <= b + 9);
    return z === undefined ? c : String(p - z);
  });
}

/** True only if every number in the model's line is one we gave it. */
export function numbersAreOurs(line, allowed) {
  const ok = new Set([...allowed].map((n) => Math.round(n * 100) / 100));
  for (const n of amountsIn(line)) if (!ok.has(n)) return false;
  return true;
}

export function tidyLine(s, max = 220) {
  const t = String(s || '').replace(/[*_#`"“”]/g, '').replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(...['.', '!', '?', '।'].map((c) => cut.lastIndexOf(c)));
  return end > 40 ? cut.slice(0, end + 1) : '';
}
