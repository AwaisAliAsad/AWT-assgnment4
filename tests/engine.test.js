import test from 'node:test';
import assert from 'node:assert/strict';
import { createJsonStore } from '../lib/awaaz/db/jsonStore.js';
import { execute, aggregate, convertQty } from '../lib/awaaz/domain/engine.js';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

function freshCtx() {
  const store = createJsonStore({ file: path.join(os.tmpdir(), `awaaz-${randomUUID()}.json`) });
  const business = store.getOrCreateBusiness('test', `+9230${Math.random()}`);
  return { store, business };
}

test('purchase adds stock and remembers cost', () => {
  const ctx = freshCtx();
  const r = execute(ctx, 'record_purchase', { product: 'cheeni', productKey: 'sugar', qty: 50, unit: 'kg', unitPrice: 160 });
  assert.equal(r.stockAfter, 50);
  assert.equal(r.amount, 8000);
  assert.equal(ctx.store.findProductByKey(ctx.business.id, 'sugar').cost_price, 160);
});

test('sale reduces stock and totals correctly', () => {
  const ctx = freshCtx();
  execute(ctx, 'add_stock', { product: 'cheeni', productKey: 'sugar', qty: 50, unit: 'kg' });
  const r = execute(ctx, 'record_sale', { product: 'cheeni', productKey: 'sugar', qty: 10, unit: 'kg', unitPrice: 180, amount: 1800 });
  assert.equal(r.amount, 1800);
  assert.equal(r.stockAfter, 40);
});

test('selling more than available is recorded but warned about', () => {
  const ctx = freshCtx();
  execute(ctx, 'add_stock', { product: 'cheeni', productKey: 'sugar', qty: 5, unit: 'kg' });
  const r = execute(ctx, 'record_sale', { product: 'cheeni', productKey: 'sugar', qty: 10, unit: 'kg', unitPrice: 180 });
  assert.equal(r.stockAfter, -5);
  assert.ok(r.warnings.some((w) => w.code === 'negative_stock'));
});

test('credit sale builds the customer balance, payment clears it', () => {
  const ctx = freshCtx();
  execute(ctx, 'add_stock', { product: 'chawal', productKey: 'rice', qty: 20, unit: 'kg' });
  execute(ctx, 'record_sale', { product: 'chawal', productKey: 'rice', qty: 2, unit: 'kg', amount: 300, party: 'Ali', paymentMode: 'credit' });
  assert.equal(execute(ctx, 'check_dues', {}).receivable, 300);

  const pay = execute(ctx, 'record_payment_in', { party: 'Ali', amount: 200 });
  assert.equal(pay.balanceAfter, 100);
  assert.equal(execute(ctx, 'check_dues', {}).receivable, 100);
});

test('units are converted into the stock unit', () => {
  assert.deepEqual(convertQty(500, 'g', 'kg'), { qty: 0.5, converted: true });
  assert.deepEqual(convertQty(2, 'dozen', 'piece'), { qty: 24, converted: true });

  const ctx = freshCtx();
  execute(ctx, 'add_stock', { product: 'cheeni', productKey: 'sugar', qty: 5, unit: 'kg' });
  const r = execute(ctx, 'record_sale', { product: 'cheeni', productKey: 'sugar', qty: 500, unit: 'g', unitPrice: 0.2 });
  assert.equal(r.stockAfter, 4.5);
});

test('profit is sales minus cost minus expenses', () => {
  const ctx = freshCtx();
  execute(ctx, 'record_purchase', { product: 'cheeni', productKey: 'sugar', qty: 50, unit: 'kg', unitPrice: 160 });
  execute(ctx, 'record_sale', { product: 'cheeni', productKey: 'sugar', qty: 10, unit: 'kg', unitPrice: 180 });
  execute(ctx, 'record_expense', { amount: 500, label: 'bijli' });

  const r = aggregate(ctx, 'today');
  assert.equal(r.salesTotal, 1800);
  assert.equal(r.grossProfit, 200);   // 10 x (180 - 160)
  assert.equal(r.netProfit, -300);    // 200 - 500
  assert.equal(r.expenses, 500);
});

test('profit flags products whose cost is unknown', () => {
  const ctx = freshCtx();
  execute(ctx, 'record_sale', { product: 'chawal', productKey: 'rice', qty: 2, unit: 'kg', amount: 300 });
  const r = execute(ctx, 'report_profit', { period: 'today' });
  assert.ok(r.warnings.some((w) => w.code === 'cost_unknown'));
  assert.deepEqual(r.report.uncostedProducts, ['chawal']);
});

test('undo reverses stock and the ledger', () => {
  const ctx = freshCtx();
  execute(ctx, 'add_stock', { product: 'cheeni', productKey: 'sugar', qty: 50, unit: 'kg' });
  execute(ctx, 'record_sale', { product: 'cheeni', productKey: 'sugar', qty: 10, unit: 'kg', unitPrice: 180 });
  const undo = execute(ctx, 'undo_last', {});

  assert.equal(undo.type, 'undone');
  assert.equal(ctx.store.findProductByKey(ctx.business.id, 'sugar').stock_qty, 50);
  assert.equal(aggregate(ctx, 'today').salesTotal, 0);
});

test('undo of a credit sale also restores the customer balance', () => {
  const ctx = freshCtx();
  execute(ctx, 'record_sale', { product: 'chawal', productKey: 'rice', qty: 1, unit: 'kg', amount: 200, party: 'Ali', paymentMode: 'credit' });
  execute(ctx, 'undo_last', {});
  assert.equal(execute(ctx, 'check_dues', {}).receivable, 0);
});
