import { cookies } from 'next/headers';
import { validateAuthorizeRequest } from '@/apps/mcp-server/src/index';
import { getExchangeStore } from '@/lib/exchange-store';
import { LOCALE_STORAGE_KEY, type Locale } from '@/lib/i18n';
import { OAuthConsentClient } from '@/components/oauth/OAuthConsentClient';

export const dynamic = 'force-dynamic';

function pickParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function OAuthAuthorizePage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const cookieStore = await cookies();
  const locale: Locale = cookieStore.get(LOCALE_STORAGE_KEY)?.value === 'ar' ? 'ar' : 'en';
  const sp = await props.searchParams;

  const clientId = pickParam(sp.client_id) ?? '';
  const redirectUri = pickParam(sp.redirect_uri) ?? '';
  const responseType = pickParam(sp.response_type) ?? 'code';
  const scope = pickParam(sp.scope);
  const codeChallenge = pickParam(sp.code_challenge);
  const codeChallengeMethod = pickParam(sp.code_challenge_method) ?? 'S256';
  const state = pickParam(sp.state);

  const store = getExchangeStore();
  const tenants = Object.values(store).map((dataset) => ({
    organizationId: dataset.organization.id,
    organizationName: dataset.organization.name,
    primaryDomain: dataset.organization.primaryDomain,
    mailboxes: dataset.mailboxes
      .filter((mbx) => mbx.type === 'USER')
      .map((mbx) => ({
        id: mbx.id,
        primaryAddress: mbx.primaryAddress,
        displayName: mbx.displayName,
      })),
  }));

  if (!clientId && !redirectUri && !codeChallenge) {
    return (
      <OAuthConsentClient
        locale={locale}
        tenants={tenants}
        requestedScopes={[]}
      />
    );
  }

  const check = validateAuthorizeRequest({
    clientId,
    redirectUri,
    responseType,
    codeChallenge,
    codeChallengeMethod,
    scope,
  });

  if (!check.ok) {
    return (
      <OAuthConsentClient
        locale={locale}
        tenants={tenants}
        validationError={check.errorDescription}
        requestedScopes={[]}
      />
    );
  }

  return (
    <OAuthConsentClient
      locale={locale}
      tenants={tenants}
      clientId={check.client.clientId}
      clientName={check.client.clientName}
      redirectUri={check.redirectUri}
      requestedScopes={check.scopes}
      codeChallenge={check.codeChallenge}
      codeChallengeMethod={codeChallengeMethod}
      state={state}
    />
  );
}
