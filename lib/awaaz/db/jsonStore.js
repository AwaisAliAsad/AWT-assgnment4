/**
 * Zero-dependency fallback store: keeps the same interface as the SQLite
 * driver but persists to a single JSON file. Used automatically when the
 * runtime does not provide `node:sqlite` (Node < 22.5), or when
 * STORE_DRIVER=json. Good enough for a single-shop demo; SQLite is the
 * production path.
 */
import fs from 'node:fs';
import path from 'node:path';
import { shortId } from '../util/id.js';
import { inRange } from '../util/dates.js';

const now = () => new Date().toISOString();
const EMPTY = { businesses: [], products: [], parties: [], transactions: [], sessions: [], messages: [] };

export function createJsonStore({ file }) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let data = { ...EMPTY };
  if (fs.existsSync(file)) {
    try { data = { ...EMPTY, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* start fresh */ }
  }

  let flushTimer = null;
  const persist = () => {
    clearTimeout(flushTimer);
    flushTimer = setTimeout(() => fs.writeFileSync(file, JSON.stringify(data, null, 2)), 20);
  };
  const flushNow = () => {
    clearTimeout(flushTimer);
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
  };
  const patchInto = (row, patch) => {
    if (!row) return null;
    Object.assign(row, patch, { updated_at: now() });
    persist();
    return { ...row };
  };

  return {
    driver: 'json',

    getOrCreateBusiness(channel, waId, defaults = {}) {
      const found = data.businesses.find((b) => b.channel === channel && b.wa_id === waId);
      if (found) return { ...found };
      const row = {
        id: shortId('BIZ'), channel, wa_id: waId,
        name: defaults.name ?? null, owner_name: defaults.owner_name ?? null,
        language: defaults.language ?? 'ur', created_at: now(),
      };
      data.businesses.push(row);
      persist();
      return { ...row };
    },
    updateBusiness(id, patch) {
      return patchInto(data.businesses.find((b) => b.id === id), patch);
    },

    listProducts(businessId) {
      return data.products.filter((p) => p.business_id === businessId)
        .sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ ...p }));
    },
    findProductByKey(businessId, key) {
      const p = data.products.find((x) => x.business_id === businessId && x.canonical_key === key);
      return p ? { ...p } : null;
    },
    createProduct(p) {
      const row = {
        id: shortId('PRD'), business_id: p.business_id, name: p.name, canonical_key: p.canonical_key,
        unit: p.unit ?? 'unit', stock_qty: p.stock_qty ?? 0, cost_price: p.cost_price ?? null,
        sale_price: p.sale_price ?? null, low_stock: p.low_stock ?? 0, updated_at: now(),
      };
      data.products.push(row);
      persist();
      return { ...row };
    },
    updateProduct(id, patch) {
      return patchInto(data.products.find((p) => p.id === id), patch);
    },

    listParties(businessId, kind) {
      return data.parties
        .filter((p) => p.business_id === businessId && (!kind || p.kind === kind))
        .sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ ...p }));
    },
    findParty(businessId, name, kind) {
      const p = data.parties.find((x) => x.business_id === businessId && x.kind === kind
        && x.name.toLowerCase() === String(name).toLowerCase());
      return p ? { ...p } : null;
    },
    createParty(p) {
      const row = {
        id: shortId('PTY'), business_id: p.business_id, name: p.name,
        kind: p.kind, balance: p.balance ?? 0, updated_at: now(),
      };
      data.parties.push(row);
      persist();
      return { ...row };
    },
    updateParty(id, patch) {
      return patchInto(data.parties.find((p) => p.id === id), patch);
    },

    addTransaction(tx) {
      const row = {
        id: shortId(tx.type === 'sale' ? 'SAL' : tx.type === 'purchase' ? 'PUR' : 'TXN'),
        business_id: tx.business_id, type: tx.type,
        product_id: tx.product_id ?? null, product_name: tx.product_name ?? null,
        qty: tx.qty ?? null, unit: tx.unit ?? null, unit_price: tx.unit_price ?? null,
        amount: tx.amount ?? 0, party_id: tx.party_id ?? null, party_name: tx.party_name ?? null,
        payment_mode: tx.payment_mode ?? 'cash', note: tx.note ?? null,
        created_at: tx.created_at ?? now(),
      };
      data.transactions.push(row);
      persist();
      return { ...row };
    },
    listTransactions(businessId, { from, to, type } = {}) {
      let rows = data.transactions.filter((t) => t.business_id === businessId);
      if (from && to) rows = rows.filter((r) => inRange(r.created_at, from, to));
      if (type) rows = rows.filter((r) => (Array.isArray(type) ? type.includes(r.type) : r.type === type));
      return rows.sort((a, b) => a.created_at.localeCompare(b.created_at)).map((r) => ({ ...r }));
    },
    deleteTransaction(id) {
      data.transactions = data.transactions.filter((t) => t.id !== id);
      persist();
    },
    lastTransaction(businessId) {
      const rows = data.transactions.filter((t) => t.business_id === businessId);
      return rows.length ? { ...rows[rows.length - 1] } : null;
    },

    getPending(businessId) {
      return data.sessions.find((s) => s.business_id === businessId)?.pending ?? null;
    },
    setPending(businessId, pending) {
      const existing = data.sessions.find((s) => s.business_id === businessId);
      if (existing) Object.assign(existing, { pending, updated_at: now() });
      else data.sessions.push({ business_id: businessId, pending, updated_at: now() });
      persist();
    },

    logMessage(m) {
      const row = {
        id: shortId('MSG'), business_id: m.business_id, direction: m.direction,
        kind: m.kind ?? 'text', text: m.text ?? null, language: m.language ?? null,
        intent: m.intent ?? null, created_at: now(),
      };
      data.messages.push(row);
      persist();
      return { ...row };
    },
    listMessages(businessId, limit = 50) {
      return data.messages.filter((m) => m.business_id === businessId).slice(-limit).map((m) => ({ ...m }));
    },

    reset(businessId) {
      for (const t of ['transactions', 'products', 'parties', 'messages']) {
        data[t] = data[t].filter((r) => r.business_id !== businessId);
      }
      data.sessions = data.sessions.filter((s) => s.business_id !== businessId);
      persist();
    },
    close() { flushNow(); },
  };
}

export default createJsonStore;
