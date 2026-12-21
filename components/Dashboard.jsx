'use client';
import { useEffect, useState } from 'react';
import { formatWhatsApp } from '@/lib/format.js';

const money = (n) => `PKR ${Number(n ?? 0).toLocaleString()}`;

export default function Dashboard({ business, products, parties, transactions, messages, today }) {
  const [isOwner, setIsOwner] = useState(false);
  useEffect(() => setIsOwner(localStorage.getItem('awaaz_role') === 'owner'), []);

  async function reset() {
    if (!confirm("Clear this shop's books?")) return;
    await fetch('/api/admin/reset', { method: 'POST' });
    location.reload();
  }
  async function logout() {
    await fetch('/api/logout', { method: 'POST' });
    localStorage.clear();
    document.cookie = 'awaaz_role=; path=/; max-age=0';
    location.href = '/';
  }

  const receivable = parties.filter((p) => p.kind === 'customer').reduce((a, p) => a + p.balance, 0);
  const payable = parties.filter((p) => p.kind === 'supplier').reduce((a, p) => a + p.balance, 0);

  return (
    <main className="dash">
      <header className="topbar">
        <div className="brand"><span className="logo">🏪</span>
          <div><h1>Owner dashboard</h1><p>{business.wa_id} · {business.language}</p></div></div>
        <div className="actions">
          {isOwner && <button onClick={reset}>🗑️ Reset books</button>}
          <a href="/api/admin/export">⬇️ Export</a>
          <button onClick={logout}>Log out</button>
        </div>
      </header>

      <section className="cards">
        {[['Sales', money(today.salesTotal)], ['Purchases', money(today.purchases)],
          ['Expenses', money(today.expenses)], ['Profit', money(today.netProfit)],
          ['Receivable', money(receivable)], ['Payable', money(payable)]]
          .map(([k, v]) => <div className="card" key={k}><span>{k}</span><strong>{v}</strong></div>)}
      </section>

      <section className="dash-grid">
        <div>
          <h2>Stock</h2>
          <table className="grid"><thead><tr><th>Item</th><th>Stock</th><th>Price</th></tr></thead>
            <tbody>{products.map((p) => (
              <tr key={p.id}><td>{p.name}</td><td className="num">{p.stock_qty} {p.unit}</td>
                <td className="num">{p.sale_price != null ? money(p.sale_price) : '—'}</td></tr>))}
            </tbody></table>
          <h2>Ledger</h2>
          <table className="grid"><thead><tr><th>Type</th><th>Detail</th><th>Amount</th></tr></thead>
            <tbody>{transactions.map((t) => (
              <tr key={t.id}><td>{t.type.replace('_', ' ')}</td>
                <td>{[t.product_name, t.party_name, t.note].filter(Boolean).join(' · ') || '—'}</td>
                <td className="num">{money(t.amount)}</td></tr>))}
            </tbody></table>
        </div>
        <div>
          <h2>Recent WhatsApp messages</h2>
          <div className="chat static">
            {messages.map((m) => (
              <div key={m.id} className={`msg ${m.direction === 'in' ? 'out' : 'in'}`}
                dangerouslySetInnerHTML={{ __html: formatWhatsApp(m.text) }} />
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
