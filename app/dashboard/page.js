import { redirect } from 'next/navigation';
import { getStore } from '@/lib/awaaz/db/index.js';
import { aggregate } from '@/lib/awaaz/domain/engine.js';
import { getSession } from '@/lib/dal.js';
import { DEMO_CHANNEL } from '@/lib/shop.js';
import Dashboard from '@/components/Dashboard';

export default async function DashboardPage() {
  // Checked here as well as in middleware: the page must not rely on it.
  const session = await getSession();
  if (session?.role !== 'owner') redirect('/login?next=/dashboard');

  const store = getStore();
  const business = store.getOrCreateBusiness(DEMO_CHANNEL, session.shop);
  return (
    <Dashboard
      business={{ wa_id: business.wa_id, language: business.language }}
      products={store.listProducts(business.id)}
      parties={store.listParties(business.id)}
      transactions={store.listTransactions(business.id).slice(-25).reverse()}
      messages={store.listMessages(business.id, 30).map(({ id, direction, text }) => ({ id, direction, text }))}
      today={aggregate({ store, business }, 'today')}
    />
  );
}
