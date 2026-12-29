import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../src/money.js';
import { LANGS, PERSONAS, fixedLine, voiceFor } from '../src/lang.js';

const SWIGGY = 'Rs.349.00 debited from A/c XX4821 on 29-12-26 to VPA swiggy@axisbank. UPI Ref 636412345678. Avl Bal Rs.12,840.55. Not you? Call 18001234567';

test('one-time passwords are caught, real debits are not', () => {
  assert.ok(m.looksLikeOtp('482913 is your OTP for txn of Rs 2,499 at AMAZON. Do not share it with anyone.'));
  assert.ok(m.looksLikeOtp('OTP is 4821 to pay Rs.500'));
  assert.ok(m.looksLikeOtp('Use verification code 991823 to log in'));
  assert.ok(m.looksLikeOtp('Never share your OTP with anyone'));
  assert.ok(!m.looksLikeOtp(SWIGGY));
  assert.ok(!m.looksLikeOtp('Rs 500 debited from A/c XX12 to RAJU. Never share your OTP with anyone.'));
});

test('redaction hides account, reference, phone and balance but keeps the amount', () => {
  const r = m.redact(SWIGGY);
  for (const secret of ['4821', '636412345678', '12,840', '18001234567']) assert.ok(!r.includes(secret), `${secret} leaked: ${r}`);
  assert.match(r, /Rs\.349\.00/);
  assert.match(r, /swiggy/);
  assert.ok(!m.redact('Rs 20 paid to 9876543210@ybl').includes('9876543210'));
  assert.match(m.redact('INR 150000 credited'), /150000/);
});

test('messages parse without a model', () => {
  assert.deepEqual(m.quickParse(SWIGGY), { direction: 'out', amount: 349, merchant: 'Swiggy', category: 'other' });
  assert.equal(m.quickParse('INR 52,000.00 credited to A/c XX4821 by NEFT from ACME LTD').direction, 'in');
  assert.equal(m.quickParse('INR 52,000.00 credited to A/c XX4821').amount, 52000);
  const icici = m.quickParse('ICICI Bank Acct XX123 debited for Rs 240.00 on 29-Dec-26; RAJU CHAI credited. UPI:636498765432.');
  assert.equal(icici.direction, 'out');
  assert.equal(icici.amount, 240);
  assert.equal(m.quickParse('Your parcel is out for delivery'), null);
});

test('without Prism, wording still tells a real payment from a reminder or advert', () => {
  for (const t of ['Payment of Rs 500 to RAJU failed.', 'Your bill of Rs 1,240 is due on 05-01-27', 'Get Rs 200 cashback on your next order', 'RAJU requested Rs 300', 'Rs 499 will be debited on 1 Jan']) assert.ok(m.notCompleted(t), t);
  for (const t of [SWIGGY, 'INR 52,000.00 credited to A/c XX4821', 'Rs 20 paid to RAJU']) assert.ok(!m.notCompleted(t), t);
});

test('shop names are readable aloud', () => {
  assert.equal(m.shopName('APOLLO PHARMACY'), 'Apollo Pharmacy');
  assert.equal(m.shopName('ACME TECH PVT LTD'), 'Acme Tech');
  assert.equal(m.shopName('IRCTC'), 'IRCTC');
  assert.equal(m.shopName('KFC'), 'KFC');
  assert.equal(m.shopName('chai'), 'Chai');
  assert.equal(m.shopName('चाय'), 'चाय');
});

test('days follow Indian time', () => {
  assert.equal(m.dayKey(Date.UTC(2026, 11, 29, 18, 29)), '2026-12-29');
  assert.equal(m.dayKey(Date.UTC(2026, 11, 29, 18, 30)), '2026-12-30');
});

test('totals, habits and affordability', () => {
  const now = Date.UTC(2026, 11, 29, 12);
  const h = 3600e3;
  const e = [
    { ts: now - h, direction: 'out', amount: 349, category: 'food_delivery' },
    { ts: now - 30 * h, direction: 'out', amount: 251, category: 'food_delivery' },
    { ts: now - 2 * h, direction: 'in', amount: 5000, category: 'other' },
    { ts: now - 2 * h, direction: 'kept', amount: 2499, category: 'shopping' },
    { ts: now - 9 * 24 * h, direction: 'out', amount: 100, category: 'food_delivery' },
  ];
  const t = m.totals(e, now);
  assert.deepEqual(t, { today: 349, week: 600, month: 700, kept: 2499 });
  assert.deepEqual(m.habit(e, 'food_delivery', now), { count: 2, amount: 600 });
  const a = m.affordability(3000, { limit: 500, goalAmount: 30000 }, t);
  assert.equal(a.fitsToday, false);
  assert.equal(a.leftToday, 151);
  assert.equal(a.daysOfLimit, 6);
  assert.equal(a.goalPercent, 10);
});

test('the box whispers needs and shouts wants', () => {
  assert.equal(m.volume(0.95, false).level, 0);
  assert.equal(m.volume(0.95, true).level, 0, 'medicine is never shouted, even over the limit');
  assert.equal(m.volume(0.1, false).level, 2);
  assert.equal(m.volume(0.1, true).level, 3);
  assert.ok(m.volume(0.1, true).gain > m.volume(0.95, false).gain);
});

test('a number the model invented is rejected, in any script', () => {
  assert.ok(m.numbersAreOurs('फिर से Swiggy? चौथी बार!', [349]));
  assert.ok(m.numbersAreOurs('349 का खाना?', [349]));
  assert.ok(!m.numbersAreOurs('500 का खाना?', [349]));
  assert.ok(m.numbersAreOurs('३४९ रुपये', [349]));
  assert.ok(!m.numbersAreOurs('௫௦௦ ரூபாய்', [349]));
  assert.ok(m.numbersAreOurs('1,299 gone', [1299]));
});

test('every language has every phrase and a voice for every persona', () => {
  assert.equal(Object.keys(LANGS).length, 11);
  for (const l of Object.keys(LANGS)) {
    for (const d of ['out', 'in', 'kept']) assert.match(fixedLine(l, d, 1299, 'Myntra'), /1,299.*Myntra\.$/);
    assert.ok(LANGS[l].hello);
    for (const p of Object.keys(PERSONAS)) assert.match(voiceFor(l, p), /^[a-z]+_[a-z]+_[a-z_]+$/);
  }
});

test('amounts are bounded', () => {
  assert.equal(m.validAmount('349.005'), 349.01);
  for (const bad of [0, -5, NaN, 'x', 1e9, null]) assert.equal(m.validAmount(bad), null);
});
