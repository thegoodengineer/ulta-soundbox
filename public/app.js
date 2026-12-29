import { announce, record, unlock } from './sound.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const inr = (n) => '₹' + n.toLocaleString('en-IN');

const LANGS = { 'hi-IN': ['हिन्दी', 'Devanagari'], 'en-IN': ['English'], 'bn-IN': ['বাংলা', 'Bangla'], 'ta-IN': ['தமிழ்', 'Tamil'], 'te-IN': ['తెలుగు', 'Telugu'], 'kn-IN': ['ಕನ್ನಡ', 'Kannada'], 'ml-IN': ['മലയാളം', 'Malayalam'], 'mr-IN': ['मराठी', 'Devanagari'], 'gu-IN': ['ગુજરાતી', 'Gujarati'], 'pa-IN': ['ਪੰਜਾਬੀ', 'Gurmukhi'], 'od-IN': ['ଓଡ଼ିଆ', 'Odia'] };
const PERSONAS = { mummy: 'Mummy', commentator: 'Cricket commentator', news: 'Breaking news', suspense: 'Crime show' };
const SAMPLES = [
  ['Swiggy, late at night', 'Rs.349.00 debited from A/c XX4821 on 29-12-26 to VPA swiggy@axisbank. UPI Ref 636412345678. Avl Bal Rs.12,840.55'],
  ['Medicines', 'INR 480.00 spent on your Card XX9034 at APOLLO PHARMACY on 29-12-26. Avl Lmt INR 61,200.00'],
  ['Salary', 'INR 52,000.00 credited to A/c XX4821 on 29-12-26 by NEFT from ACME TECH PVT LTD. Avl Bal INR 64,840.55'],
  ['A one-time password (watch it refuse)', '482913 is your OTP for a transaction of Rs.2,499 at MYNTRA. Do not share it with anyone.'],
];

const params = new URLSearchParams(location.search);
const solo = params.get('mode') === 'box';
const saved = JSON.parse(localStorage.getItem('ulta') || 'null');
let box = params.get('b') ? { id: params.get('b'), key: saved?.id === params.get('b') ? saved.key : '' } : saved;
let state = null, ws, on = false, retry = 0, speaking = false, shown = null;

// ---------- the box's face ----------

const SEGS = { a: '4,0 26,0 22,5 8,5', b: '28,2 28,24 25,27 23,22 23,7', c: '28,30 28,52 23,47 23,32 25,28', d: '4,54 26,54 22,49 8,49', e: '2,30 5,28 7,32 7,47 2,52', f: '2,2 7,7 7,22 5,27 2,24', g: '6,27 9,24.5 21,24.5 24,27 21,29.5 9,29.5' };
const LIT = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abfgcd'];

function display(n, label) {
  const digits = String(Math.round(n)).slice(-7).padStart(5, ' ');
  $('seg').innerHTML = [...digits].map((d) => `<svg viewBox="0 0 30 54">${Object.entries(SEGS).map(([k, p]) => `<polygon class="${d !== ' ' && LIT[d].includes(k) ? 'lit' : 'dim'}" points="${p}"/>`).join('')}</svg>`).join('');
  $('seg').setAttribute('aria-label', `${n} rupees`);
  $('display-label').textContent = label;
}

function idle() {
  if (speaking) return;
  if (!on) return display(0, 'off');
  if (state) display(state.today, 'spent today');
}

function meter() {
  const part = state ? state.today / state.limit : 0;
  const lit = part > 0 ? Math.max(1, Math.min(12, Math.round(part * 9))) : 0;
  $('meter').innerHTML = Array.from({ length: 12 }, (_, i) => `<i class="${i < lit ? 'on' : ''} ${i >= 9 ? 'hot' : i >= 6 ? 'mid' : ''}"></i>`).join('');
  if (state) $('meter').setAttribute('aria-label', `${inr(state.today)} spent of a ${inr(state.limit)} daily limit`);
}

function qr() {
  if (!box) { $('qr').innerHTML = '<span class="flip">₹</span>'; $('standee-text').textContent = 'For money going out'; return; }
  const q = qrcode(0, 'M');
  q.addData(listenLink(state?.lang)); q.make();
  $('qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  $('standee-text').textContent = 'Scan to put this box on an old phone';
}
const listenLink = (lang) => `${location.origin}/?b=${box.id}&mode=box${lang ? `&l=${lang}` : ''}`;

function font(lang) {
  const f = LANGS[lang]?.[1];
  if (!f || f === 'Devanagari' || document.querySelector(`[data-font="${f}"]`)) return;
  const l = el('link', { rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?family=Anek+${f}:wdth,wght@75..125,400..800&display=swap` });
  l.dataset.font = f;
  document.head.append(l);
}

const LABEL = { out: 'gone', in: 'came in', kept: 'kept!', ask: 'wait…' };
const show = (m) => display(m.amount, m.merchant && m.direction !== 'ask' ? `${LABEL[m.direction]} · ${m.merchant}` : LABEL[m.direction]);
let waiting = 0;

/** The amount and the chime, straight away. The display holds until the words arrive. */
function ding(m) {
  announce({ ding: true, direction: m.direction }, {
    onStart() { speaking = true; show(m); $('caption').textContent = ''; },
    onLevel() {},
    onEnd() { clearTimeout(waiting); waiting = setTimeout(() => { speaking = false; idle(); }, 15000); },
  });
}

function shout(m) {
  announce(m, {
    onStart() {
      clearTimeout(waiting);
      speaking = true;
      $('box').dataset.level = m.level ?? 1;
      $('box').classList.add('speaking');
      if (m.amount) show(m);
      $('caption').textContent = m.text;
    },
    onLevel: (v) => $('box').style.setProperty('--amp', Math.min(1, v * 1.4).toFixed(2)),
    onEnd() {
      speaking = false;
      $('box').classList.remove('speaking');
      if (solo) $('caption').textContent = '';
      idle();
    },
  });
}

// ---------- connection ----------

function connect() {
  ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/box/${box.id}/ws`);
  ws.onopen = () => {
    retry = 0;
    ws.send(JSON.stringify({ t: 'hello', key: box.key, lang: params.get('l') || null }));
  };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'state') { state = m; render(); }
    if (m.t === 'step') step(m);
    if (m.t === 'ding') ding(m);
    if (m.t === 'shout') shout(m);
  };
  ws.onclose = (e) => {
    if (e.code === 4004) return forget();
    if (on) setTimeout(connect, Math.min(15000, 600 * 2 ** retry++));
  };
}

async function call(path, body) {
  const form = body instanceof FormData;
  const res = await fetch(`/api/box/${box.id}${path}`, {
    method: 'POST',
    headers: { 'x-box-key': box.key, ...(form ? {} : { 'content-type': 'application/json' }) },
    body: form ? body : JSON.stringify(body || {}),
  });
  const j = await res.json().catch(() => ({ error: 'The box did not answer. Try again.' }));
  if (!res.ok) throw Object.assign(new Error(j.error || 'The box did not answer. Try again.'), { status: res.status });
  return j;
}

function forget() { localStorage.removeItem('ulta'); location.href = '/'; }
const say = (t = '') => { $('status').textContent = t; };

/** Run one request with the slip cleared, a message while it works, and errors in plain sight. */
async function act(working, fn) {
  $('steps').replaceChildren(); $('slip').hidden = true; $('ask').hidden = true;
  say(working);
  try {
    const r = await fn();
    if (r?.ignored === 'otp') say('That is a one-time password. The box threw it away.');
    else if (r?.ignored) say('That does not look like a payment, so nothing was written down.');
    else say(r?.heard ? `Heard: “${r.heard}”` : '');
    if (r?.ask) ask(r.ask);
    return r;
  } catch (e) {
    say(e.message);
  }
}

function step({ name, detail, ms }) {
  $('slip').hidden = false;
  $('steps').append(el('li', {}, el('b', { textContent: name }), el('small', { textContent: ms ? `${(ms / 1000).toFixed(1)} s` : '' }), el('span', { textContent: detail })));
}

function ask(a) {
  const days = !a.fitsToday && a.daysOfLimit > 1 ? `${a.daysOfLimit} days of your limit. ` : '';
  const goal = state.goal && a.goalPercent ? `${a.goalPercent}% of ${state.goal}. ` : '';
  const decide = (bought) => act('', () => call('/decide', { item: a.item, price: a.price, bought }));
  $('ask').replaceChildren(
    el('h3', { textContent: `${(a.item || 'That').replace(/^./u, (c) => c.toUpperCase())} for ${inr(a.price)}?` }),
    el('p', { textContent: `${days}${goal}Prism gives it a ${Math.round(a.need * 100)}% chance of being a need.` }),
    el('div', {}, el('button', { className: 'yes', textContent: 'I will skip it', onclick: () => decide(false) }), el('button', { textContent: 'I bought it', onclick: () => decide(true) })),
  );
  $('ask').hidden = false;
}

// ---------- the khata ----------

function render() {
  meter(); idle(); font(state.lang); font(params.get('l'));
  if (!state.owner) return;
  $('lang').value = state.lang;
  $('intro').hidden = true; $('khata').hidden = !on;
  const t = state.totals;
  $('sums').textContent = `Today ${inr(t.today)} of ${inr(state.limit)} · 7 days ${inr(t.week)}`;
  $('goal').hidden = !state.goalAmount;
  if (state.goalAmount) $('goal').replaceChildren(
    el('span', { textContent: `${state.goal || 'Goal'}: ${inr(t.kept)} kept of ${inr(state.goalAmount)}` }),
    el('progress', { max: state.goalAmount, value: t.kept, ariaLabel: 'Progress to goal' }),
  );
  $('undo').hidden = !state.entries.length;
  $('ledger').replaceChildren(...(state.entries.length ? state.entries.map(row) : [el('li', { className: 'empty', textContent: 'Nothing yet. Tap a sample message above and turn your sound up.' })]));
  const f = $('limits');
  const key = `${state.limit}|${state.goal}|${state.goalAmount}`;
  if (key !== shown) { f.limit.value = state.limit; f.goal.value = state.goal; f.goalAmount.value = state.goalAmount || ''; shown = key; }
  document.querySelectorAll('#personas input').forEach((i) => { i.checked = i.value === state.persona; });
  $('hook').textContent = `${location.origin}/hook/${box.id}/${state.hook}`;
  $('consent').textContent = state.consent[$('clone-lang').value];
  $('unclone').hidden = !state.cloned;
  if (qr.lang !== state.lang) { qr.lang = state.lang; qr(); }
}

const LOUD = ['whispered', 'said', 'loud', 'shouted'];
function row(e) {
  const d = new Date(e.ts);
  const li = el('li', { className: e.direction },
    el('time', { dateTime: d.toISOString() }, d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), el('br'), d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: false })),
    el('b', { textContent: e.direction === 'kept' ? `Skipped ${e.merchant || 'it'}` : e.merchant || 'Unknown' }),
    el('span', { className: 'amt', textContent: `${{ out: '−', in: '+', kept: '✓ ' }[e.direction]}${inr(e.amount)}` }));
  if (e.line) li.append(el('p', { textContent: e.line }));
  if (e.need !== null && e.level !== null) li.append(el('small', { textContent: `${Math.round(e.need * 100)}% need, so ${LOUD[e.level]}` }));
  return li;
}

// ---------- switches and buttons ----------

async function switchOn() {
  await unlock();
  if (on) return owner() && act('', () => call('/hello'));
  try {
    if (!box) {
      const r = await fetch('/api/box', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang: $('lang').value }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      box = j;
      localStorage.setItem('ulta', JSON.stringify(box));
      history.replaceState(null, '', `/?b=${box.id}`);
    }
    on = true;
    document.body.classList.remove('off');
    display(0, 'hello');
    qr(); connect();
    if (owner()) {
      $('intro').hidden = true; $('khata').hidden = false;
      await new Promise((r) => { const i = setInterval(() => state && (clearInterval(i), r()), 50); });
      await call('/hello');
    } else {
      $('caption').textContent = solo ? '' : 'Listening. This box will speak when money moves.';
      $('intro').hidden = true;
    }
    navigator.wakeLock?.request('screen').catch(() => {});
  } catch (e) {
    if (e.status === 404) return forget();
    $('caption').textContent = e.message;
  }
}
const owner = () => !!box?.key;

function setup() {
  document.body.classList.toggle('solo', solo);
  const options = () => Object.entries(LANGS).map(([k, [n]]) => new Option(n, k));
  $('lang').append(...options()); $('listen-lang').append(...options());
  const guess = Object.keys(LANGS).find((l) => navigator.languages.some((n) => n !== 'en-IN' && !n.startsWith('en') && l.startsWith(n.slice(0, 2))));
  $('lang').value = guess || 'hi-IN';
  $('lang').onchange = () => { font($('lang').value); if (on) act('', async () => { await call('/settings', { lang: $('lang').value }); await call('/hello'); }); };

  $('personas').append(...Object.entries(PERSONAS).map(([v, n]) => el('label', {}, el('input', { type: 'radio', name: 'persona', value: v, onchange: () => act('', async () => { await call('/settings', { persona: v }); await call('/hello'); }) }), n)));
  $('samples').append(...SAMPLES.map(([t, s]) => el('button', { type: 'button', onclick: () => act('Reading the message…', () => call('/sms', { text: s })) }, el('b', { textContent: t }), s)));

  $('power').onclick = switchOn; $('switch-on').onclick = switchOn;
  $('undo').onclick = () => act('', () => call('/undo'));
  $('sms-form').onsubmit = (e) => { e.preventDefault(); act('Reading the message…', () => call('/sms', { text: $('sms').value })).then((r) => r && ($('sms').value = '')); };
  $('text-form').onsubmit = (e) => { e.preventDefault(); act('Thinking…', () => call('/text', { text: $('text').value })).then((r) => r && ($('text').value = '')); };
  $('limits').onsubmit = (e) => { e.preventDefault(); act('', () => call('/settings', Object.fromEntries(new FormData(e.target)))).then(() => say('Saved.')); };
  $('wipe').onclick = () => confirm('Erase this box, its khata and its voice? This cannot be undone.') && act('', () => call('/wipe')).then(forget);

  const tabs = ['sms', 'photo', 'type'];
  const pick = (t) => tabs.forEach((x) => { $(`tab-${x}`).setAttribute('aria-selected', x === t); $(`tab-${x}`).tabIndex = x === t ? 0 : -1; $(`way-${x}`).hidden = x !== t; });
  tabs.forEach((t, i) => {
    $(`tab-${t}`).onclick = () => pick(t);
    $(`tab-${t}`).onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: 2 }[e.key]; if (d) { const n = tabs[(i + d) % 3]; pick(n); $(`tab-${n}`).focus(); } };
  });
  pick('sms');

  const copy = (btn, text) => { $(btn).onclick = async () => { await navigator.clipboard.writeText(text()); $(btn).textContent = 'Copied'; setTimeout(() => { $(btn).textContent = btn === 'copy-hook' ? 'Copy' : 'Copy link'; }, 1500); }; };
  copy('copy-hook', () => $('hook').textContent);
  copy('copy-listen', () => listenLink($('listen-lang').value));

  $('cart').onchange = photo('Looking at the price…', async (f) => { const fd = new FormData(); fd.append('file', f); return call('/cart', fd); });
  $('bill').onchange = photo('Reading the bill. This takes a few seconds…', async (f) => {
    const fd = new FormData(); fd.append('file', f);
    const { job } = await call('/bill', fd);
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 2500));
      const r = await call(`/bill/${encodeURIComponent(job)}`);
      if (!r.waiting) return r;
    }
    throw new Error('The bill took too long to read. Try a clearer photo.');
  });

  talk(); clone(); qr(); meter(); idle();
  if (box) $('switch-on').textContent = 'Switch your box back on';
}

const photo = (msg, send) => async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (f) act(msg, async () => send(f.type.startsWith('image/') ? await shrink(f) : f));
};

async function shrink(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = new OffscreenCanvas(Math.round(img.width * k), Math.round(img.height * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new File([await c.convertToBlob({ type: 'image/jpeg', quality: 0.88 })], 'photo.jpg', { type: 'image/jpeg' });
}

function talk() {
  const b = $('talk');
  let rec = null, down = 0, starting = false;
  const paint = (live) => { b.setAttribute('aria-pressed', live); $('talk-label').textContent = live ? 'Listening…' : 'Hold and talk'; };
  const start = async () => {
    if (rec || starting) return;
    starting = true; down = Date.now();
    try {
      await unlock();
      rec = await record(25000);
      paint(true);
      const mine = rec;
      mine.result.then(({ file, seconds }) => {
        rec = null; paint(false);
        if (seconds < 0.5) return say('Hold the button while you speak.');
        const fd = new FormData(); fd.append('file', file);
        act('Listening back…', () => call('/voice', fd));
      }).catch(() => { rec = null; paint(false); say('That recording did not work. Try again.'); });
    } catch { say('The box needs your microphone. Allow it in the browser, or type instead.'); }
    starting = false;
  };
  // Hold to talk; a quick tap keeps it open until the next tap.
  b.onpointerdown = (e) => { e.preventDefault(); b.focus(); if (rec) { down = 0; rec.stop(); } else start(); };
  window.addEventListener('pointerup', () => { if (rec && down && Date.now() - down > 450) rec.stop(); });
  b.onkeydown = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); rec ? rec.stop() : start(); } };
}

function clone() {
  const b = $('clone');
  let rec = null;
  $('clone-lang').onchange = () => { $('consent').textContent = state.consent[$('clone-lang').value]; };
  b.onclick = async () => {
    if (rec) return rec.stop();
    try {
      await unlock();
      rec = await record(15000);
      b.textContent = 'Stop and check';
      const { file } = await rec.result;
      rec = null; b.textContent = 'Record it';
      const fd = new FormData(); fd.append('file', file); fd.append('lang', $('clone-lang').value);
      await act('Checking the permission sentence…', () => call('/clone', fd));
    } catch { rec = null; b.textContent = 'Record it'; say('The box needs your microphone for this.'); }
  };
  $('unclone').onclick = () => act('', () => call('/unclone')).then(() => say('That voice has been deleted.'));
}

setup();
