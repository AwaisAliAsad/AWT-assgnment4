/**
 * Multilingual lexicon for the rule-based understanding engine.
 *
 * Covers the languages named in the problem statement - Urdu, Pashto,
 * Punjabi, Sindhi, Saraiki, Balochi and Hindi - in both native script and
 * roman transliteration, which is how most WhatsApp users actually dictate.
 *
 * Everything is keyed on *normalised tokens* (see nlu/numbers.js#tokenize).
 */

/* ========================================================================== *
 * Languages
 * ========================================================================== */

export const LANGUAGES = {
  ur: { name: 'Urdu', native: 'اردو', rtl: true, voice: 'ur-PK' },
  pa: { name: 'Punjabi', native: 'پنجابی', rtl: true, voice: 'pa-IN' },
  ps: { name: 'Pashto', native: 'پښتو', rtl: true, voice: 'ps-AF' },
  sd: { name: 'Sindhi', native: 'سنڌي', rtl: true, voice: 'sd-PK' },
  skr: { name: 'Saraiki', native: 'سرائیکی', rtl: true, voice: 'ur-PK' },
  bal: { name: 'Balochi', native: 'بلوچی', rtl: true, voice: 'ur-PK' },
  hi: { name: 'Hindi', native: 'हिन्दी', rtl: false, voice: 'hi-IN' },
  en: { name: 'English', native: 'English', rtl: false, voice: 'en-US' },
};

export const DEFAULT_LANGUAGE = 'ur';

// Characters that only (or overwhelmingly) occur in one of the Arabic-script
// languages of the region.
const SCRIPT_MARKERS = {
  ps: /[ځڅډړږښګڼۍ]/,
  sd: /[ٻڀٽٺڃڄڦڻڱڳڏڌڍڇھڙ]/,
};

// Function words that strongly indicate a language when the script is shared.
const LANG_HINTS = {
  ps: ['دی', 'دے', 'لري', 'لرم', 'وپلورل', 'پلورل', 'پلورلي', 'واخیستل', 'اخیستل', 'څومره', 'نن',
    'ورځ', 'روپۍ', 'زما', 'مې', 'دا', 'شته', 'dey', 'pleral', 'plorel', 'waakhistal', 'wakhistal',
    'tsomra', 'somra', 'nan', 'zama', 'lari', 'shta', 'wrudz'],
  sd: ['آهي', 'آھي', 'ڪيو', 'ڪيم', 'وڪرو', 'وڪري', 'خريد', 'ڪيترو', 'اڄ', 'مون', 'هن', 'ٿيو',
    'aahe', 'aahi', 'kayo', 'wikro', 'vikro', 'kitro', 'keetro', 'aj_sd', 'sindhi'],
  pa: ['ਹੈ', 'ਹਾਂ', 'ਕਿੰਨਾ', 'ਵੇਚ', 'ਖਰੀਦ', 'ਅੱਜ', 'ਦੁਕਾਨ', 'اے', 'ہَے', 'کِنّا', 'ویچ', 'ویچیا',
    'vech', 'vechya', 'vechia', 'kinna', 'kinni', 'ajj', 'dukaan_pa', 'punjabi', 'hega', 'si'],
  skr: ['تھیا', 'ہائی', 'کیتنا', 'ڈھیر', 'thiya', 'thiye', 'hai_skr', 'kitna_skr', 'saraiki',
    'wanj', 'ونج', 'پیا', 'آہے'],
  bal: ['انت', 'کنا', 'چنت', 'چہ', 'int', 'kana', 'kanag', 'chint', 'chonth', 'balochi', 'mani',
    'wathi', 'pharosh'],
  hi: ['है', 'हैं', 'किया', 'बेचा', 'खरीदा', 'आज', 'कितना', 'रुपये', 'दुकान'],
  ur: ['ہے', 'ہیں', 'کیا', 'بیچا', 'بیچی', 'خریدا', 'آج', 'کتنا', 'روپے', 'دکان', 'میں', 'کو', 'کا'],
  // English is scored separately (see detectLanguage) because business words
  // like "stock" or "sale" are loanwords used inside every other language.
  en: [],
};

/**
 * Detect the message language.
 * Script gives a strong prior; shared-script languages are separated by
 * function-word hints. Falls back to Urdu, the regional lingua franca.
 */
export function detectLanguage(text, tokens = null) {
  const raw = String(text ?? '');
  if (/[ऀ-ॿ]/.test(raw)) return 'hi';
  if (/[਀-੿]/.test(raw)) return 'pa';

  const words = tokens ?? raw.toLowerCase().split(/\s+/);
  const scores = {};
  const bump = (lang, by = 1) => { scores[lang] = (scores[lang] ?? 0) + by; };

  for (const [lang, re] of Object.entries(SCRIPT_MARKERS)) {
    if (re.test(raw)) bump(lang, 2.5);
  }
  for (const [lang, hints] of Object.entries(LANG_HINTS)) {
    for (const h of hints) if (words.includes(h)) bump(lang, 1.5);
  }

  const arabicScript = /[؀-ۿݐ-ݿﭐ-﷿]/.test(raw);
  if (arabicScript) {
    bump('ur', 0.8);
  } else if (/^[\x00-\x7F\s]*$/.test(raw)) {
    // Pure ASCII: either roman transliteration of a local language, or English.
    // Only unambiguous English grammar words count - business loanwords like
    // "stock" or "sale" are used inside every other language too.
    const ENGLISH_GRAMMAR = ['the', 'is', 'are', 'was', 'were', 'i', 'my', 'me', 'we', 'of', 'for',
      'to', 'how', 'much', 'many', 'what', 'show', 'tell', 'give', 'sold', 'bought', 'have', 'has',
      'please', 'and', 'in', 'on', 'at', 'today', 'left', 'did'];
    const englishish = ENGLISH_GRAMMAR.filter((w) => words.includes(w)).length;
    bump('ur', 0.9);
    if (englishish >= 2) bump('en', 0.9 + englishish * 0.4);
  }

  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] > 0 ? best[0] : DEFAULT_LANGUAGE;
}

/* ========================================================================== *
 * Units of measure
 * ========================================================================== */

const UNIT_ALIASES = {
  kg: ['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilogramme', 'keelo', 'kilu',
    'کلو', 'کلوگرام', 'کيلو', 'किलो', 'ਕਿਲੋ'],
  g: ['g', 'gm', 'gms', 'gram', 'grams', 'grm', 'گرام', 'ग्राम'],
  l: ['l', 'ltr', 'litre', 'litres', 'liter', 'liters', 'لیٹر', 'ليٽر', 'लीटर'],
  ml: ['ml', 'millilitre', 'مل', 'ملی', 'मिली'],
  packet: ['packet', 'packets', 'pkt', 'pack', 'packs', 'پیکٹ', 'پیکت', 'پيڪٽ', 'पैकेट'],
  dozen: ['dozen', 'dozens', 'darjan', 'درجن', 'दर्जन'],
  piece: ['piece', 'pieces', 'pcs', 'pc', 'adad', 'dana', 'danay', 'daane', 'nag',
    'عدد', 'دانہ', 'دانے', 'نگ', 'پیس', 'टुकड़ा', 'अदद'],
  bag: ['bag', 'bags', 'bori', 'boriyan', 'sack', 'بوری', 'بوریاں', 'ٻوري', 'बोरी'],
  carton: ['carton', 'cartons', 'katoon', 'کارٹن', 'कार्टन'],
  box: ['box', 'boxes', 'dabba', 'dabbay', 'ڈبہ', 'ڈبے', 'डिब्बा'],
  bottle: ['bottle', 'bottles', 'botal', 'بوتل', 'बोतल'],
  tin: ['tin', 'tins', 'ٹین', 'टिन'],
  meter: ['meter', 'metre', 'meters', 'gaz', 'میٹر', 'گز', 'मीटर'],
  bundle: ['bundle', 'bundles', 'gaddi', 'گڈی', 'بنڈل'],
  maund: ['maund', 'mann', 'man', 'من', 'मन'],
  unit: ['unit', 'units', 'item', 'items'],
};

/** canonical conversion to a base unit, used when stock and sale units differ */
export const UNIT_CONVERSIONS = {
  g: { to: 'kg', factor: 0.001 },
  ml: { to: 'l', factor: 0.001 },
  maund: { to: 'kg', factor: 40 },
  dozen: { to: 'piece', factor: 12 },
};

const UNIT_LOOKUP = new Map();
for (const [canon, aliases] of Object.entries(UNIT_ALIASES)) {
  UNIT_LOOKUP.set(canon, canon);
  for (const a of aliases) UNIT_LOOKUP.set(a, canon);
}

export const isUnitToken = (t) => UNIT_LOOKUP.has(t);
export const normalizeUnit = (t) => UNIT_LOOKUP.get(t) ?? null;

/** Human-facing unit label per language (used when speaking the reply back). */
export const UNIT_LABEL = {
  ur: { kg: 'کلو', g: 'گرام', l: 'لیٹر', ml: 'ملی لیٹر', packet: 'پیکٹ', dozen: 'درجن', piece: 'عدد', bag: 'بوری', carton: 'کارٹن', box: 'ڈبے', bottle: 'بوتل', tin: 'ٹین', meter: 'میٹر', bundle: 'بنڈل', maund: 'من', unit: 'عدد' },
  hi: { kg: 'किलो', g: 'ग्राम', l: 'लीटर', ml: 'मिली', packet: 'पैकेट', dozen: 'दर्जन', piece: 'अदद', bag: 'बोरी', carton: 'कार्टन', box: 'डिब्बे', bottle: 'बोतल', tin: 'टिन', meter: 'मीटर', bundle: 'बंडल', maund: 'मन', unit: 'अदद' },
  ps: { kg: 'کیلو', g: 'ګرام', l: 'لیتر', ml: 'ملي لیتر', packet: 'پاکټ', dozen: 'درجن', piece: 'دانه', bag: 'بوجۍ', carton: 'کارټن', box: 'بکس', bottle: 'بوتل', tin: 'ټین', meter: 'متر', bundle: 'بنډل', maund: 'من', unit: 'دانه' },
  sd: { kg: 'ڪلو', g: 'گرام', l: 'ليٽر', ml: 'ملي ليٽر', packet: 'پيڪٽ', dozen: 'درجن', piece: 'عدد', bag: 'ٻوري', carton: 'ڪارٽن', box: 'دٻو', bottle: 'بوتل', tin: 'ٽين', meter: 'ميٽر', bundle: 'بنڊل', maund: 'مڻ', unit: 'عدد' },
  pa: { kg: 'کلو', g: 'گرام', l: 'لیٹر', ml: 'ملی لیٹر', packet: 'پیکٹ', dozen: 'درجن', piece: 'دانے', bag: 'بوری', carton: 'کارٹن', box: 'ڈبہ', bottle: 'بوتل', tin: 'ٹین', meter: 'میٹر', bundle: 'بنڈل', maund: 'من', unit: 'دانے' },
  en: { kg: 'kg', g: 'g', l: 'litre', ml: 'ml', packet: 'packet', dozen: 'dozen', piece: 'pcs', bag: 'bag', carton: 'carton', box: 'box', bottle: 'bottle', tin: 'tin', meter: 'meter', bundle: 'bundle', maund: 'maund', unit: 'unit' },
};
export function unitLabel(unit, lang = 'ur') {
  const table = UNIT_LABEL[lang] ?? UNIT_LABEL.ur;
  return table[unit] ?? UNIT_LABEL.en[unit] ?? unit;
}

/* ========================================================================== *
 * Products
 * ========================================================================== */

/**
 * A seed catalogue of goods a Pakistani kiryana/general store actually sells.
 * This is only a *bootstrap*: any word the shopkeeper uses that is not in this
 * table is still accepted and stored as a new product under its own name.
 */
export const PRODUCTS = [
  { key: 'sugar', unit: 'kg', display: { ps: 'بوره', sd: 'کنڊ', pa: 'کھنڈ', ur: 'چینی', hi: 'चीनी', en: 'sugar' }, aliases: ['cheeni', 'chini', 'cheni', 'shakar', 'khand', 'چینی', 'شکر', 'کھنڈ', 'بوره', 'ڇڪ', 'کنڊ', 'चीनी', 'शक्कर', 'ਖੰਡ', 'sugar'] },
  { key: 'flour', unit: 'kg', display: { ps: 'اوړه', sd: 'اٽو', pa: 'آٹا', ur: 'آٹا', hi: 'आटा', en: 'flour' }, aliases: ['atta', 'ata', 'aata', 'maida', 'آٹا', 'اٹا', 'اوړه', 'اٽو', 'आटा', 'ਆਟਾ', 'flour', 'wheat'] },
  { key: 'rice', unit: 'kg', display: { ps: 'وريجې', sd: 'چانور', pa: 'چول', ur: 'چاول', hi: 'चावल', en: 'rice' }, aliases: ['chawal', 'chaawal', 'chanwal', 'چاول', 'وريجې', 'چانور', 'चावल', 'ਚੌਲ', 'rice', 'basmati'] },
  { key: 'milk', unit: 'l', display: { ps: 'شیدې', sd: 'کير', pa: 'دُدھ', ur: 'دودھ', hi: 'दूध', en: 'milk' }, aliases: ['doodh', 'dudh', 'dood', 'دودھ', 'شیدې', 'کير', 'दूध', 'ਦੁੱਧ', 'milk'] },
  { key: 'oil', unit: 'l', display: { ps: 'غوړي', sd: 'تيل', pa: 'تیل', ur: 'تیل', hi: 'तेल', en: 'cooking oil' }, aliases: ['tel', 'teil', 'cooking', 'تیل', 'غوړي', 'تيل', 'तेल', 'ਤੇਲ', 'oil'] },
  { key: 'ghee', unit: 'kg', display: { ps: 'غوړي', sd: 'ڍي', pa: 'گھیو', ur: 'گھی', hi: 'घी', en: 'ghee' }, aliases: ['ghee', 'ghi', 'banaspati', 'گھی', 'ګيړ', 'ڍي', 'घी', 'ਘਿਓ'] },
  { key: 'tea', unit: 'packet', display: { ps: 'چای', sd: 'چانھ', pa: 'چاہ', ur: 'چائے', hi: 'चाय', en: 'tea' }, aliases: ['chai', 'chaye', 'chaay', 'patti', 'چائے', 'چای', 'چانھ', 'चाय', 'ਚਾਹ', 'tea'] },
  { key: 'eggs', unit: 'dozen', display: { ps: 'هګۍ', sd: 'آنا', pa: 'آنڈے', ur: 'انڈے', hi: 'अंडे', en: 'eggs' }, aliases: ['anday', 'ande', 'anda', 'انڈے', 'انڈا', 'هګۍ', 'آنا', 'अंडे', 'ਆਂਡੇ', 'egg', 'eggs'] },
  { key: 'lentils', unit: 'kg', display: { ps: 'دال', sd: 'دال', pa: 'دال', ur: 'دال', hi: 'दाल', en: 'lentils' }, aliases: ['dal', 'daal', 'masoor', 'chana', 'moong', 'mash', 'دال', 'دال_چنا', 'दाल', 'ਦਾਲ', 'lentil', 'lentils'] },
  { key: 'salt', unit: 'kg', display: { ps: 'مالګه', sd: 'لوڻ', pa: 'لوݨ', ur: 'نمک', hi: 'नमक', en: 'salt' }, aliases: ['namak', 'نمک', 'مالګه', 'لوڻ', 'नमक', 'ਲੂਣ', 'salt'] },
  { key: 'onion', unit: 'kg', display: { ps: 'پیاز', sd: 'پياز', pa: 'گنڈا', ur: 'پیاز', hi: 'प्याज', en: 'onion' }, aliases: ['pyaz', 'piyaz', 'pyaaz', 'پیاز', 'پياز', 'प्याज', 'ਪਿਆਜ਼', 'onion'] },
  { key: 'potato', unit: 'kg', display: { ps: 'آلو', sd: 'پٽاٽا', pa: 'آلو', ur: 'آلو', hi: 'आलू', en: 'potato' }, aliases: ['aloo', 'alu', 'آلو', 'आलू', 'ਆਲੂ', 'potato', 'potatoes'] },
  { key: 'tomato', unit: 'kg', display: { ps: 'رومي بانجان', sd: 'ٽماٽر', pa: 'ٹماٹر', ur: 'ٹماٹر', hi: 'टमाटर', en: 'tomato' }, aliases: ['tamatar', 'tamater', 'ٹماٹر', 'ٽماٽر', 'टमाटर', 'tomato', 'tomatoes'] },
  { key: 'soap', unit: 'piece', display: { ur: 'صابن', hi: 'साबुन', en: 'soap' }, aliases: ['sabun', 'saboon', 'صابن', 'صابون', 'साबुन', 'soap'] },
  { key: 'detergent', unit: 'packet', display: { ur: 'سرف', hi: 'सर्फ़', en: 'detergent' }, aliases: ['surf', 'detergent', 'washing', 'سرف', 'सर्फ'] },
  { key: 'biscuits', unit: 'packet', display: { ur: 'بسکٹ', hi: 'बिस्कुट', en: 'biscuits' }, aliases: ['biscuit', 'biscuits', 'bikis', 'بسکٹ', 'बिस्कुट'] },
  { key: 'cigarettes', unit: 'packet', display: { ur: 'سگریٹ', hi: 'सिगरेट', en: 'cigarettes' }, aliases: ['cigarette', 'cigarettes', 'سگریٹ', 'सिगरेट'] },
  { key: 'cold_drink', unit: 'bottle', display: { ur: 'کولڈ ڈرنک', hi: 'कोल्ड ड्रिंक', en: 'cold drink' }, aliases: ['cold', 'drink', 'pepsi', 'coke', 'sting', 'کولڈ', 'ڈرنک', 'कोल्ड'] },
  { key: 'yogurt', unit: 'kg', display: { ur: 'دہی', hi: 'दही', en: 'yogurt' }, aliases: ['dahi', 'dhai_y', 'دہی', 'दही', 'yogurt', 'curd'] },
  { key: 'butter', unit: 'packet', display: { ur: 'مکھن', hi: 'मक्खन', en: 'butter' }, aliases: ['makhan', 'butter', 'مکھن', 'मक्खन'] },
  { key: 'bread', unit: 'piece', display: { ur: 'ڈبل روٹی', hi: 'ब्रेड', en: 'bread' }, aliases: ['bread', 'roti', 'ڈبل', 'روٹی', 'ब्रेड'] },
  { key: 'spices', unit: 'packet', display: { ur: 'مصالحہ', hi: 'मसाला', en: 'spices' }, aliases: ['masala', 'masalah', 'مصالحہ', 'مصالحا', 'मसाला', 'spice', 'spices'] },
  { key: 'gram_flour', unit: 'kg', display: { ur: 'بیسن', hi: 'बेसन', en: 'gram flour' }, aliases: ['besan', 'بیسن', 'बेसन'] },
  { key: 'cement', unit: 'bag', display: { ur: 'سیمنٹ', hi: 'सीमेंट', en: 'cement' }, aliases: ['cement', 'سیمنٹ', 'सीमेंट'] },
];

const PRODUCT_LOOKUP = new Map();
for (const p of PRODUCTS) {
  PRODUCT_LOOKUP.set(p.key, p);
  for (const a of p.aliases) PRODUCT_LOOKUP.set(a.toLowerCase(), p);
}

export const isKnownProductToken = (t) => PRODUCT_LOOKUP.has(t);
export const lookupProduct = (t) => PRODUCT_LOOKUP.get(t) ?? null;

/** Display name of a canonical product in the owner's language. */
export function productLabel(key, lang = 'ur', fallback = null) {
  const p = PRODUCT_LOOKUP.get(key);
  if (!p) return fallback ?? key;
  return p.display[lang] ?? p.display.ur ?? p.display.en ?? key;
}

/* ========================================================================== *
 * Intent keywords
 * ========================================================================== */

/**
 * Weighted keyword table. A token may vote for several intents; the engine
 * sums the weights and takes the best candidate (see nlu/rules.js).
 */
export const INTENT_KEYWORDS = {
  record_sale: {
    3: ['becha', 'bechi', 'beche', 'bechay', 'bech', 'bechdi', 'bechya', 'bechia', 'vech', 'vechya',
      'vechi', 'sold', 'sell', 'sale', 'بیچا', 'بیچی', 'بیچے', 'بیچ', 'فروخت', 'ویچیا', 'وڪرو',
      'وڪري', 'پلورل', 'پلورلي', 'وپلورل', 'بیچیا', 'बेचा', 'बेची', 'बेचे', 'ਵੇਚ', 'ਵੇਚਿਆ', 'ਵੇਚੀ', 'ਵੇਚੇ', 'ਵਿਕਿਆ', 'pharosh'],
    1: ['gaya', 'gaye', 'gai', 'diya', 'diye', 'customer'],
  },
  record_purchase: {
    3: ['kharida', 'khareeda', 'khareedi', 'kharidi', 'kharid', 'khareed', 'bought', 'buy',
      'purchase', 'purchased', 'خریدا', 'خریدی', 'خرید', 'خريد', 'اخیستل', 'واخیستل', 'ਖਰੀਦ', 'ਖਰੀਦਿਆ', 'ਖਰੀਦੀ',
      'खरीदा', 'खरीदी', 'खरीद', 'mangwaya', 'mangwai', 'منگوایا', 'منگوائی'],
    1: ['supplier', 'سپلائر', 'mal', 'مال'],
  },
  add_stock: {
    3: ['stock', 'سٹاک', 'اسٹاک', 'स्टॉक', 'inventory', 'انوینٹری'],
    2: ['daal', 'daalo', 'dalo', 'dala', 'add', 'shamil', 'izafa', 'rakho', 'rakha', 'naya', 'nayi',
      'ڈالو', 'ڈالا', 'شامل', 'اضافہ', 'نیا', 'نئی', 'डालो', 'जोड़ो', 'नया'],
  },
  set_price: {
    3: ['qeemat', 'keemat', 'rate', 'price', 'قیمت', 'ریٹ', 'कीमत', 'दाम', 'daam', 'bhao', 'بھاؤ'],
    2: ['set', 'rakho', 'update', 'badlo', 'بدلو', 'لگاؤ'],
  },
  check_stock: {
    3: ['kitna', 'kitni', 'kitne', 'kinna', 'kinni', 'kitro', 'keetro', 'tsomra', 'somra',
      'کتنا', 'کتنی', 'کتنے', 'څومره', 'ڪيترو', 'कितना', 'कितनी', 'ਕਿੰਨਾ', 'chint'],
    2: ['baqi', 'bacha', 'bachi', 'bachay', 'remaining', 'available', 'mojood', 'maujood', 'left',
      'باقی', 'بچا', 'بچی', 'موجود', 'पड़ा', 'बचा', 'باقي'],
    1: ['stock', 'سٹاک', 'hai', 'hain', 'ہے', 'ہیں', 'है'],
  },
  low_stock: {
    3: ['kam', 'khatam', 'khatm', 'low', 'finish', 'finished', 'کم', 'ختم', 'कम', 'ख़त्म', 'ਖਤਮ'],
    1: ['stock', 'سٹاک', 'items', 'cheezain', 'چیزیں'],
  },
  record_expense: {
    3: ['kharcha', 'kharch', 'kharchay', 'expense', 'expenses', 'bill', 'خرچ', 'خرچہ', 'خرچے',
      'لګښت', 'बिल', 'खर्च', 'ਖਰਚ'],
    1: [...[]], // categories vote through EXPENSE_CATEGORIES below
  },
  record_income: {
    3: ['wasool', 'wasul', 'wusool', 'received', 'وصول', 'aamdani', 'آمدنی', 'income', 'आमदनी'],
    2: ['mila', 'mil', 'mile', 'milay', 'aaye', 'aya', 'ملے', 'ملا', 'आया', 'मिले'],
  },
  record_payment_in: {
    3: ['wapas', 'واپس', 'adaigi', 'ادائیگی', 'payment', 'جمع', 'jama', 'utar', 'اتار'],
    2: ['wasool', 'وصول', 'diye', 'دیے', 'دیئے'],
    1: ['udhaar', 'ادھار', 'khata', 'کھاتا'],
  },
  check_dues: {
    3: ['baqaya', 'baqaaya', 'بقایا', 'dues', 'due', 'lena', 'lene', 'لینا', 'لینے', 'outstanding',
      'بقاياجات', 'receivable'],
    2: ['udhaar', 'udhar', 'ادھار', 'قرض', 'qarz', 'khata', 'کھاتا', 'उधार'],
    1: ['kitna', 'کتنا'],
  },
  report_summary: {
    3: ['hisab', 'hisaab', 'حساب', 'report', 'رپورٹ', 'summary', 'khulasa', 'خلاصہ', 'हिसाब',
      'रिपोर्ट', 'ਹਿਸਾਬ'],
    2: ['kaarobar', 'karobar', 'کاروبار', 'business', 'din', 'دن', 'ورځ', 'daily'],
  },
  report_profit: {
    3: ['nafa', 'munafa', 'profit', 'نفع', 'منافع', 'मुनाफ़ा', 'मुनाफा', 'ਮੁਨਾਫ਼ਾ', 'kamaya',
      'kamai', 'کمایا', 'کمائی'],
  },
  report_sales: {
    3: ['sales', 'sels', 'bikri', 'بکری', 'بِکری', 'بيڪري', 'ਵਿਕਰੀ', 'बिक्री'],
    2: ['sale', 'فروخت', 'total', 'کل', 'kul', 'कुल', 'turnover'],
  },
  list_products: {
    3: ['saman', 'samaan', 'سامان', 'items', 'products', 'فہرست', 'fehrist', 'list', 'सामान',
      'catalogue', 'catalog'],
  },
  undo_last: {
    3: ['undo', 'galat', 'ghalat', 'mistake', 'cancel', 'mansookh', 'غلط', 'منسوخ', 'ग़लत',
      'cancel_kro', 'mitao', 'مٹاؤ', 'delete', 'حذف'],
    1: ['pichla', 'last', 'پچھلا', 'آخری', 'akhri'],
  },
  help: {
    3: ['help', 'madad', 'مدد', 'मदद', 'guide', 'rehnumai', 'رہنمائی', 'commands'],
    1: ['kya', 'کیا', 'kar', 'sakte'],
  },
  greeting: {
    3: ['salam', 'assalam', 'assalamualaikum', 'salaam', 'سلام', 'السلام', 'hello', 'hi', 'hey',
      'namaste', 'नमस्ते', 'ستړی'],
  },
};

/* ========================================================================== *
 * Grammar helpers
 * ========================================================================== */

/** Tokens meaning "money" - a number next to one of these is an amount. */
export const MONEY_WORDS = new Set(['rupay', 'rupaye', 'rupaya', 'rupee', 'rupees', 'rs', 'rupiya',
  'pkr', 'روپے', 'روپیہ', 'روپیے', 'روپۍ', 'رپے', 'रुपये', 'रुपए', 'ਰੁਪਏ', 'paisay', 'پیسے',
  'paise', 'taka', 'ka', 'ke', 'ki']);

/** Strict money markers (no grammatical particles) - higher confidence. */
export const STRICT_MONEY_WORDS = new Set(['rupay', 'rupaye', 'rupaya', 'rupee', 'rupees', 'rs',
  'rupiya', 'pkr', 'روپے', 'روپیہ', 'روپیے', 'روپۍ', 'رپے', 'रुपये', 'रुपए', 'ਰੁਪਏ', 'paisay',
  'پیسے', 'paise']);

/** Phrases that mark the preceding number as a *per-unit rate*. */
export const RATE_MARKERS = new Set(['hisaab', 'hisab', 'حساب', 'per', 'fi', 'فی', 'prati', 'प्रति',
  'rate', 'ریٹ', 'each', 'wala', 'والا', 'والی', 'wali', 'ke_hisaab']);

/** Words marking a credit (udhaar) transaction. */
export const CREDIT_WORDS = new Set(['udhaar', 'udhar', 'uddhar', 'credit', 'ادھار', 'اُدھار',
  'قرض', 'qarz', 'khata', 'کھاتا', 'उधार', 'ਉਧਾਰ', 'baqaya', 'بقایا']);

/** Words marking an explicitly cash transaction. */
export const CASH_WORDS = new Set(['cash', 'naqd', 'نقد', 'کیش', 'नकद', 'نقدی']);

/** Markers that a nearby proper noun is a person (customer / supplier). */
export const PARTY_MARKERS = new Set(['ko', 'se', 'ne', 'ka', 'ki', 'ke', 'کو', 'سے', 'نے', 'کا',
  'کی', 'کے', 'को', 'से', 'ने', 'to', 'from', 'sahab', 'bhai', 'صاحب', 'بھائی']);

export const SUPPLIER_WORDS = new Set(['supplier', 'سپلائر', 'سپلائیر', 'wholesaler', 'arhti',
  'آڑھتی', 'distributor', 'ڈسٹریبیوٹر', 'company', 'کمپنی', 'dealer']);

export const CUSTOMER_WORDS = new Set(['customer', 'گاہک', 'گاہکوں', 'grahak', 'ग्राहक', 'client',
  'khareedar', 'خریدار']);

/**
 * Common expense categories. These both vote for `record_expense` and survive
 * as the human-readable label on the ledger entry ("bijli ka bill").
 */
export const EXPENSE_CATEGORIES = new Set(['bijli', 'bijlee', 'gas', 'kiraya', 'kirayah', 'rent',
  'salary', 'tankhwa', 'tanakhwah', 'transport', 'kiraye', 'chai_kharch', 'majdoori', 'mazdoori',
  'repair', 'marammat', 'petrol', 'diesel', 'phone', 'internet', 'tax', 'safai', 'pani',
  'بجلی', 'گیس', 'کرایہ', 'تنخواہ', 'مرمت', 'پٹرول', 'ٹرانسپورٹ', 'مزدوری', 'پانی', 'صفائی',
  'बिजली', 'किराया', 'तनख्वाह', 'पेट्रोल']);

/** Period words -> canonical period token. */
export const PERIOD_WORDS = {
  today: ['aaj', 'aj', 'ajj', 'آج', 'اڄ', 'نن', 'आज', 'ਅੱਜ', 'today'],
  yesterday: ['kal', 'kalh', 'guzishta', 'کل', 'گزشتہ', 'پرون', 'ڪالهه', 'कल', 'yesterday'],
  week: ['hafta', 'hafte', 'haftay', 'week', 'ہفتہ', 'ہفتے', 'اونۍ', 'हफ्ते', 'हफ्ता', 'weekly'],
  month: ['mahina', 'maheena', 'mahine', 'month', 'مہینہ', 'مہینے', 'میاشت', 'महीना', 'monthly'],
  all: ['kul', 'sab', 'total', 'کل', 'سب', 'all', 'overall', 'अब तक', 'ab'],
};

const PERIOD_LOOKUP = new Map();
for (const [period, words] of Object.entries(PERIOD_WORDS)) {
  for (const w of words) PERIOD_LOOKUP.set(w, period);
}
export const periodFor = (token) => PERIOD_LOOKUP.get(token) ?? null;

/**
 * Grammatical filler that can never be a product or a person's name.
 * Keeping this list honest is what lets the engine accept *unknown* product
 * names: anything that is not a stopword, number, unit or verb is a candidate.
 */
export const STOPWORDS = new Set([
  // Urdu / Hindi / Punjabi particles and auxiliaries
  'hai', 'hain', 'ha', 'hay', 'he', 'tha', 'thi', 'thay', 'the', 'hua', 'hui', 'huay', 'hue',
  'ka', 'ki', 'ke', 'ko', 'se', 'ne', 'mein', 'me', 'main', 'par', 'pe', 'aur', 'ya', 'bhi',
  'wala', 'wali', 'walay', 'kuch', 'sab', 'ab', 'to', 'tou', 'hi', 'ji', 'jee', 'yeh', 'ye',
  'woh', 'wo', 'is', 'us', 'kar', 'karo', 'kiya', 'kia', 'karna', 'liye', 'liya', 'lia', 'diya',
  'diye', 'de', 'do', 'den', 'dena', 'raha', 'rahi', 'rahay', 'gaya', 'gai', 'gaye', 'jo',
  'please', 'plz', 'meri', 'mera', 'mere', 'apna', 'apni', 'total', 'ok',
  'batao', 'bata', 'batayen', 'bhejo', 'bhej', 'dikhao', 'dikha', 'dedo', 'dena', 'lena',
  'ho', 'hon', 'hona', 'rahe', 'rahay', 'kiye', 'kiya', 'hua', 'hui', 'huay', 'kon', 'kaun',
  'konsa', 'kaunsa', 'kis', 'kahan', 'kab', 'kyun', 'zara', 'phir', 'abhi', 'sirf', 'sab',
  'بتاؤ', 'بتائیں', 'بھیجو', 'دکھاؤ', 'ہو', 'رہے', 'کیے', 'ہوا', 'ہوئی', 'کون', 'کونسا',
  'کہاں', 'کب', 'کیوں', 'ذرا', 'صرف', 'अभी', 'बताओ', 'भेजो', 'दिखाओ', 'कौन',
  'ہے', 'ہیں', 'تھا', 'تھی', 'کا', 'کی', 'کے', 'کو', 'سے', 'نے', 'میں', 'پر', 'اور', 'یا', 'بھی',
  'والا', 'والی', 'کچھ', 'سب', 'اب', 'یہ', 'وہ', 'کر', 'کرو', 'کیا', 'لیے', 'لیا', 'دیا', 'دیے',
  'رہا', 'رہی', 'گیا', 'گئی', 'گئے', 'جی', 'میرا', 'میری', 'اپنا',
  'है', 'हैं', 'था', 'थी', 'का', 'की', 'के', 'को', 'से', 'ने', 'में', 'पर', 'और', 'या', 'भी',
  'यह', 'वह', 'कर', 'करो', 'किया', 'लिए', 'लिया', 'दिया', 'गया', 'गई', 'गए',
  'ਹੈ', 'ਦਾ', 'ਦੀ', 'ਦੇ', 'ਨੂੰ', 'ਤੋਂ', 'ਨੇ', 'ਵਿੱਚ', 'ਅਤੇ',
  'دی', 'دے', 'شته', 'مې', 'زما', 'آهي', 'ٿيو', 'ڪيو',
  // English fillers
  'the', 'a', 'an', 'of', 'for', 'at', 'on', 'in', 'and', 'or', 'is', 'are', 'was', 'were',
  'i', 'my', 'we', 'it', 'this', 'that', 'have', 'has', 'had', 'did', 'done', 'please', 'today',
]);

/** Verb-ish tokens: never treat these as a product name. */
export const VERB_TOKENS = new Set(
  Object.values(INTENT_KEYWORDS)
    .flatMap((groups) => Object.values(groups).flat())
    .filter((t) => !EXPENSE_CATEGORIES.has(t))
);

export default {
  LANGUAGES, DEFAULT_LANGUAGE, detectLanguage,
  isUnitToken, normalizeUnit, unitLabel, UNIT_CONVERSIONS,
  PRODUCTS, lookupProduct, isKnownProductToken, productLabel,
  INTENT_KEYWORDS, MONEY_WORDS, STRICT_MONEY_WORDS, RATE_MARKERS,
  CREDIT_WORDS, CASH_WORDS, PARTY_MARKERS, SUPPLIER_WORDS, CUSTOMER_WORDS,
  PERIOD_WORDS, periodFor, STOPWORDS, VERB_TOKENS, EXPENSE_CATEGORIES,
};
