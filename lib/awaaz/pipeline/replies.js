/**
 * Reply generation.
 *
 * Turns an engine result (or a clarifying question) into a short WhatsApp
 * message in the owner's own language. Urdu and English are complete; Hindi,
 * Pashto, Sindhi and Punjabi cover the high-frequency messages and fall back
 * to Urdu - which every speaker in the target market also reads - for the
 * long tail. Saraiki and Balochi share the Urdu templates by design.
 */
import { formatMoney, formatQty, round2 } from '../util/money.js';
import { unitLabel, productLabel } from '../nlu/lexicon.js';

/** Template lookup order per language. */
const FALLBACK = {
  ur: ['ur', 'en'],
  hi: ['hi', 'ur', 'en'],
  ps: ['ps', 'ur', 'en'],
  sd: ['sd', 'ur', 'en'],
  pa: ['pa', 'ur', 'en'],
  skr: ['skr', 'ur', 'en'],
  bal: ['bal', 'ur', 'en'],
  en: ['en', 'ur'],
};

/* ========================================================================== *
 * Templates
 * ========================================================================== */

const T = {};

/* ------------------------------- Urdu ------------------------------------ */
T.ur = {
  sale_recorded: (v) => `✅ فروخت درج ہو گئی۔\n🧾 ${v.qty} ${v.product}${v.rate ? ` — ${v.rate}` : ''}\n💰 کل: ${v.amount}${v.credit ? `\n📒 ادھار: ${v.party} (کل بقایا ${v.partyBalance})` : ''}\n📦 باقی ${v.product}: ${v.stockAfter}`,
  purchase_recorded: (v) => `✅ خریداری درج ہو گئی۔\n🧾 ${v.qty} ${v.product}${v.rate ? ` — ${v.rate}` : ''}\n💰 کل: ${v.amount}\n📦 اسٹاک اب: ${v.stockAfter}`,
  stock_added: (v) => `📦 اسٹاک میں ${v.qty} ${v.product} شامل کر دیا۔\nاب کل: ${v.stockAfter}`,
  price_set: (v) => `🏷️ ${v.product} کی قیمت ${v.rate} مقرر کر دی۔`,
  stock_report: (v) => `📦 ${v.product}: ${v.stockAfter} موجود ہے۔${v.rate ? `\n🏷️ قیمت: ${v.rate}` : ''}`,
  stock_list: (v) => `📦 اسٹاک:\n${v.lines}`,
  product_unknown: (v) => `❓ "${v.name}" آپ کے سامان میں درج نہیں۔ پہلے اسٹاک شامل کریں۔`,
  low_stock: (v) => (v.lines ? `⚠️ یہ چیزیں کم ہو رہی ہیں:\n${v.lines}` : `✅ کوئی چیز کم نہیں، سب ٹھیک ہے۔`),
  product_list: (v) => (v.lines ? `🗂️ آپ کا سامان:\n${v.lines}` : `🗂️ ابھی کوئی سامان درج نہیں۔`),
  expense_recorded: (v) => `🧾 خرچ درج: ${v.amount}${v.label ? ` (${v.label})` : ''}\n📉 آج کا کل خرچ: ${v.todayExpense}`,
  income_recorded: (v) => `💵 آمدنی درج: ${v.amount}${v.label ? ` (${v.label})` : ''}`,
  payment_in_recorded: (v) => `💵 ${v.party} سے ${v.amount} وصول ہو گئے۔\n📒 باقی بقایا: ${v.balanceAfter}`,
  payment_out_recorded: (v) => `💸 ${v.party} کو ${v.amount} ادا کر دیے۔\n📒 باقی واجب: ${v.balanceAfter}`,
  party_balance: (v) => `📒 ${v.party}: ${v.balanceLine}`,
  party_unknown: (v) => `❓ "${v.name}" کا کوئی کھاتہ نہیں ملا۔`,
  dues_summary: (v) => `📒 کھاتہ:\n🟢 لوگوں سے لینے ہیں: ${v.receivable}\n🔴 دینے ہیں: ${v.payable}${v.lines ? `\n\n${v.lines}` : ''}`,
  report_summary: (v) => `📊 ${v.periodLabel} کا حساب\n──────────────\n🛒 فروخت: ${v.sales} (${v.salesCount} سودے)\n   نقد ${v.cashSales} • ادھار ${v.creditSales}\n📥 خریداری: ${v.purchases}\n🧾 خرچ: ${v.expenses}\n💹 منافع: ${v.profit}\n💰 نقد میں فرق: ${v.netCash}${v.top ? `\n\n🏆 سب سے زیادہ: ${v.top}` : ''}`,
  report_sales: (v) => `🛒 ${v.periodLabel} کی فروخت: ${v.sales}\n📦 ${v.salesCount} سودے (نقد ${v.cashSales}، ادھار ${v.creditSales})${v.lines ? `\n\n${v.lines}` : ''}`,
  report_profit: (v) => `💹 ${v.periodLabel} کا منافع\n🛒 فروخت: ${v.sales}\n📥 لاگت: ${v.cogs}\n➖ خرچ: ${v.expenses}\n──────────────\n✅ خالص منافع: ${v.netProfit}`,
  undone: (v) => `↩️ پچھلا اندراج منسوخ کر دیا (${v.what})۔`,
  nothing_to_undo: () => `ℹ️ منسوخ کرنے کے لیے کچھ نہیں ہے۔`,
  unsupported: () => `🤔 یہ کام ابھی میں نہیں کر سکتا۔ "مدد" بھیجیں۔`,

  ask_product: () => `❓ کون سی چیز؟ براہِ کرم نام بتائیں۔`,
  ask_qty: (v) => `❓ ${v.product ? `${v.product} ` : ''}کتنی مقدار؟ (مثلاً: دس کلو)`,
  ask_amount: () => `❓ رقم کتنی ہے؟ (مثلاً: دو ہزار روپے)`,
  ask_price: (v) => `❓ ${v.product ? `${v.product} کا ` : ''}ریٹ کیا تھا؟ (مثلاً: ایک سو اسی روپے فی کلو)`,
  ask_party: () => `❓ کس کے نام؟ گاہک کا نام بتائیں۔`,
  ask_generic: () => `❓ تھوڑی وضاحت کر دیں؟`,
  confirm_action: (v) => `🤔 میں نے سمجھا: ${v.summary}\nکیا یہ درست ہے؟ (ہاں / نہیں)`,
  confirm_cancelled: () => `👍 ٹھیک ہے، کچھ درج نہیں کیا۔`,
  not_understood: () => `❓ معاف کیجیے، سمجھ نہیں آیا۔ دوبارہ بولیں — مثلاً "دس کلو چینی ایک سو اسی روپے کلو بیچی"۔`,
  gave_up: () => `👍 کوئی بات نہیں، بعد میں بتا دیجیے گا۔ کچھ درج نہیں کیا۔`,
  greeting: () => `السلام علیکم! 🌙 میں آپ کا کاروباری اسسٹنٹ ہوں۔\nبس بول کر بتائیں — فروخت، خریداری، اسٹاک یا حساب۔\nمثلاً: "دس کلو چینی ایک سو اسی روپے کلو بیچی"`,
  help: () => `🗣️ آپ یہ کہہ سکتے ہیں:\n• "دس کلو چینی ایک سو اسی روپے کلو بیچی"\n• "پچاس کلو آٹا خریدا"\n• "چینی کتنی باقی ہے؟"\n• "علی کو دو کلو چاول ادھار دیے"\n• "علی سے پانچ سو وصول ہوئے"\n• "بجلی کا بل دو ہزار"\n• "آج کا حساب بتاؤ"\n• "غلط ہو گیا، منسوخ کرو"`,

  warn_negative_stock: (v) => `⚠️ خبردار: ${v.product} کا اسٹاک ${v.shortfall} کم پڑ گیا — اندراج پھر بھی ہو گیا۔`,
  warn_unit_mismatch: (v) => `ℹ️ اکائی ${v.from} سے ${v.to} میں بدل دی گئی۔`,
  warn_price_from_catalog: (v) => `ℹ️ پرانا ریٹ ${v.rate} استعمال کیا۔`,
  warn_cost_unknown: (v) => `ℹ️ ${v.products} کی خرید قیمت معلوم نہیں، اس لیے منافع تخمینی ہے۔`,
  warn_overpaid: (v) => `ℹ️ ${v.excess} زیادہ آ گئے — اب یہ آپ کے ذمے ہیں۔`,
};

/* ------------------------------ English ---------------------------------- */
T.en = {
  sale_recorded: (v) => `✅ Sale recorded.\n🧾 ${v.qty} ${v.product}${v.rate ? ` — ${v.rate}` : ''}\n💰 Total: ${v.amount}${v.credit ? `\n📒 On credit: ${v.party} (owes ${v.partyBalance})` : ''}\n📦 ${v.product} left: ${v.stockAfter}`,
  purchase_recorded: (v) => `✅ Purchase recorded.\n🧾 ${v.qty} ${v.product}${v.rate ? ` — ${v.rate}` : ''}\n💰 Total: ${v.amount}\n📦 Stock now: ${v.stockAfter}`,
  stock_added: (v) => `📦 Added ${v.qty} ${v.product} to stock.\nTotal now: ${v.stockAfter}`,
  price_set: (v) => `🏷️ Price of ${v.product} set to ${v.rate}.`,
  stock_report: (v) => `📦 ${v.product}: ${v.stockAfter} in stock.${v.rate ? `\n🏷️ Price: ${v.rate}` : ''}`,
  stock_list: (v) => `📦 Stock:\n${v.lines}`,
  product_unknown: (v) => `❓ "${v.name}" is not in your items yet. Add stock first.`,
  low_stock: (v) => (v.lines ? `⚠️ Running low:\n${v.lines}` : `✅ Nothing is running low.`),
  product_list: (v) => (v.lines ? `🗂️ Your items:\n${v.lines}` : `🗂️ No items recorded yet.`),
  expense_recorded: (v) => `🧾 Expense recorded: ${v.amount}${v.label ? ` (${v.label})` : ''}\n📉 Today's expenses: ${v.todayExpense}`,
  income_recorded: (v) => `💵 Income recorded: ${v.amount}${v.label ? ` (${v.label})` : ''}`,
  payment_in_recorded: (v) => `💵 Received ${v.amount} from ${v.party}.\n📒 Still due: ${v.balanceAfter}`,
  payment_out_recorded: (v) => `💸 Paid ${v.amount} to ${v.party}.\n📒 Still payable: ${v.balanceAfter}`,
  party_balance: (v) => `📒 ${v.party}: ${v.balanceLine}`,
  party_unknown: (v) => `❓ No account found for "${v.name}".`,
  dues_summary: (v) => `📒 Accounts:\n🟢 Receivable: ${v.receivable}\n🔴 Payable: ${v.payable}${v.lines ? `\n\n${v.lines}` : ''}`,
  report_summary: (v) => `📊 ${v.periodLabel} summary\n──────────────\n🛒 Sales: ${v.sales} (${v.salesCount} deals)\n   cash ${v.cashSales} • credit ${v.creditSales}\n📥 Purchases: ${v.purchases}\n🧾 Expenses: ${v.expenses}\n💹 Profit: ${v.profit}\n💰 Net cash: ${v.netCash}${v.top ? `\n\n🏆 Top seller: ${v.top}` : ''}`,
  report_sales: (v) => `🛒 ${v.periodLabel} sales: ${v.sales}\n📦 ${v.salesCount} deals (cash ${v.cashSales}, credit ${v.creditSales})${v.lines ? `\n\n${v.lines}` : ''}`,
  report_profit: (v) => `💹 ${v.periodLabel} profit\n🛒 Sales: ${v.sales}\n📥 Cost: ${v.cogs}\n➖ Expenses: ${v.expenses}\n──────────────\n✅ Net profit: ${v.netProfit}`,
  undone: (v) => `↩️ Last entry cancelled (${v.what}).`,
  nothing_to_undo: () => `ℹ️ There is nothing to undo.`,
  unsupported: () => `🤔 I cannot do that yet. Send "help".`,

  ask_product: () => `❓ Which item? Please say the name.`,
  ask_qty: (v) => `❓ How much ${v.product ?? ''}? (e.g. ten kilos)`,
  ask_amount: () => `❓ What is the amount? (e.g. two thousand rupees)`,
  ask_price: (v) => `❓ What was the rate${v.product ? ` for ${v.product}` : ''}? (e.g. 180 rupees per kg)`,
  ask_party: () => `❓ For whom? Please say the customer's name.`,
  ask_generic: () => `❓ Could you say that again with a little more detail?`,
  confirm_action: (v) => `🤔 I understood: ${v.summary}\nIs that correct? (yes / no)`,
  confirm_cancelled: () => `👍 Alright, nothing was recorded.`,
  not_understood: () => `❓ Sorry, I did not catch that. Try: "sold ten kilos of sugar at 180 per kilo".`,
  gave_up: () => `👍 No problem, nothing was recorded. Tell me again whenever you like.`,
  greeting: () => `👋 Hello! I am your business assistant.\nJust speak - sales, purchases, stock or accounts.\nFor example: "sold 10 kg sugar at 180 per kg"`,
  help: () => `🗣️ You can say:\n• "sold 10 kg sugar at 180 per kg"\n• "bought 50 kg flour"\n• "how much sugar is left?"\n• "gave Ali 2 kg rice on credit"\n• "received 500 from Ali"\n• "electricity bill 2000"\n• "today's summary"\n• "that was wrong, undo"`,

  warn_negative_stock: (v) => `⚠️ Note: ${v.product} stock went short by ${v.shortfall} - the entry was still recorded.`,
  warn_unit_mismatch: (v) => `ℹ️ Converted ${v.from} to ${v.to}.`,
  warn_price_from_catalog: (v) => `ℹ️ Used the last known rate ${v.rate}.`,
  warn_cost_unknown: (v) => `ℹ️ No purchase price for ${v.products}, so profit is an estimate.`,
  warn_overpaid: (v) => `ℹ️ ${v.excess} extra received - you now owe that back.`,
};

/* ------------------------------- Hindi ----------------------------------- */
T.hi = {
  warn_negative_stock: (v) => `⚠️ ध्यान दें: ${v.product} का स्टॉक ${v.shortfall} कम पड़ गया — एंट्री फिर भी दर्ज है।`,
  warn_unit_mismatch: (v) => `ℹ️ इकाई ${v.from} से ${v.to} में बदली गई।`,
  warn_price_from_catalog: (v) => `ℹ️ पिछला भाव ${v.rate} इस्तेमाल किया।`,
  warn_cost_unknown: (v) => `ℹ️ ${v.products} की खरीद कीमत मालूम नहीं, मुनाफ़ा अनुमानित है।`,
  warn_overpaid: (v) => `ℹ️ ${v.excess} ज़्यादा मिले — अब यह आपके ज़िम्मे हैं।`,
  sale_recorded: (v) => `✅ बिक्री दर्ज हो गई।\n🧾 ${v.qty} ${v.product}${v.rate ? ` — ${v.rate}` : ''}\n💰 कुल: ${v.amount}${v.credit ? `\n📒 उधार: ${v.party} (बाकी ${v.partyBalance})` : ''}\n📦 बचा ${v.product}: ${v.stockAfter}`,
  purchase_recorded: (v) => `✅ खरीद दर्ज हो गई।\n🧾 ${v.qty} ${v.product}${v.rate ? ` — ${v.rate}` : ''}\n💰 कुल: ${v.amount}\n📦 स्टॉक अब: ${v.stockAfter}`,
  stock_added: (v) => `📦 स्टॉक में ${v.qty} ${v.product} जोड़ दिया।\nअब कुल: ${v.stockAfter}`,
  stock_report: (v) => `📦 ${v.product}: ${v.stockAfter} बाकी है।${v.rate ? `\n🏷️ दाम: ${v.rate}` : ''}`,
  low_stock: (v) => (v.lines ? `⚠️ ये चीज़ें कम हो रही हैं:\n${v.lines}` : `✅ कुछ भी कम नहीं है।`),
  expense_recorded: (v) => `🧾 खर्च दर्ज: ${v.amount}${v.label ? ` (${v.label})` : ''}`,
  payment_in_recorded: (v) => `💵 ${v.party} से ${v.amount} मिल गए।\n📒 बाकी: ${v.balanceAfter}`,
  dues_summary: (v) => `📒 हिसाब:\n🟢 लेने हैं: ${v.receivable}\n🔴 देने हैं: ${v.payable}`,
  report_summary: (v) => `📊 ${v.periodLabel} का हिसाब\n🛒 बिक्री: ${v.sales} (${v.salesCount})\n📥 खरीद: ${v.purchases}\n🧾 खर्च: ${v.expenses}\n💹 मुनाफ़ा: ${v.profit}`,
  report_profit: (v) => `💹 ${v.periodLabel} का मुनाफ़ा: ${v.netProfit}\n🛒 बिक्री ${v.sales} • लागत ${v.cogs} • खर्च ${v.expenses}`,
  ask_product: () => `❓ कौन सी चीज़? नाम बताइए।`,
  ask_qty: (v) => `❓ ${v.product ?? ''} कितनी मात्रा? (जैसे: दस किलो)`,
  ask_price: (v) => `❓ ${v.product ? `${v.product} का ` : ''}भाव क्या था?`,
  ask_amount: () => `❓ रकम कितनी है?`,
  confirm_action: (v) => `🤔 मैंने समझा: ${v.summary}\nक्या यह सही है? (हाँ / नहीं)`,
  not_understood: () => `❓ माफ़ कीजिए, समझ नहीं आया। फिर से बोलिए।`,
  greeting: () => `🙏 नमस्ते! मैं आपका बिज़नेस असिस्टेंट हूँ। बस बोलिए - बिक्री, खरीद, स्टॉक या हिसाब।`,
};

/* ------------------------------- Pashto ---------------------------------- */
T.ps = {
  warn_negative_stock: (v) => `⚠️ پام: د ${v.product} ذخیره ${v.shortfall} کمه شوه — بیا هم ثبت شوه.`,
  warn_unit_mismatch: (v) => `ℹ️ واحد له ${v.from} څخه ${v.to} ته واوښت.`,
  warn_price_from_catalog: (v) => `ℹ️ پخوانۍ بیه ${v.rate} وکارول شوه.`,
  warn_cost_unknown: (v) => `ℹ️ د ${v.products} پیرود بیه معلومه نه ده، ګټه اټکلي ده.`,
  warn_overpaid: (v) => `ℹ️ ${v.excess} زیات راغلل.`,
  sale_recorded: (v) => `✅ پلورنه ثبت شوه.\n🧾 ${v.qty} ${v.product}${v.rate ? ` — ${v.rate}` : ''}\n💰 ټول: ${v.amount}\n📦 پاتې ${v.product}: ${v.stockAfter}`,
  purchase_recorded: (v) => `✅ پیرودنه ثبت شوه.\n🧾 ${v.qty} ${v.product}\n💰 ټول: ${v.amount}\n📦 ذخیره: ${v.stockAfter}`,
  stock_added: (v) => `📦 ${v.qty} ${v.product} ذخیرې ته اضافه شول.\nاوس ټول: ${v.stockAfter}`,
  stock_report: (v) => `📦 ${v.product}: ${v.stockAfter} شته.`,
  low_stock: (v) => (v.lines ? `⚠️ دا توکي کم دي:\n${v.lines}` : `✅ هیڅ شی کم نه دی.`),
  expense_recorded: (v) => `🧾 لګښت ثبت شو: ${v.amount}`,
  dues_summary: (v) => `📒 حساب:\n🟢 اخیستل: ${v.receivable}\n🔴 ورکول: ${v.payable}`,
  report_summary: (v) => `📊 د ${v.periodLabel} حساب\n🛒 پلورنه: ${v.sales}\n📥 پیرودنه: ${v.purchases}\n🧾 لګښت: ${v.expenses}\n💹 ګټه: ${v.profit}`,
  ask_product: () => `❓ کوم شی؟ نوم ووایاست.`,
  ask_qty: (v) => `❓ ${v.product ?? ''} څومره؟ (لکه: لس کیلو)`,
  ask_price: () => `❓ بیه څومره وه؟`,
  ask_amount: () => `❓ پیسې څومره دي؟`,
  confirm_action: (v) => `🤔 ما داسې واورېدل: ${v.summary}\nسمه ده؟ (هو / نه)`,
  not_understood: () => `❓ بخښنه غواړم، ونه پوهېدم. بیا یې ووایاست.`,
  greeting: () => `السلام علیکم! زه ستاسو د سوداګرۍ مرستیال یم. یوازې خبرې وکړئ.`,
};

/* ------------------------------- Sindhi ---------------------------------- */
T.sd = {
  warn_negative_stock: (v) => `⚠️ خبردار: ${v.product} جو اسٽاڪ ${v.shortfall} گھٽ ٿي ويو — داخلا پوءِ به ٿي وئي.`,
  warn_unit_mismatch: (v) => `ℹ️ ماپ ${v.from} مان ${v.to} ۾ تبديل ڪئي وئي.`,
  warn_price_from_catalog: (v) => `ℹ️ پراڻو اگھ ${v.rate} استعمال ڪيو.`,
  warn_cost_unknown: (v) => `ℹ️ ${v.products} جي خريد قيمت معلوم ناهي، نفعو اندازي سان آهي.`,
  warn_overpaid: (v) => `ℹ️ ${v.excess} وڌيڪ مليا.`,
  sale_recorded: (v) => `✅ وڪرو داخل ٿي ويو.\n🧾 ${v.qty} ${v.product}${v.rate ? ` — ${v.rate}` : ''}\n💰 ڪل: ${v.amount}\n📦 باقي ${v.product}: ${v.stockAfter}`,
  purchase_recorded: (v) => `✅ خريداري داخل ٿي وئي.\n🧾 ${v.qty} ${v.product}\n💰 ڪل: ${v.amount}\n📦 اسٽاڪ: ${v.stockAfter}`,
  stock_added: (v) => `📦 ${v.qty} ${v.product} اسٽاڪ ۾ شامل ڪيو.\nهاڻي ڪل: ${v.stockAfter}`,
  stock_report: (v) => `📦 ${v.product}: ${v.stockAfter} موجود آهي.`,
  low_stock: (v) => (v.lines ? `⚠️ هي شيون گھٽ ٿي رهيون آهن:\n${v.lines}` : `✅ ڪا به شيء گھٽ ناهي.`),
  expense_recorded: (v) => `🧾 خرچ داخل: ${v.amount}`,
  dues_summary: (v) => `📒 کاتو:\n🟢 وٺڻا آهن: ${v.receivable}\n🔴 ڏيڻا آهن: ${v.payable}`,
  report_summary: (v) => `📊 ${v.periodLabel} جو حساب\n🛒 وڪرو: ${v.sales}\n📥 خريد: ${v.purchases}\n🧾 خرچ: ${v.expenses}\n💹 نفعو: ${v.profit}`,
  ask_product: () => `❓ ڪهڙي شيء؟ مهرباني ڪري نالو ٻڌايو.`,
  ask_qty: (v) => `❓ ${v.product ?? ''} ڪيتري مقدار؟ (مثال: ڏهه ڪلو)`,
  ask_price: () => `❓ اگھ ڪيترو هو؟`,
  ask_amount: () => `❓ رقم ڪيتري آهي؟`,
  confirm_action: (v) => `🤔 مون سمجھيو: ${v.summary}\nڇا اهو صحيح آهي؟ (ها / نه)`,
  not_understood: () => `❓ معاف ڪجو، سمجھ ۾ نه آيو. ٻيهر ٻڌايو.`,
  greeting: () => `السلام عليڪم! مان توهان جو ڪاروباري مددگار آهيان. بس ڳالهايو.`,
};

/* ------------------------------ Punjabi ---------------------------------- */
T.pa = {
  warn_negative_stock: (v) => `⚠️ خیال رکھو: ${v.product} دا سٹاک ${v.shortfall} گھٹ ہو گیا — اندراج فیر وی ہو گیا۔`,
  warn_unit_mismatch: (v) => `ℹ️ اکائی ${v.from} توں ${v.to} وچ بدلی گئی۔`,
  warn_price_from_catalog: (v) => `ℹ️ پچھلا ریٹ ${v.rate} ورتیا۔`,
  warn_cost_unknown: (v) => `ℹ️ ${v.products} دی خرید قیمت پتہ نئیں، نفع اندازے نال اے۔`,
  warn_overpaid: (v) => `ℹ️ ${v.excess} ودھ آ گئے۔`,
  sale_recorded: (v) => `✅ وِکری درج ہو گئی۔\n🧾 ${v.qty} ${v.product}${v.rate ? ` — ${v.rate}` : ''}\n💰 کُل: ${v.amount}\n📦 بچیا ${v.product}: ${v.stockAfter}`,
  purchase_recorded: (v) => `✅ خرید درج ہو گئی۔\n🧾 ${v.qty} ${v.product}\n💰 کُل: ${v.amount}\n📦 سٹاک: ${v.stockAfter}`,
  stock_added: (v) => `📦 ${v.qty} ${v.product} سٹاک وچ پا دتا۔\nہُن کُل: ${v.stockAfter}`,
  stock_report: (v) => `📦 ${v.product}: ${v.stockAfter} پیا اے۔`,
  low_stock: (v) => (v.lines ? `⚠️ ایہہ چیزاں مُک رہیاں نیں:\n${v.lines}` : `✅ کوئی چیز گھٹ نئیں۔`),
  report_summary: (v) => `📊 ${v.periodLabel} دا حساب\n🛒 وِکری: ${v.sales}\n📥 خرید: ${v.purchases}\n🧾 خرچ: ${v.expenses}\n💹 نفع: ${v.profit}`,
  ask_qty: (v) => `❓ ${v.product ?? ''} کِنّی مقدار؟ (جیویں: دس کلو)`,
  ask_product: () => `❓ کیہڑی چیز؟ ناں دسو۔`,
  confirm_action: (v) => `🤔 میں سمجھیا: ${v.summary}\nکی ایہہ ٹھیک اے؟ (ہاں / نہیں)`,
  not_understood: () => `❓ معاف کرنا، سمجھ نئیں آیا۔ دوبارہ دسو۔`,
  greeting: () => `السلام علیکم! میں تہاڈا کاروباری اسسٹنٹ آں۔ بس بول کے دسو۔`,
};

/* ------------------------------- Saraiki --------------------------------- */
T.skr = {
  sale_recorded: (v) => `✅ وکری درج تھی گئی۔\n🧾 ${v.qty} ${v.product}${v.rate ? ` — ${v.rate}` : ''}\n💰 کل: ${v.amount}\n📦 بچیا ${v.product}: ${v.stockAfter}`,
  stock_report: (v) => `📦 ${v.product}: ${v.stockAfter} پیا ہے۔`,
  ask_qty: (v) => `❓ ${v.product ?? ''} کتنی مقدار ہِے؟ (مثلاً: ڈہ کلو)`,
  not_understood: () => `❓ معاف کرو، سمجھ کائنی آئی۔ ولدا ڳالھ کرو۔`,
  greeting: () => `السلام علیکم! میں تھاݙا کاروباری اسسٹنٹ ہاں۔ بس ڳالھ کرو۔`,
};

/* ========================================================================== *
 * View-model construction
 * ========================================================================== */

const PERIOD_LABEL = {
  ur: { today: 'آج', yesterday: 'کل', week: 'اس ہفتے', month: 'اس مہینے', all: 'اب تک' },
  hi: { today: 'आज', yesterday: 'कल', week: 'इस हफ़्ते', month: 'इस महीने', all: 'अब तक' },
  ps: { today: 'نن', yesterday: 'پرون', week: 'دې اونۍ', month: 'دې میاشتې', all: 'تر اوسه' },
  sd: { today: 'اڄ', yesterday: 'ڪالهه', week: 'هن هفتي', month: 'هن مهيني', all: 'هن وقت تائين' },
  pa: { today: 'اج', yesterday: 'کل', week: 'ایس ہفتے', month: 'ایس مہینے', all: 'ہُن تک' },
  en: { today: "Today's", yesterday: "Yesterday's", week: "This week's", month: "This month's", all: 'Overall' },
};
const periodLabel = (period, lang) =>
  (PERIOD_LABEL[lang] ?? PERIOD_LABEL.ur)[period] ?? (PERIOD_LABEL.en[period] ?? period);

/** Display name for a product in the owner's language. */
function nameOf(product, lang) {
  if (!product) return '';
  return productLabel(product.canonical_key, lang, product.name);
}

const qtyText = (qty, unit, lang) => `${formatQty(qty)} ${unitLabel(unit, lang)}`.trim();

/** Build the data object a template consumes. */
function viewModel(result, lang, ctx = {}) {
  const currency = ctx.currency;
  const v = {};
  const p = result.product;

  if (p) {
    v.product = nameOf(p, lang);
    v.stockAfter = qtyText(result.stockAfter ?? p.stock_qty, p.unit, lang);
  }
  if (result.qty != null) v.qty = qtyText(result.qty, result.unit ?? p?.unit, lang);
  if (result.amount != null) v.amount = formatMoney(result.amount, currency);
  if (result.unitPrice != null) {
    v.rate = `${formatMoney(result.unitPrice, currency)}/${unitLabel(result.unit ?? p?.unit, lang)}`;
  }
  if (result.party) v.party = result.party?.name ?? result.party;
  if (result.partyBalance != null) v.partyBalance = formatMoney(result.partyBalance, currency);
  if (result.balanceAfter != null) v.balanceAfter = formatMoney(Math.abs(result.balanceAfter), currency);
  if (result.label) v.label = result.label;
  v.credit = result.paymentMode === 'credit';
  return v;
}

const bullet = (s) => `• ${s}`;

/* ========================================================================== *
 * Public API
 * ========================================================================== */

/** Look a template up through the language fallback chain. */
export function template(key, lang) {
  for (const l of FALLBACK[lang] ?? FALLBACK.ur) {
    const fn = T[l]?.[key];
    if (fn) return fn;
  }
  return T.en[key] ?? null;
}

/** Render a single message key with arbitrary data. */
export function render(key, data = {}, lang = 'ur') {
  const fn = template(key, lang);
  return fn ? fn(data) : '';
}

/**
 * Render an engine result, including any warnings, as one WhatsApp message.
 * @returns {{text:string, key:string}}
 */
export function renderResult(result, ctx = {}) {
  const lang = ctx.language ?? 'ur';
  const currency = ctx.currency;
  const v = viewModel(result, lang, ctx);
  let key = result.type;

  switch (result.type) {
    case 'stock_list':
    case 'product_list': {
      v.lines = result.products
        .map((p) => bullet(`${nameOf(p, lang)} — ${qtyText(p.stock_qty, p.unit, lang)}`
          + (p.sale_price != null ? ` @ ${formatMoney(p.sale_price, currency)}` : '')))
        .join('\n');
      break;
    }
    case 'low_stock':
      v.lines = result.products
        .map((p) => bullet(`${nameOf(p, lang)} — ${qtyText(p.stock_qty, p.unit, lang)}`))
        .join('\n');
      break;
    case 'stock_report':
      v.rate = result.product.sale_price != null
        ? `${formatMoney(result.product.sale_price, currency)}/${unitLabel(result.product.unit, lang)}` : null;
      break;
    case 'product_unknown':
    case 'party_unknown':
      v.name = result.name;
      break;
    case 'expense_recorded':
      v.todayExpense = formatMoney(ctx.todayExpense ?? result.amount, currency);
      break;
    case 'party_balance': {
      const bal = result.party.balance;
      const amount = formatMoney(Math.abs(bal), currency);
      v.party = result.party.name;
      v.balanceLine = bal === 0
        ? (lang === 'en' ? 'account is clear' : 'کھاتہ صاف ہے')
        : result.party.kind === 'customer'
          ? (lang === 'en' ? `owes you ${amount}` : `آپ کو ${amount} دینے ہیں`)
          : (lang === 'en' ? `you owe ${amount}` : `آپ نے ${amount} دینے ہیں`);
      break;
    }
    case 'dues_summary':
      v.receivable = formatMoney(result.receivable, currency);
      v.payable = formatMoney(result.payable, currency);
      v.lines = [...result.customers.map((c) => bullet(`${c.name}: ${formatMoney(c.balance, currency)}`)),
        ...result.suppliers.map((s) => bullet(`${s.name}: -${formatMoney(s.balance, currency)}`))]
        .slice(0, 10).join('\n');
      break;
    case 'report_summary':
    case 'report_sales':
    case 'report_profit': {
      const r = result.report;
      v.periodLabel = periodLabel(r.period, lang);
      v.sales = formatMoney(r.salesTotal, currency);
      v.salesCount = r.salesCount;
      v.cashSales = formatMoney(r.cashSales, currency);
      v.creditSales = formatMoney(r.creditSales, currency);
      v.purchases = formatMoney(r.purchases, currency);
      v.expenses = formatMoney(r.expenses, currency);
      v.cogs = formatMoney(r.cogs, currency);
      v.profit = formatMoney(r.netProfit, currency);
      v.netProfit = formatMoney(r.netProfit, currency);
      v.netCash = formatMoney(r.netCash, currency);
      const label = (t) => (t.key ? productLabel(t.key, lang, t.name) : t.name);
      v.top = r.topProducts[0]
        ? `${label(r.topProducts[0])} (${formatMoney(r.topProducts[0].amount, currency)})` : null;
      v.lines = r.topProducts.slice(0, 5)
        .map((t) => bullet(`${label(t)}: ${formatQty(t.qty)} ${unitLabel(t.unit, lang)} — ${formatMoney(t.amount, currency)}`))
        .join('\n');
      break;
    }
    case 'undone':
      v.what = `${result.tx.type} ${formatMoney(result.tx.amount, currency)}`;
      break;
    default:
      break;
  }

  const parts = [render(key, v, lang)];
  for (const w of result.warnings ?? []) {
    const wkey = `warn_${w.code}`;
    const line = render(wkey, {
      ...v,
      shortfall: w.shortfall != null ? formatQty(w.shortfall) : undefined,
      from: w.from ? unitLabel(w.from, lang) : undefined,
      to: w.to ? unitLabel(w.to, lang) : undefined,
      rate: w.unitPrice != null ? formatMoney(w.unitPrice, currency) : v.rate,
      products: w.products?.join(', '),
      excess: w.excess != null ? formatMoney(w.excess, currency) : undefined,
    }, lang);
    if (line) parts.push(line);
  }
  return { text: parts.filter(Boolean).join('\n'), key };
}

/**
 * One-line restatement of a pending action, used by the confirmation question.
 */
export function summarise(intent, slots, lang = 'ur', currency = 'PKR') {
  const bits = [];
  const verbs = {
    ur: { record_sale: 'فروخت', record_purchase: 'خریداری', add_stock: 'اسٹاک', record_expense: 'خرچ', record_income: 'آمدنی', set_price: 'قیمت' },
    en: { record_sale: 'sale', record_purchase: 'purchase', add_stock: 'stock', record_expense: 'expense', record_income: 'income', set_price: 'price' },
  };
  const table = verbs[lang] ?? verbs.ur;
  bits.push(table[intent] ?? intent);
  if (slots.qty != null) bits.push(`${formatQty(slots.qty)} ${unitLabel(slots.unit, lang)}`);
  if (slots.product) bits.push(slots.product);
  if (slots.amount != null) bits.push(formatMoney(slots.amount, currency));
  else if (slots.unitPrice != null) bits.push(`${formatMoney(slots.unitPrice, currency)}/${unitLabel(slots.unit, lang)}`);
  if (slots.party) bits.push(`— ${slots.party}`);
  return bits.join(' ');
}

export default { render, renderResult, template, summarise };
