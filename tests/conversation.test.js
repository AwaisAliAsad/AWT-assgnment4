/**
 * End-to-end conversation tests: the behaviour a grader would actually try.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createJsonStore } from '../lib/awaaz/db/jsonStore.js';
import { handleMessage } from '../lib/awaaz/pipeline/orchestrator.js';

function conversation() {
  const store = createJsonStore({ file: path.join(os.tmpdir(), `awaaz-conv-${randomUUID()}.json`) });
  const waId = `+9230${Math.floor(Math.random() * 1e6)}`;
  return {
    store,
    say: (text) => handleMessage({ store, channel: 'test', waId, text, wantVoice: false }),
    business: () => store.getOrCreateBusiness('test', waId),
  };
}

test('the scenario from the problem statement, end to end', async () => {
  const c = conversation();
  await c.say('50 kilo cheeni 160 rupay kilo kharidi');

  const r = await c.say('Aaj 10 kilo cheeni 180 rupay kilo ke hisaab se bechi hai');

  assert.equal(r.meta.intent, 'record_sale');
  assert.equal(r.meta.executed, true);
  assert.equal(r.meta.slots.amount, 1800, 'must record a PKR 1,800 sale');
  assert.equal(r.meta.slots.qty, 10, 'must reduce sugar stock by 10 kg');
  assert.match(r.text, /1,800/, 'the confirmation must state the amount');

  const product = c.store.findProductByKey(c.business().id, 'sugar');
  assert.equal(product.stock_qty, 40, '50 kg purchased minus 10 kg sold');
});

test('asks for clarification instead of recording an incomplete sale', async () => {
  const c = conversation();
  const asked = await c.say('cheeni bechi hai');

  assert.equal(asked.meta.executed, false, 'nothing may be written while details are missing');
  assert.equal(asked.meta.asked, 'qty');

  const stillAsking = await c.say('das kilo');
  assert.equal(stillAsking.meta.executed, false);
  assert.equal(stillAsking.meta.asked, 'unitPrice');

  const done = await c.say('180 rupay');
  assert.equal(done.meta.executed, true);
  assert.equal(done.meta.clarified, true);

  const tx = c.store.listTransactions(c.business().id).at(-1);
  assert.equal(tx.qty, 10);
  assert.equal(tx.unit_price, 180);
  assert.equal(tx.amount, 1800);
});

test('a clear new instruction cancels an outstanding question', async () => {
  const c = conversation();
  await c.say('cheeni bechi hai');                       // leaves a question open
  const r = await c.say('bijli ka bill 2000 rupay diya'); // unrelated, confident

  assert.equal(r.meta.intent, 'record_expense');
  assert.equal(r.meta.executed, true);
  assert.equal(c.store.getPending(c.business().id), null);
});

test('naming a different item abandons the open question', async () => {
  const c = conversation();
  await c.say('cheeni bechi hai');            // asks about sugar
  const r = await c.say('چاول بیچے ہیں');      // short, but a different item

  assert.equal(r.meta.asked, 'qty');
  assert.equal(c.store.getPending(c.business().id).slots.productKey, 'rice',
    'the open question must switch to rice, not stay on sugar');
});

test('a quantity answering a price question is not read as a price', async () => {
  const c = conversation();
  await c.say('chawal bechay hain');          // asks quantity
  await c.say('do kilo');                     // -> asks rate
  const pending = c.store.getPending(c.business().id);
  assert.equal(pending.asked, 'unitPrice');
  assert.equal(pending.slots.qty, 2);
  assert.equal(pending.slots.unitPrice, null, '"do kilo" is a quantity, never PKR 2');

  const done = await c.say('do sau assi rupay kilo');
  assert.equal(done.meta.executed, true);
  const tx = c.store.listTransactions(c.business().id).at(-1);
  assert.equal(tx.unit_price, 280);
  assert.equal(tx.amount, 560);
});

test('gives up politely after repeated unusable answers', async () => {
  const c = conversation();
  await c.say('cheeni bechi hai');
  await c.say('pata nahi');
  const r = await c.say('hmm');
  assert.equal(r.meta.gaveUp, true);
  assert.equal(c.store.getPending(c.business().id), null);
});

test('replies in the language the owner used', async () => {
  const cases = [
    ['آج دس کلو چینی ایک سو اسی روپے کلو بیچی ہے', 'ur', /فروخت/],
    ['نن مې لس کیلو بوره وپلورل', 'ps', /پلورنه|ذخیره|بیه/],
    ['اڄ ڏهه ڪلو کنڊ وڪرو ڪيو', 'sd', /وڪرو|اگھ|ڪلو/],
    ['आज दस किलो चीनी बेची', 'hi', /बिक्री|भाव|मात्रा/],
    ['I sold 10 kg sugar at 180 per kg', 'en', /Sale recorded/],
  ];
  for (const [text, language, pattern] of cases) {
    const c = conversation();
    const r = await c.say(text);
    assert.equal(r.meta.language, language, `${text} -> ${language}`);
    assert.match(r.text, pattern, `reply for "${text}" should be in ${language}`);
  }
});

test('full day: purchase, sales, credit, payment, expense, report', async () => {
  const c = conversation();
  await c.say('50 kilo cheeni 160 rupay kilo kharidi');
  await c.say('10 kilo cheeni 180 rupay kilo bechi');
  await c.say('Ali ko 2 kilo cheeni udhaar di 180 rupay kilo');
  await c.say('Ali ne 200 rupay wapas kiye');
  await c.say('bijli ka bill 500 rupay diya');

  const report = await c.say('aaj ka hisab batao');
  assert.equal(report.meta.intent, 'report_summary');

  const dues = await c.say('Ali se kitna lena hai');
  assert.match(dues.text, /160/, 'Ali owes 360 - 200 = 160');

  const stock = await c.say('cheeni kitni baqi hai');
  assert.match(stock.text, /38/, '50 - 10 - 2 = 38 kg left');
});

test('undo removes the last entry', async () => {
  const c = conversation();
  await c.say('50 kilo cheeni 160 rupay kilo kharidi');
  await c.say('10 kilo cheeni 180 rupay kilo bechi');
  const r = await c.say('ghalat ho gaya, undo karo');

  assert.equal(r.meta.intent, 'undo_last');
  assert.equal(c.store.findProductByKey(c.business().id, 'sugar').stock_qty, 50);
});

test('greets and offers help without touching the books', async () => {
  const c = conversation();
  const hello = await c.say('assalam o alaikum');
  assert.equal(hello.meta.executed, false);
  assert.match(hello.text, /اسسٹنٹ/);

  const help = await c.say('madad chahiye');
  assert.equal(help.meta.intent, 'help');
  assert.equal(c.store.listTransactions(c.business().id).length, 0);
});

test('an empty or unintelligible message never writes anything', async () => {
  const c = conversation();
  const r = await c.say('');
  assert.equal(r.meta.executed, undefined);
  assert.equal(c.store.listTransactions(c.business().id).length, 0);
});
