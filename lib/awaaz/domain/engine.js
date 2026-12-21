/**
 * Business engine - every operation the assistant can perform on the books.
 *
 * Each handler takes (ctx, slots) and returns a plain result object:
 *     { type, ...data, warnings: [] }
 * The reply layer turns that into a sentence in the owner's language, so the
 * business rules here stay free of any wording or channel concerns.
 */
import { round2 } from '../util/money.js';
import { todayISO, periodRange } from '../util/dates.js';
import { UNIT_CONVERSIONS, lookupProduct, productLabel } from '../nlu/lexicon.js';

/* ------------------------------ helpers ---------------------------------- */

const slug = (s) => String(s).toLowerCase().trim().replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_]/gu, '');

/** Convert `qty` expressed in `from` into the product's stock unit. */
export function convertQty(qty, from, to) {
  if (!from || !to || from === to) return { qty, converted: false };
  const direct = UNIT_CONVERSIONS[from];
  if (direct && direct.to === to) return { qty: round2(qty * direct.factor), converted: true };
  const reverse = UNIT_CONVERSIONS[to];
  if (reverse && reverse.to === from) return { qty: round2(qty / reverse.factor), converted: true };
  return { qty, converted: false, mismatch: true };
}

/**
 * Find the product the owner means, creating it on first mention so the shop
 * never has to be "set up" before use.
 */
export function resolveProduct(ctx, slots, { create = true } = {}) {
  const { store, business } = ctx;
  const spoken = slots.product;
  if (!spoken) return null;

  const key = slots.productKey ?? slug(spoken);
  let product = store.findProductByKey(business.id, key);

  if (!product && !slots.productKey) {
    // Loose match against the shop's own catalogue (handles "surf" vs "surf excel").
    const needle = String(spoken).toLowerCase();
    product = store.listProducts(business.id).find((p) => {
      const name = String(p.name).toLowerCase();
      return name === needle || name.includes(needle) || needle.includes(name);
    }) ?? null;
  }
  if (product || !create) return product;

  const canonicalUnit = slots.unit ?? lookupProduct(String(spoken).toLowerCase())?.unit ?? 'unit';
  return store.createProduct({
    business_id: business.id,
    name: spoken,
    canonical_key: key,
    unit: canonicalUnit,
    stock_qty: 0,
    sale_price: slots.unitPrice ?? null,
  });
}

function resolveParty(ctx, name, kind) {
  const { store, business } = ctx;
  if (!name) return null;
  return store.findParty(business.id, name, kind)
    ?? store.createParty({ business_id: business.id, name, kind, balance: 0 });
}

const warn = (list, code, data = {}) => { list.push({ code, ...data }); return list; };

/* --------------------------- inventory & sales ---------------------------- */

export function recordSale(ctx, slots) {
  const { store, business } = ctx;
  const warnings = [];
  const product = resolveProduct(ctx, slots);

  const { qty: stockQty, mismatch } = convertQty(slots.qty, slots.unit ?? product.unit, product.unit);
  if (mismatch) warn(warnings, 'unit_mismatch', { from: slots.unit, to: product.unit });

  let unitPrice = slots.unitPrice ?? null;
  let amount = slots.amount ?? null;
  if (amount == null && unitPrice != null) amount = round2(slots.qty * unitPrice);
  if (amount == null && product.sale_price != null) {
    unitPrice = product.sale_price;
    amount = round2(stockQty * unitPrice);
    warnings.push({ code: 'price_from_catalog', unitPrice });
  }
  if (unitPrice == null && amount != null && stockQty) unitPrice = round2(amount / stockQty);

  const before = product.stock_qty;
  const after = round2(before - stockQty);
  if (after < 0) warn(warnings, 'negative_stock', { shortfall: round2(-after), had: before });

  store.updateProduct(product.id, {
    stock_qty: after,
    sale_price: unitPrice ?? product.sale_price,
  });

  const isCredit = slots.paymentMode === 'credit';
  const party = isCredit || slots.party ? resolveParty(ctx, slots.party ?? 'walk-in', 'customer') : null;
  if (isCredit && party) {
    store.updateParty(party.id, { balance: round2(party.balance + amount) });
  }

  const tx = store.addTransaction({
    business_id: business.id,
    type: 'sale',
    product_id: product.id,
    product_name: product.name,
    qty: stockQty,
    unit: product.unit,
    unit_price: unitPrice,
    amount: amount ?? 0,
    party_id: party?.id ?? null,
    party_name: party?.name ?? null,
    payment_mode: isCredit ? 'credit' : 'cash',
  });

  return {
    type: 'sale_recorded',
    tx,
    product,
    qty: stockQty,
    unit: product.unit,
    unitPrice,
    amount: amount ?? 0,
    stockAfter: after,
    paymentMode: tx.payment_mode,
    party: party?.name ?? null,
    partyBalance: party ? round2(party.balance + (isCredit ? amount : 0)) : null,
    warnings,
  };
}

export function recordPurchase(ctx, slots) {
  const { store, business } = ctx;
  const warnings = [];
  const product = resolveProduct(ctx, slots);

  const { qty: stockQty, mismatch } = convertQty(slots.qty, slots.unit ?? product.unit, product.unit);
  if (mismatch) warn(warnings, 'unit_mismatch', { from: slots.unit, to: product.unit });

  let unitPrice = slots.unitPrice ?? null;
  let amount = slots.amount ?? null;
  if (amount == null && unitPrice != null) amount = round2(stockQty * unitPrice);
  if (unitPrice == null && amount != null && stockQty) unitPrice = round2(amount / stockQty);

  const after = round2(product.stock_qty + stockQty);
  store.updateProduct(product.id, { stock_qty: after, cost_price: unitPrice ?? product.cost_price });

  const isCredit = slots.paymentMode === 'credit';
  const party = slots.party ? resolveParty(ctx, slots.party, 'supplier') : null;
  if (isCredit && party && amount) {
    store.updateParty(party.id, { balance: round2(party.balance + amount) });
  }

  const tx = store.addTransaction({
    business_id: business.id,
    type: 'purchase',
    product_id: product.id,
    product_name: product.name,
    qty: stockQty,
    unit: product.unit,
    unit_price: unitPrice,
    amount: amount ?? 0,
    party_id: party?.id ?? null,
    party_name: party?.name ?? null,
    payment_mode: isCredit ? 'credit' : 'cash',
  });

  return {
    type: 'purchase_recorded',
    tx, product, qty: stockQty, unit: product.unit, unitPrice,
    amount: amount ?? 0, stockAfter: after, party: party?.name ?? null,
    paymentMode: tx.payment_mode, warnings,
  };
}

export function addStock(ctx, slots) {
  const { store } = ctx;
  const product = resolveProduct(ctx, slots);
  const { qty, mismatch } = convertQty(slots.qty, slots.unit ?? product.unit, product.unit);
  const after = round2(product.stock_qty + qty);
  store.updateProduct(product.id, {
    stock_qty: after,
    sale_price: slots.unitPrice ?? product.sale_price,
  });
  return {
    type: 'stock_added',
    product, qty, unit: product.unit, stockAfter: after,
    warnings: mismatch ? [{ code: 'unit_mismatch', from: slots.unit, to: product.unit }] : [],
  };
}

export function setPrice(ctx, slots) {
  const { store } = ctx;
  const product = resolveProduct(ctx, slots);
  store.updateProduct(product.id, { sale_price: slots.unitPrice });
  return { type: 'price_set', product, unitPrice: slots.unitPrice, unit: product.unit, warnings: [] };
}

export function checkStock(ctx, slots) {
  const { store, business } = ctx;
  if (!slots.product) {
    const products = store.listProducts(business.id);
    return { type: 'stock_list', products, warnings: [] };
  }
  const product = resolveProduct(ctx, slots, { create: false });
  if (!product) return { type: 'product_unknown', name: slots.product, warnings: [] };
  return { type: 'stock_report', product, warnings: [] };
}

export function lowStock(ctx) {
  const { store, business } = ctx;
  const products = store.listProducts(business.id);
  const low = products.filter((p) => p.stock_qty <= (p.low_stock || 0) || p.stock_qty <= 0
    || (p.low_stock === 0 && p.stock_qty < 5));
  return { type: 'low_stock', products: low, total: products.length, warnings: [] };
}

export function listProducts(ctx) {
  const { store, business } = ctx;
  return { type: 'product_list', products: store.listProducts(business.id), warnings: [] };
}

/* ------------------------------- accounts -------------------------------- */

export function recordExpense(ctx, slots) {
  const { store, business } = ctx;
  const tx = store.addTransaction({
    business_id: business.id, type: 'expense',
    amount: slots.amount, note: slots.label ?? null, payment_mode: 'cash',
  });
  return { type: 'expense_recorded', tx, amount: slots.amount, label: slots.label ?? null, warnings: [] };
}

export function recordIncome(ctx, slots) {
  const { store, business } = ctx;
  const tx = store.addTransaction({
    business_id: business.id, type: 'income',
    amount: slots.amount, note: slots.label ?? null, payment_mode: 'cash',
  });
  return { type: 'income_recorded', tx, amount: slots.amount, label: slots.label ?? null, warnings: [] };
}

/** Customer settles part of their udhaar. */
export function recordPaymentIn(ctx, slots) {
  const { store, business } = ctx;
  const party = resolveParty(ctx, slots.party, 'customer');
  const balanceAfter = round2(party.balance - slots.amount);
  store.updateParty(party.id, { balance: balanceAfter });
  const tx = store.addTransaction({
    business_id: business.id, type: 'payment_in', amount: slots.amount,
    party_id: party.id, party_name: party.name,
  });
  const warnings = balanceAfter < 0 ? [{ code: 'overpaid', excess: round2(-balanceAfter) }] : [];
  return { type: 'payment_in_recorded', tx, party, amount: slots.amount, balanceAfter, warnings };
}

/** The shop pays a supplier. */
export function recordPaymentOut(ctx, slots) {
  const { store, business } = ctx;
  const party = resolveParty(ctx, slots.party, 'supplier');
  const balanceAfter = round2(party.balance - slots.amount);
  store.updateParty(party.id, { balance: balanceAfter });
  const tx = store.addTransaction({
    business_id: business.id, type: 'payment_out', amount: slots.amount,
    party_id: party.id, party_name: party.name,
  });
  return { type: 'payment_out_recorded', tx, party, amount: slots.amount, balanceAfter, warnings: [] };
}

export function checkDues(ctx, slots) {
  const { store, business } = ctx;
  if (slots.party) {
    const customer = store.findParty(business.id, slots.party, 'customer');
    const supplier = store.findParty(business.id, slots.party, 'supplier');
    const party = (customer?.balance ? customer : null) ?? customer ?? supplier;
    if (!party) return { type: 'party_unknown', name: slots.party, warnings: [] };
    return { type: 'party_balance', party, warnings: [] };
  }
  const customers = store.listParties(business.id, 'customer').filter((p) => p.balance !== 0);
  const suppliers = store.listParties(business.id, 'supplier').filter((p) => p.balance !== 0);
  return {
    type: 'dues_summary',
    customers, suppliers,
    receivable: round2(customers.reduce((s, p) => s + p.balance, 0)),
    payable: round2(suppliers.reduce((s, p) => s + p.balance, 0)),
    warnings: [],
  };
}

/* -------------------------------- reports -------------------------------- */

/** Core aggregation shared by every report. */
export function aggregate(ctx, period = 'today') {
  const { store, business } = ctx;
  const range = periodRange(period);
  const rows = store.listTransactions(business.id, { from: range.from, to: range.to });

  const sum = (type) => round2(rows.filter((r) => r.type === type).reduce((s, r) => s + r.amount, 0));
  const sales = rows.filter((r) => r.type === 'sale');
  const salesTotal = round2(sales.reduce((s, r) => s + r.amount, 0));
  const cashSales = round2(sales.filter((r) => r.payment_mode === 'cash').reduce((s, r) => s + r.amount, 0));
  const creditSales = round2(salesTotal - cashSales);

  // Cost of goods sold, using each product's last known purchase price.
  // A product that was never purchased through the assistant has no cost, so
  // profit is reported over the *covered* share of sales and the gap is
  // flagged rather than silently assumed to be zero.
  const productsById = new Map(store.listProducts(business.id).map((p) => [p.id, p]));
  let cogs = 0;
  let coveredSales = 0;
  const uncosted = new Set();
  for (const s of sales) {
    const product = s.product_id ? productsById.get(s.product_id) : null;
    if (product?.cost_price != null && s.qty != null) {
      cogs += product.cost_price * s.qty;
      coveredSales += s.amount;
    } else if (s.amount > 0) {
      uncosted.add(s.product_name ?? 'other');
    }
  }
  cogs = round2(cogs);
  coveredSales = round2(coveredSales);
  const cogsKnown = uncosted.size === 0 && sales.length > 0;

  const purchases = sum('purchase');
  const expenses = sum('expense');
  const otherIncome = sum('income');
  const paymentsIn = sum('payment_in');
  const paymentsOut = sum('payment_out');

  const grossProfit = sales.length ? round2(coveredSales - cogs) : 0;
  const netProfit = round2(grossProfit + otherIncome - expenses);
  const profitCoverage = salesTotal > 0 ? round2(coveredSales / salesTotal) : 1;
  const cashIn = round2(cashSales + otherIncome + paymentsIn);
  const cashOut = round2(expenses + paymentsOut
    + round2(rows.filter((r) => r.type === 'purchase' && r.payment_mode === 'cash')
      .reduce((s, r) => s + r.amount, 0)));

  const byProduct = {};
  for (const s of sales) {
    const k = s.product_name ?? 'other';
    byProduct[k] ??= {
      name: k,
      key: s.product_id ? productsById.get(s.product_id)?.canonical_key ?? null : null,
      qty: 0, unit: s.unit, amount: 0, count: 0,
    };
    byProduct[k].qty = round2(byProduct[k].qty + (s.qty ?? 0));
    byProduct[k].amount = round2(byProduct[k].amount + s.amount);
    byProduct[k].count += 1;
  }
  const topProducts = Object.values(byProduct).sort((a, b) => b.amount - a.amount);

  return {
    period: range.period, from: range.from, to: range.to,
    salesTotal, salesCount: sales.length, cashSales, creditSales,
    purchases, expenses, otherIncome, paymentsIn, paymentsOut,
    cogs, cogsKnown, coveredSales, profitCoverage,
    uncostedProducts: [...uncosted], grossProfit, netProfit,
    cashIn, cashOut, netCash: round2(cashIn - cashOut),
    topProducts, transactions: rows.length,
  };
}

export function reportSummary(ctx, slots) {
  return { type: 'report_summary', report: aggregate(ctx, slots.period ?? 'today'), warnings: [] };
}
export function reportSales(ctx, slots) {
  return { type: 'report_sales', report: aggregate(ctx, slots.period ?? 'today'), warnings: [] };
}
export function reportProfit(ctx, slots) {
  const report = aggregate(ctx, slots.period ?? 'today');
  const warnings = report.uncostedProducts.length
    ? [{ code: 'cost_unknown', products: report.uncostedProducts, coverage: report.profitCoverage }]
    : [];
  return { type: 'report_profit', report, warnings };
}

/* --------------------------------- undo ---------------------------------- */

export function undoLast(ctx) {
  const { store, business } = ctx;
  const tx = store.lastTransaction(business.id);
  if (!tx) return { type: 'nothing_to_undo', warnings: [] };

  // Reverse the side effects of the transaction being removed.
  if (tx.product_id && tx.qty != null) {
    const product = store.listProducts(business.id).find((p) => p.id === tx.product_id);
    if (product) {
      const delta = tx.type === 'sale' ? tx.qty : -tx.qty;
      store.updateProduct(product.id, { stock_qty: round2(product.stock_qty + delta) });
    }
  }
  if (tx.party_id) {
    const party = store.listParties(business.id).find((p) => p.id === tx.party_id);
    if (party) {
      let delta = 0;
      if (tx.type === 'sale' && tx.payment_mode === 'credit') delta = -tx.amount;
      else if (tx.type === 'purchase' && tx.payment_mode === 'credit') delta = -tx.amount;
      else if (tx.type === 'payment_in' || tx.type === 'payment_out') delta = tx.amount;
      if (delta) store.updateParty(party.id, { balance: round2(party.balance + delta) });
    }
  }
  store.deleteTransaction(tx.id);
  return { type: 'undone', tx, warnings: [] };
}

/* ------------------------------- dispatcher ------------------------------ */

export const HANDLERS = {
  record_sale: recordSale,
  record_purchase: recordPurchase,
  add_stock: addStock,
  set_price: setPrice,
  check_stock: checkStock,
  low_stock: lowStock,
  list_products: listProducts,
  record_expense: recordExpense,
  record_income: recordIncome,
  record_payment_in: recordPaymentIn,
  record_payment_out: recordPaymentOut,
  check_dues: checkDues,
  report_summary: reportSummary,
  report_sales: reportSales,
  report_profit: reportProfit,
  undo_last: undoLast,
};

/** Execute an understood intent against the books. */
export function execute(ctx, intent, slots) {
  const handler = HANDLERS[intent];
  if (!handler) return { type: 'unsupported', intent, warnings: [] };
  return handler(ctx, slots ?? {});
}

export default { execute, HANDLERS, aggregate, resolveProduct, convertQty };
