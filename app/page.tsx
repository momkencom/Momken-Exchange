import { getExchangeStore, getTenantDataset } from '@/lib/exchange-store';
import { NEST_DOMAIN_BOUNDARIES } from '@/apps/api/src/domain-boundaries';
import { ExchangeShell } from '@/components/exchange/ExchangeShell';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const store = getExchangeStore();
  const initialDataset = getTenantDataset('org_meridian')!;

  const organizations = Object.values(store).map((entry) => ({
    id: entry.organization.id,
    name: entry.organization.name,
    primaryDomain: entry.organization.primaryDomain,
    plan: entry.organization.plan,
  }));

  return (
    <ExchangeShell
      initialOrganizations={organizations}
      initialDataset={initialDataset}
      domainBoundaries={NEST_DOMAIN_BOUNDARIES}
    />
  );
}
