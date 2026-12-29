import { DurableObject } from 'cloudflare:workers';
import { judge, moodFor, parseMessage, quip, spendFacts, understand } from './brain.js';
import { LANGS, PERSONAS, fixedLine, isLang, isPersona, voiceFor } from './lang.js';
import { affordability, habit, inr, looksLikeOtp, redact, refTail, shopName, cleanName, totals, validAmount, volume } from './money.js';
import { Sarvam } from './sarvam.js';

const KEEP_DAYS = 45;
const MAX_LANGS = 3;
const DAILY_CAP = 150;
const CONSENT = {
  'hi-IN': 'मैं इस साउंडबॉक्स को अपनी आवाज़ इस्तेमाल करने की इजाज़त देती हूँ या देता हूँ, ताकि यह मेरे परिवार को फ़िज़ूल खर्च पर टोक सके।',
  'en-IN': 'I give this soundbox permission to use my voice, so that it can tell off my family when they waste money.',
};
const CONSENT_WORDS = { 'hi-IN': ['साउंड|sound', 'आवाज|आवाज़|awaaz', 'इजाज|इजाज़|permission'], 'en-IN': ['soundbox|sound box', 'permission', 'voice'] };

const fail = (status, error) => Object.assign(new Error(error), { http: status });

export class Box extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ai = new Sarvam(env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS entries (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, direction TEXT, amount REAL,
      merchant TEXT, category TEXT, source TEXT, note TEXT, ref TEXT, line TEXT, need REAL, regret TEXT, level INTEGER)`);
    ctx.blockConcurrencyWhile(async () => { this.cfg = await ctx.storage.get('cfg'); });
  }

  async create({ lang, persona }) {
    const token = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    this.cfg = {
      key: token(), hook: token(),
      lang: isLang(lang) ? lang : 'hi-IN',
      persona: isPersona(persona) ? persona : 'mummy',
      limit: 500, goal: '', goalAmount: 0, voiceId: null, voiceLang: null,
    };
    await this.#save();
    return { key: this.cfg.key };
  }

  async #save() {
    await this.ctx.storage.put('cfg', this.cfg);
    await this.ctx.storage.setAlarm(Date.now() + KEEP_DAYS * 864e5);
  }

  async alarm() { await this.#wipe(); }

  async #wipe() {
    if (this.cfg?.voiceId) await this.ai.cloneDelete(this.cfg.voiceId).catch((e) => console.warn('clone delete', e.message));
    for (const ws of this.ctx.getWebSockets()) ws.close(4004, 'erased');
    this.cfg = undefined;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  // ---------- requests ----------

  async fetch(req) {
    const { pathname } = new URL(req.url);
    try {
      if (!this.cfg) throw fail(404, 'This box does not exist any more.');
      if (pathname === '/ws') return this.#socket();
      if (pathname.startsWith('/hook/')) return await this.#hook(req, pathname.slice(6));
      if (req.headers.get('x-box-key') !== this.cfg.key) throw fail(403, 'Only the owner of this box can do that.');
      return Response.json((await this.#owner(req, pathname)) ?? { ok: true });
    } catch (e) {
      if (!e.http) console.error(pathname, e.message);
      const busy = e.status === 402 || e.status === 503 ? 'The box has run out of voice credits.' : 'The box could not reach Sarvam. Try again.';
      return Response.json({ error: e.http ? e.message : busy }, { status: e.http || 502 });
    }
  }

  async #owner(req, path) {
    if (path === '/settings') return this.#settings(await req.json());
    if (path === '/wipe') return this.#wipe();
    if (path === '/undo') return this.#undo();
    await this.#spendBudget();
    if (path === '/hello') return this.#hello();
    if (path === '/sms') return this.#sms(String((await req.json()).text || ''), 'sms');
    if (path === '/text') return this.#act(String((await req.json()).text || '').slice(0, 300), []);
    if (path === '/voice') return this.#voice(await this.#file(req, 'audio/', 3e6));
    if (path === '/bill') return { job: await this.ai.billStart(await this.#file(req, '', 6e6)) };
    if (path.startsWith('/bill/')) return this.#billPoll(path.slice(6));
    if (path === '/cart') return this.#cart(await this.#file(req, 'image/', 4e6));
    if (path === '/decide') return this.#decideCart(await req.json());
    if (path === '/clone') return this.#clone(req);
    if (path === '/unclone') return this.#unclone();
    throw fail(404, 'Not found.');
  }

  async #file(req, type, max) {
    const f = (await req.formData()).get('file');
    if (!f || typeof f === 'string' || !f.size) throw fail(400, 'No file arrived.');
    if (f.size > max) throw fail(413, 'That file is too big.');
    if (!f.type.startsWith(type)) throw fail(415, 'That kind of file will not work here.');
    return f;
  }

  async #spendBudget() {
    const day = new Date().toISOString().slice(0, 10);
    const used = (await this.ctx.storage.get('used')) || {};
    const n = used.day === day ? used.n + 1 : 1;
    if (n > DAILY_CAP) throw fail(429, 'This box has talked enough for today. Try tomorrow.');
    await this.ctx.storage.put('used', { day, n });
  }

  // ---------- live connections ----------

  #socket() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, raw) {
    if (!this.cfg || typeof raw !== 'string' || raw.length > 500) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t !== 'hello') return;
    ws.serializeAttachment({ owner: m.key === this.cfg.key, lang: isLang(m.lang) ? m.lang : null });
    ws.send(JSON.stringify(this.#state(m.key === this.cfg.key)));
    this.#broadcastState();
  }

  webSocketClose() { if (this.cfg) this.#broadcastState(); }

  #clients() {
    return this.ctx.getWebSockets().map((ws) => ({ ws, at: ws.deserializeAttachment() })).filter((c) => c.at);
  }

  #send(fn) {
    for (const { ws, at } of this.#clients()) {
      const m = fn(at);
      if (m) try { ws.send(JSON.stringify(m)); } catch { /* closing */ }
    }
  }

  #entries() { return this.sql.exec('SELECT * FROM entries ORDER BY id DESC LIMIT 1000').toArray(); }

  /** Listening boxes learn the totals for the meter. Only the owner sees the ledger. */
  #state(owner) {
    const c = this.cfg;
    const entries = this.#entries();
    const s = { t: 'state', owner, lang: c.lang, persona: c.persona, limit: c.limit, today: totals(entries, Date.now()).today };
    if (!owner) return s;
    return {
      ...s, goal: c.goal, goalAmount: c.goalAmount, hook: c.hook, cloned: !!c.voiceId, consent: CONSENT,
      totals: totals(entries, Date.now()), entries: entries.slice(0, 60).map(({ ref, ...e }) => e),
      listeners: this.#clients().filter((x) => !x.at.owner).length,
    };
  }

  #broadcastState() { this.#send((at) => this.#state(at.owner)); }
  #step(name, detail, ms) { this.#send((at) => at.owner && { t: 'step', name, detail, ms }); }

  async #timed(name, p, describe) {
    const t = Date.now();
    const r = await p;
    this.#step(name, describe(r), Date.now() - t);
    return r;
  }

  // ---------- things that happen to money ----------

  async #hook(req, secret) {
    if (secret !== this.cfg.hook) throw fail(403, 'Wrong link.');
    await this.#spendBudget();
    let text = (await req.text()).slice(0, 4000);
    if ((req.headers.get('content-type') || '').includes('form-urlencoded')) {
      const p = new URLSearchParams(text);
      text = p.get('text') || p.get('message') || p.get('body') || text;
    } else if (text.trimStart().startsWith('{')) {
      try { const j = JSON.parse(text); text = String(j.text || j.message || j.body || ''); } catch { /* plain text that starts with a brace */ }
    }
    // Answer the phone at once; think and speak afterwards.
    this.ctx.waitUntil(this.#sms(text, 'auto').catch((e) => console.warn('hook', e.message)));
    return Response.json({ ok: true }, { status: 202 });
  }

  async #sms(raw, source) {
    if (!raw.trim()) throw fail(400, 'Paste a message first.');
    if (looksLikeOtp(raw)) {
      this.#step('Guard', 'One-time password. Nothing was sent anywhere.', 0);
      return { ignored: 'otp' };
    }
    const text = redact(raw);
    this.#step('Guard', text, 0);
    const p = await this.#timed('Sarvam 105B + Prism', parseMessage(this.ai, text), (r) => (r ? `${r.direction} · ${inr(r.amount)} · ${r.merchant || 'unknown'} · ${r.category}` : 'no money moved'));
    if (!p) return { ignored: 'not a payment' };
    const ref = refTail(raw);
    if (source === 'auto' && this.#isRepeat(p, ref)) return { ignored: 'repeat' };
    return this.#record({ ...p, ref, source });
  }

  /** The bank's SMS and the UPI app's notification are the same payment. */
  #isRepeat(p, ref) {
    const last = this.#entries().find((e) => e.source === 'auto' && e.amount === p.amount && e.direction === p.direction && Date.now() - e.ts < 150e3);
    return !!last && !(ref && last.ref && ref !== last.ref);
  }

  async #voice(file) {
    // Names to listen for. Saaras refuses a list with duplicates in it.
    const names = ['UPI', 'Swiggy', 'Zomato', 'Blinkit', 'Zepto', ...this.#entries().map((e) => e.merchant).filter(Boolean)];
    const known = [...new Map(names.map((n) => [n.toLowerCase(), n])).values()].slice(0, 35);
    const h = await this.#timed('Saaras v4', this.ai.hear(file, known, this.cfg.lang), (r) => `${r.lang || ''} “${r.text}”`);
    if (!h.text.trim()) throw fail(422, 'I could not hear anything. Hold the button and speak.');
    return { heard: h.text, ...(await this.#act(h.text)) };
  }

  async #act(text) {
    if (!text.trim()) throw fail(400, 'Say something first.');
    const u = await this.#timed('Sarvam 105B', understand(this.ai, text, this.cfg), (r) => (r.tool ? `${r.tool} ${JSON.stringify(r.args)}` : 'replied'));
    const a = u.args || {};
    const amount = validAmount(a.amount ?? a.price);
    const needs = ['log_spend', 'log_income', 'check_before_buying', 'resisted', 'set_goal', 'set_daily_limit'];
    if (needs.includes(u.tool) && !amount) throw fail(422, 'How much? Say it again with the amount.');
    switch (u.tool) {
      case 'log_spend': return this.#record({ direction: 'out', amount, merchant: shopName(a.merchant), category: a.category || 'other', source: 'voice' });
      case 'log_income': return this.#record({ direction: 'in', amount, merchant: shopName(a.from), category: 'other', source: 'voice' });
      case 'resisted': return this.#record({ direction: 'kept', amount, merchant: shopName(a.item), category: 'other', source: 'voice' });
      case 'check_before_buying': return this.#check(cleanName(a.item), amount);
      case 'set_goal': return this.#settings({ goal: a.goal, goalAmount: amount });
      case 'set_daily_limit': return this.#settings({ limit: amount });
      case 'undo_last': return this.#undo();
      case 'get_summary': return this.#summary();
      default:
        if (u.reply) await this.#shout({ text: u.reply, gain: 0.8, level: 1 });
        return { said: u.reply };
    }
  }

  async #record(e) {
    e = { ts: Date.now(), note: '', ref: null, ...e };
    const id = this.sql.exec(
      'INSERT INTO entries (ts, direction, amount, merchant, category, source, note, ref) VALUES (?,?,?,?,?,?,?,?) RETURNING id',
      e.ts, e.direction, e.amount, e.merchant, e.category, e.source, e.note, e.ref,
    ).one().id;
    await this.ctx.storage.setAlarm(Date.now() + KEEP_DAYS * 864e5);
    this.#broadcastState();
    // Ring and show the amount now, like a shop's box. The words follow when they are ready.
    this.#send(() => ({ t: 'ding', direction: e.direction, amount: e.amount, merchant: e.merchant }));

    const all = this.#entries();
    const t = totals(all, e.ts);
    const over = e.direction === 'out' && t.today > this.cfg.limit;
    const h = habit(all, e.category, e.ts);
    const facts = spendFacts(e, this.cfg, t, h);
    const j = e.direction === 'out'
      ? await this.#timed('Prism', judge(this.ai, facts), (r) => `${Math.round(r.need * 100)}% need · regret ${r.regretLabel || r.regret}`)
      : { need: null, regret: 0, regretLabel: '' };
    const vol = volume(j.need, over, e.direction);
    const write = this.#writer({ facts: spendFacts(e, this.cfg, t, h, vol.level === 0), mood: moodFor(e, j, vol, over), allowed: [e.amount] });
    const line = await write();
    this.sql.exec('UPDATE entries SET line=?, need=?, regret=?, level=? WHERE id=?', line, j.need, j.regretLabel, vol.level, id);
    this.#broadcastState();
    await this.#shout({ direction: e.direction, amount: e.amount, merchant: e.merchant, text: line, write, rang: true, ...vol });
    return { id };
  }

  async #check(item, price, extra = {}) {
    const t = totals(this.#entries(), Date.now());
    const a = affordability(price, this.cfg, t);
    const about = [
      `They are about to buy: ${item || 'something'} for ${inr(price)}. They have NOT bought it yet.`,
      a.fitsToday ? 'It fits in what is left of today\'s limit.' : 'It does not fit in what is left of today\'s limit.',
      !a.fitsToday && a.daysOfLimit > 1 ? `It equals ${a.daysOfLimit} full days of their daily limit.` : '',
    ].filter(Boolean).join(' ');
    const j = await this.#timed('Prism', judge(this.ai, about), (r) => `${Math.round(r.need * 100)}% need · regret ${r.regretLabel || r.regret}`);
    const facts = this.cfg.goal && j.need <= 0.65 ? `${about} That money could go towards their goal instead: ${this.cfg.goal}.` : about;
    const mood = j.need > 0.65 ? 'Reassuring: this is needed, they may buy it.' : a.fitsToday ? 'Tempted to allow it, but ask them to sleep on it.' : 'Stop them, now, before they pay. Say how many days of their limit it eats, if given; that number is allowed. Never make the price sound small.';
    const write = this.#writer({ facts, mood, allowed: [price, a.daysOfLimit] });
    const line = await write();
    const level = j.need > 0.65 ? 0 : a.fitsToday ? 1 : 2;
    await this.#shout({ direction: 'ask', amount: price, merchant: item, text: line || inr(price), write, level, gain: [0.5, 0.8, 1.2][level] });
    return { ask: { item, price, need: j.need, regret: j.regretLabel, ...a, line, ...extra } };
  }

  async #decideCart({ item, price, bought }) {
    const amount = validAmount(price);
    if (!amount) throw fail(400, 'That price does not look right.');
    return this.#record({ direction: bought ? 'out' : 'kept', amount, merchant: cleanName(item), category: 'shopping', source: 'cart' });
  }

  async #cart(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const r = await this.#timed('Token Factory · Gemma 4', this.ai.cart(`data:${file.type};base64,${btoa(bin)}`), (x) => `${x.item} · ${inr(x.price)}`);
    const price = validAmount(r.price);
    if (!price) throw fail(422, 'I could not find a price in that picture.');
    return this.#check(cleanName(r.item), price);
  }

  async #billPoll(job) {
    if (!/^[\w-]{6,80}$/.test(job)) throw fail(400, 'Bad job.');
    const p = await this.ai.billPoll(job);
    if (!p.done) return { waiting: true };
    const amount = validAmount(p.result?.total);
    if (!amount) throw fail(422, 'I could not read a total on that bill.');
    this.#step('Document AI', `${p.result.merchant || 'bill'} · ${inr(amount)}`, 0);
    return this.#record({ direction: 'out', amount, merchant: shopName(p.result.merchant), category: 'other', note: cleanName(p.result.items), source: 'bill' });
  }

  async #summary() {
    const t = totals(this.#entries(), Date.now());
    const facts = `Today they spent ${inr(t.today)} against a limit of ${inr(this.cfg.limit)}. In seven days, ${inr(t.week)}. Money they resisted spending so far: ${inr(t.kept)}.${this.cfg.goal ? ` Goal: ${this.cfg.goal}.` : ''}`;
    const write = this.#writer({ facts, mood: t.today > this.cfg.limit ? 'Disappointed.' : 'Pleased.', allowed: [] });
    const line = await write();
    await this.#shout({ direction: 'out', amount: t.today, merchant: '', text: line, write, level: 1, gain: 0.8 });
    return {};
  }

  async #undo() {
    this.sql.exec('DELETE FROM entries WHERE id = (SELECT MAX(id) FROM entries)');
    this.#broadcastState();
  }

  async #settings(s) {
    const c = this.cfg;
    if (isLang(s.lang)) c.lang = s.lang;
    if (isPersona(s.persona)) c.persona = s.persona;
    if (s.limit !== undefined) c.limit = validAmount(s.limit) || c.limit;
    if (s.goal !== undefined) c.goal = cleanName(s.goal);
    if (s.goalAmount !== undefined) c.goalAmount = validAmount(s.goalAmount) || 0;
    await this.#save();
    this.#broadcastState();
  }

  // ---------- speaking ----------

  async #hello() { await this.#shout({ hello: true, level: 1, gain: 0.8 }); }

  /** The same facts and mood, written fresh in whichever language is asked for. */
  #writer({ facts, mood, allowed }) {
    return (lang = this.cfg.lang) => this.#timed('Sarvam 105B', quip(this.ai, { facts, cfg: { ...this.cfg, lang }, mood, allowed }), (r) => r || 'kept to the facts');
  }

  /** Work out the words for each language in the room, make the audio, and send each box its own. */
  async #shout(s) {
    const { lang, persona, voiceId } = this.cfg;
    const others = [...new Set(this.#clients().map((c) => c.at.lang).filter((l) => l && l !== lang))].slice(0, MAX_LANGS - 1);
    const made = await Promise.all([lang, ...others].map(async (l) => {
      let line = s.text || '';
      if (line && l !== lang) {
        // 105B writes straight into the other language. A translated joke can change its meaning, so that is only the backup.
        line = (s.write && (await s.write(l)))
          || (await this.#timed('Sarvam Translate', this.ai.translate(line, lang, l), (r) => `${LANGS[l].name}: ${r}`).catch(() => ''));
      }
      const fixed = s.hello ? LANGS[l].hello : ['out', 'in', 'kept'].includes(s.direction) ? fixedLine(l, s.direction, s.amount, s.merchant) : '';
      const text = `${fixed} ${line}`.trim();
      if (!text) return null;
      let sound = null;
      try {
        sound = voiceId
          ? await this.#timed('Voice clone', this.ai.cloneSpeak(text, voiceId, l), () => LANGS[l].name)
          : await this.#timed('Bulbul v4', this.ai.speak({ text, lang: l, speaker: voiceFor(l, persona), pace: persona === 'commentator' ? 1.1 : 1 }), () => `${LANGS[l].name} · ${voiceFor(l, persona)}`);
      } catch (e) {
        console.error('speak', e.message);
        this.#step('Voice', 'could not speak, showing the words instead', 0);
      }
      return [l, { text, ...sound }];
    }));
    const by = Object.fromEntries(made.filter(Boolean));
    const { text, write, ...rest } = s;
    this.#send((at) => {
      const mine = by[at.lang] || by[lang];
      return mine && { t: 'shout', ...rest, ...mine };
    });
  }

  // ---------- a real family voice, with spoken consent ----------

  async #clone(req) {
    const form = await req.formData();
    const f = form.get('file');
    const l = form.get('lang') === 'en-IN' ? 'en-IN' : 'hi-IN';
    if (!f || typeof f === 'string' || f.size > 4e6) throw fail(400, 'No recording arrived.');
    // The recording is the consent: the speaker has to read the permission sentence, and Saaras checks it.
    const { text } = await this.#timed('Saaras v4', this.ai.hear(f, ['soundbox']), (r) => `“${r.text}”`);
    const ok = CONSENT_WORDS[l].every((alts) => alts.split('|').some((w) => text.toLowerCase().normalize('NFC').includes(w.normalize('NFC'))));
    if (!ok) throw fail(422, 'The permission sentence has to be read out in full, by the person whose voice it is.');
    const old = this.cfg.voiceId;
    this.cfg.voiceId = await this.#timed('Voice clone', this.ai.cloneCreate(f, 'ulta-soundbox', l), () => 'voice saved');
    if (old) await this.ai.cloneDelete(old).catch(() => {});
    await this.#save();
    this.#broadcastState();
    await this.#hello();
  }

  async #unclone() {
    if (this.cfg.voiceId) await this.ai.cloneDelete(this.cfg.voiceId);
    this.cfg.voiceId = null;
    await this.#save();
    this.#broadcastState();
  }
}

/** Keeps a public demo from emptying the API credits. */
export class Meter extends DurableObject {
  async take(who, cap) {
    const day = new Date().toISOString().slice(0, 10);
    if ((await this.ctx.storage.get('day')) !== day) {
      await this.ctx.storage.deleteAll();
      await this.ctx.storage.put('day', day);
    }
    const n = ((await this.ctx.storage.get(who)) || 0) + 1;
    if (n > cap) return false;
    await this.ctx.storage.put(who, n);
    return true;
  }
}
