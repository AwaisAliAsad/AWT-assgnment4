import test from 'node:test';
import assert from 'node:assert/strict';
import { understand } from '../lib/awaaz/nlu/rules.js';
import { detectLanguage } from '../lib/awaaz/nlu/lexicon.js';

test('detects each supported language', () => {
  assert.equal(detectLanguage('آج دس کلو چینی بیچی ہے'), 'ur');
  assert.equal(detectLanguage('نن مې لس کیلو بوره وپلورل'), 'ps');
  assert.equal(detectLanguage('اڄ ڏهه ڪلو کنڊ وڪرو ڪيو'), 'sd');
  assert.equal(detectLanguage('आज दस किलो चीनी बेची'), 'hi');
  assert.equal(detectLanguage('ਅੱਜ ਦਸ ਕਿਲੋ ਖੰਡ ਵੇਚੀ'), 'pa');
  assert.equal(detectLanguage('I sold 10 kg sugar today'), 'en');
});

test('understands the scenario from the problem statement', () => {
  const r = understand('Aaj 10 kilo cheeni 180 rupay kilo ke hisaab se bechi hai');
  assert.equal(r.intent, 'record_sale');
  assert.equal(r.slots.productKey, 'sugar');
  assert.equal(r.slots.qty, 10);
  assert.equal(r.slots.unit, 'kg');
  assert.equal(r.slots.unitPrice, 180);
  assert.equal(r.slots.amount, 1800, 'PKR 1,800 must be derived from 10 x 180');
});

test('understands the same instruction written in Urdu script', () => {
  const r = understand('آج دس کلو چینی ایک سو اسی روپے کلو بیچی ہے');
  assert.equal(r.intent, 'record_sale');
  assert.equal(r.slots.qty, 10);
  assert.equal(r.slots.unitPrice, 180);
  assert.equal(r.slots.amount, 1800);
});

test('classifies the main business intents', () => {
  const expect = {
    '50 kilo atta kharida': 'record_purchase',
    'stock mein 50 kilo atta daalo': 'add_stock',
    'cheeni kitni baqi hai': 'check_stock',
    'cheeni ka rate 200 rakho': 'set_price',
    'bijli ka bill 2000 rupay diya': 'record_expense',
    'Ali ne 500 rupay wapas kiye': 'record_payment_in',
    'Ali se kitna lena hai': 'check_dues',
    'aaj ka hisab batao': 'report_summary',
    'aaj kitna nafa hua': 'report_profit',
    'kon se items khatam ho rahe hain': 'low_stock',
    'saman ki list bhejo': 'list_products',
    'ghalat ho gaya undo karo': 'undo_last',
    'assalam o alaikum': 'greeting',
  };
  for (const [text, intent] of Object.entries(expect)) {
    assert.equal(understand(text).intent, intent, `"${text}" should be ${intent}`);
  }
});

test('reads a credit sale with a customer name', () => {
  const r = understand('Ali ko 2 kilo chawal udhaar diye 300 rupay ke');
  assert.equal(r.intent, 'record_sale');
  assert.equal(r.slots.party, 'Ali');
  assert.equal(r.slots.paymentMode, 'credit');
  assert.equal(r.slots.qty, 2);
  assert.equal(r.slots.amount, 300);
});

test('accepts a product name it has never seen', () => {
  const r = understand('5 packet surf becha 250 rupay');
  assert.equal(r.intent, 'record_sale');
  assert.ok(r.slots.product, 'an unknown product should still be captured');
  assert.equal(r.slots.qty, 5);
});

test('leaves a slot empty rather than guessing', () => {
  const r = understand('cheeni bechi hai');
  assert.equal(r.intent, 'record_sale');
  assert.equal(r.slots.qty, null);
});
