import { getStore } from '@/lib/awaaz/db/index.js';
import { aggregate } from '@/lib/awaaz/domain/engine.js';
import config from '@/lib/awaaz/config.js';
import { DEMO_WA_ID, DEMO_CHANNEL } from '@/lib/shop.js';
import Dashboard from '@/components/Dashboard';

export const dynamic = 'force-dynamic';

export default function DashboardPage() {
  const store = getStore();
  const business = store.getOrCreateBusiness(DEMO_CHANNEL, DEMO_WA_ID);
  return (
    <Dashboard
      business={business}
      config={config}
      products={store.listProducts(business.id)}
      parties={store.listParties(business.id)}
      transactions={store.listTransactions(business.id).slice(-25).reverse()}
      messages={store.listMessages(business.id, 30)}
      today={aggregate({ store, business }, 'today')}
    />
  );
}
