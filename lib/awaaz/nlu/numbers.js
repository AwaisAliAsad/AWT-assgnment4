/**
 * Multilingual numeral parsing.
 *
 * Shopkeepers dictate quantities and prices in words far more often than in
 * digits ("do sau rupay", "ڈیڑھ کلو", "لس کیلو"). This module turns any of
 * the following into a JavaScript number:
 *
 *   - ASCII digits, with separators      "1,800"  "180.5"
 *   - Eastern-Arabic / Devanagari digits "۱۸۰"    "१८०"
 *   - Number words in Urdu, Hindi, Punjabi, Pashto, Sindhi, Saraiki,
 *     Balochi and English, in native script or roman transliteration
 *   - Compound forms                     "aik hazar aath sau" => 1800
 *   - Fractional idioms                  "dedh" => 1.5, "sawa do" => 2.25
 */

/* ------------------------------ digit maps ------------------------------- */
const DIGIT_MAP = {};
const mapDigits = (start, zeroCode) => {
  for (let i = 0; i <= 9; i += 1) DIGIT_MAP[String.fromCharCode(zeroCode + i)] = String(i);
};
mapDigits(0, 0x0660); // Arabic-Indic   ٠١٢٣
mapDigits(0, 0x06f0); // Extended Arabic-Indic (Urdu/Persian) ۰۱۲۳
mapDigits(0, 0x0966); // Devanagari     ०१२३
mapDigits(0, 0x0a66); // Gurmukhi       ੦੧੨੩

/** Normalise any supported digit script to ASCII digits. */
export function normalizeDigits(text) {
  return String(text).replace(/[٠-٩۰-۹०-९੦-੯]/g, (c) => DIGIT_MAP[c]);
}

/* ----------------------------- word numbers ------------------------------ */
// value < 100 => additive, >= 100 => multiplicative scale
const UNITS = {
  // --- roman (Urdu / Hindi / Punjabi / Saraiki share most of these) -------
  sifar: 0, zero: 0,
  ek: 1, aik: 1, ik: 1, one: 1, yak: 1, hik: 1, hek: 1,
  do: 2, doh: 2, two: 2,
  teen: 3, tin: 3, three: 3, tre: 3, sai: 3, dre: 3,
  char: 4, chaar: 4, four: 4, chalor: 4, salor: 4,
  panch: 5, paanch: 5, panj: 5, five: 5, pinza: 5, pinj: 5,
  chay: 6, che: 6, chhe: 6, six: 6, shash: 6, shpag: 6,
  saat: 7, sat: 7, seven: 7, hapt: 7,
  aath: 8, ath: 8, eight: 8, hasht: 8,
  nau: 9, nine: 9, nuh: 9,
  das: 10, dus: 10, ten: 10, dah: 10, las: 10,
  gyarah: 11, igyarah: 11, eleven: 11,
  barah: 12, bara: 12, twelve: 12,
  terah: 13, thirteen: 13,
  chaudah: 14, choudah: 14, fourteen: 14,
  pandrah: 15, pandra: 15, fifteen: 15,
  sola: 16, solah: 16, sixteen: 16,
  satrah: 17, satra: 17, seventeen: 17,
  atharah: 18, athara: 18, eighteen: 18,
  unnees: 19, unees: 19, nineteen: 19,
  bees: 20, bis: 20, wees: 20, twenty: 20, shal: 20,
  ikkees: 21, bais: 22, teis: 23, chaubees: 24, pachees: 25, pachis: 25,
  chhabees: 26, sattais: 27, atthais: 28, untees: 29,
  tees: 30, thirty: 30, dersh: 30,
  paintees: 35, chalees: 40, chalis: 40, forty: 40,
  pachas: 50, pachaas: 50, panjah: 50, fifty: 50,
  saath: 60, sixty: 60,
  sattar: 70, seventy: 70,
  assi: 80, asi: 80, eighty: 80,
  nabbe: 90, nawwe: 90, ninety: 90,
};

const SCALES = {
  sau: 100, hundred: 100,
  hazar: 1000, hazaar: 1000, hazara: 1000, thousand: 1000,
  lakh: 100000, lac: 100000, lakhs: 100000,
  crore: 10000000, karor: 10000000, croar: 10000000,
};

// Native-script number words, folded into the same tables.
const NATIVE_UNITS = {
  // Urdu / Punjabi (Shahmukhi) / Saraiki
  'صفر': 0, 'ایک': 1, 'اک': 1, 'اِک': 1, 'دو': 2, 'تین': 3, 'ترے': 3, 'چار': 4, 'پانچ': 5, 'پنج': 5,
  'چھ': 6, 'چھے': 6, 'سات': 7, 'آٹھ': 8, 'اٹھ': 8, 'نو': 9, 'دس': 10, 'دہ': 10,
  'گیارہ': 11, 'بارہ': 12, 'تیرہ': 13, 'چودہ': 14, 'پندرہ': 15, 'سولہ': 16, 'سترہ': 17,
  'اٹھارہ': 18, 'انیس': 19, 'بیس': 20, 'پچیس': 25, 'تیس': 30, 'چالیس': 40, 'پچاس': 50,
  'ساٹھ': 60, 'ستر': 70, 'اسی': 80, 'نوے': 90,
  // Pashto
  'یو': 1, 'دوه': 2, 'درې': 3, 'څلور': 4, 'پنځه': 5, 'شپږ': 6, 'اوه': 7, 'اته': 8, 'نهه': 9,
  'لس': 10, 'شل': 20, 'دېرش': 30, 'څلوېښت': 40, 'پنځوس': 50,
  // Sindhi
  'هڪ': 1, 'ٻه': 2, 'ٽي': 3, 'ٽن': 3, 'پنج': 5, 'ڇهه': 6, 'ست': 7, 'اٺ': 8, 'ڏهه': 10, 'ويهه': 20,
  // Hindi (Devanagari)
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8,
  'नौ': 9, 'दस': 10, 'बीस': 20, 'तीस': 30, 'चालीस': 40, 'पचास': 50,
  // Punjabi (Gurmukhi)
  'ਇੱਕ': 1, 'ਦੋ': 2, 'ਤਿੰਨ': 3, 'ਚਾਰ': 4, 'ਪੰਜ': 5, 'ਦਸ': 10, 'ਵੀਹ': 20,
};

const NATIVE_SCALES = {
  'سو': 100, 'سے': 100, 'ہزار': 1000, 'لاکھ': 100000, 'کروڑ': 10000000,
  'سل': 100, 'زره': 1000, 'زر': 1000,           // Pashto
  'سؤ': 100, 'هزار': 1000,                        // Sindhi
  'सौ': 100, 'हज़ार': 1000, 'हजार': 1000, 'लाख': 100000, 'करोड़': 10000000,
  'ਸੌ': 100, 'ਹਜ਼ਾਰ': 1000,
};

Object.assign(UNITS, NATIVE_UNITS);
Object.assign(SCALES, NATIVE_SCALES);

/* --------------------------- fraction idioms ----------------------------- */
// Standalone fractional words.
const FRACTIONS = {
  aadha: 0.5, adha: 0.5, adda: 0.5, half: 0.5, nisf: 0.5, 'آدھا': 0.5, 'آدھی': 0.5, 'نیم': 0.5,
  'आधा': 0.5, nim: 0.5,
  dedh: 1.5, derh: 1.5, dedhh: 1.5, 'ڈیڑھ': 1.5, 'डेढ़': 1.5,
  dhai: 2.5, dhaai: 2.5, 'ڈھائی': 2.5, 'ढाई': 2.5,
  pauna: 0.75, paun: 0.75, 'پونا': 0.75,
};

// Modifiers that adjust the NEXT number: sawa 2 = 2.25, paune 3 = 2.75.
const MODIFIERS = {
  sawa: +0.25, sava: +0.25, 'سوا': +0.25, 'सवा': +0.25,
  paune: -0.25, pone: -0.25, 'پونے': -0.25, 'पौने': -0.25,
  sarhe: +0.5, saarhe: +0.5, sadhe: +0.5, 'ساڑھے': +0.5, 'साढ़े': +0.5,
};

/** Words that may appear inside a compound number and should not break it. */
const GLUE = new Set(['aur', 'and', 'au', 'और', 'اور']);

/* ------------------------------ tokenizing -------------------------------- */
const PUNCT = /[.,،۔?!؟:;()"'`‌‍]/g;

/** Split text into comparable lowercase tokens (digits normalised). */
export function tokenize(text) {
  return normalizeDigits(String(text))
    .replace(/([0-9])\s*,\s*([0-9]{3})/g, '$1$2')     // 1,800 -> 1800
    .replace(/([0-9])\.([0-9])/g, '$1\u0001$2')        // protect "180.5"
    .replace(PUNCT, ' ')
    .replace(/\u0001/g, '.')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .split(' ')
    .filter(Boolean);
}

const isNumericToken = (t) => /^[0-9]+(\.[0-9]+)?$/.test(t);

/** Classify a single token for the number parser. */
function classify(token) {
  if (isNumericToken(token)) return { kind: 'digits', value: Number(token) };
  if (Object.hasOwn(MODIFIERS, token)) return { kind: 'modifier', value: MODIFIERS[token] };
  if (Object.hasOwn(FRACTIONS, token)) return { kind: 'fraction', value: FRACTIONS[token] };
  if (Object.hasOwn(UNITS, token)) return { kind: 'unit', value: UNITS[token] };
  if (Object.hasOwn(SCALES, token)) return { kind: 'scale', value: SCALES[token] };
  if (GLUE.has(token)) return { kind: 'glue', value: 0 };
  return null;
}

/** True when a token could take part in a number phrase. */
export function isNumberToken(token) {
  const c = classify(token);
  return !!c && c.kind !== 'glue';
}

/**
 * Read one number starting at `start`.
 * @returns {{value:number, start:number, end:number}|null} end is exclusive.
 */
export function readNumberAt(tokens, start) {
  let i = start;
  let modifier = 0;
  let total = 0;
  let current = 0;
  let seen = false;
  let lastWasScale = false;
  let lastMeaningful = start - 1;

  while (i < tokens.length) {
    const c = classify(tokens[i]);
    if (!c) break;

    if (c.kind === 'glue') {
      // Only bridge a gap when a number continues right after it.
      const next = i + 1 < tokens.length ? classify(tokens[i + 1]) : null;
      if (!seen || !next || next.kind === 'glue') break;
      i += 1;
      continue;
    }

    if (c.kind === 'modifier') {
      if (seen) break;
      modifier = c.value;
      i += 1;
      lastMeaningful = i - 1;
      continue;
    }

    if (c.kind === 'fraction') {
      if (seen) break;
      total = c.value;
      seen = true;
      i += 1;
      lastMeaningful = i - 1;
      break; // fractional words are terminal ("dedh kilo")
    }

    if (c.kind === 'digits' || c.kind === 'unit') {
      // "das bees" are two separate numbers, not a compound - stop at the
      // second. But after a scale the compound continues: "aik sau assi" = 180.
      if (seen && current !== 0 && !lastWasScale && (c.kind === 'digits' || c.value >= 20)) break;
      current += c.value;
      seen = true;
      lastWasScale = false;
      i += 1;
      lastMeaningful = i - 1;
      continue;
    }

    if (c.kind === 'scale') {
      const multiplier = current === 0 ? 1 : current;
      if (c.value === 100) {
        current = multiplier * 100;
      } else {
        total += multiplier * c.value;
        current = 0;
      }
      seen = true;
      lastWasScale = true;
      i += 1;
      lastMeaningful = i - 1;
      continue;
    }
    break;
  }

  if (!seen) return null;
  let value = total + current;
  if (modifier) value = value + modifier;
  return { value, start, end: lastMeaningful + 1 };
}

/** Parse a whole phrase as a single number ("aik hazar aath sau" => 1800). */
export function parseNumber(text) {
  const tokens = tokenize(text);
  let total = 0;
  let found = false;
  let i = 0;
  while (i < tokens.length) {
    const n = readNumberAt(tokens, i);
    if (n) {
      // Compose space-separated chunks ("sawa do" handled inside readNumberAt).
      total = found ? total + n.value : n.value;
      found = true;
      i = n.end;
    } else {
      i += 1;
    }
  }
  return found ? total : null;
}

/** All numbers in a phrase, with their token positions (used by slot filling). */
export function extractNumbers(tokens) {
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    const n = readNumberAt(tokens, i);
    if (n) {
      out.push(n);
      i = n.end;
    } else {
      i += 1;
    }
  }
  return out;
}

export default { parseNumber, extractNumbers, readNumberAt, tokenize, normalizeDigits, isNumberToken };
