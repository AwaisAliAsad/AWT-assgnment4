import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNumber, tokenize, extractNumbers, isNumberToken } from '../lib/awaaz/nlu/numbers.js';

test('parses digits in every supported script', () => {
  assert.equal(parseNumber('180'), 180);
  assert.equal(parseNumber('1,800'), 1800);
  assert.equal(parseNumber('180.5'), 180.5);
  assert.equal(parseNumber('۱۸۰'), 180);   // Urdu
  assert.equal(parseNumber('١٨٠'), 180);   // Arabic-Indic
  assert.equal(parseNumber('१८०'), 180);   // Devanagari
});

test('parses roman number words', () => {
  assert.equal(parseNumber('das'), 10);
  assert.equal(parseNumber('bees'), 20);
  assert.equal(parseNumber('do sau'), 200);
  assert.equal(parseNumber('aik hazar aath sau'), 1800);
  assert.equal(parseNumber('panch sau pachas'), 550);
  assert.equal(parseNumber('aik sau assi'), 180);
});

test('parses native-script number words', () => {
  assert.equal(parseNumber('دس'), 10);
  assert.equal(parseNumber('ایک سو اسی'), 180);
  assert.equal(parseNumber('پانچ سو'), 500);
  assert.equal(parseNumber('لس'), 10);        // Pashto
  assert.equal(parseNumber('ڏهه'), 10);       // Sindhi
  assert.equal(parseNumber('दस'), 10);        // Hindi
});

test('parses fractional idioms', () => {
  assert.equal(parseNumber('dedh'), 1.5);
  assert.equal(parseNumber('ڈیڑھ'), 1.5);
  assert.equal(parseNumber('dhai'), 2.5);
  assert.equal(parseNumber('sawa do'), 2.25);
  assert.equal(parseNumber('paune teen'), 2.75);
  assert.equal(parseNumber('saarhe char'), 4.5);
});

test('does not mistake common particles for numbers', () => {
  // "se" is the Urdu postposition "from", not Balochi "three".
  for (const word of ['se', 'this', 'ata', 'no', 'so', 'sal', 'zara', 'be', 'due']) {
    assert.equal(isNumberToken(word), false, `${word} should not parse as a number`);
  }
  assert.deepEqual(
    extractNumbers(tokenize('aaj 10 kilo cheeni 180 rupay kilo ke hisaab se bechi hai')).map((n) => n.value),
    [10, 180]
  );
});

test('returns null when there is no number', () => {
  assert.equal(parseNumber('cheeni kitni hai'), null);
});
