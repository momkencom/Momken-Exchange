import { NextRequest, NextResponse } from 'next/server';
import {
  SUPPORTED_MCP_SCOPES,
  listPublicOAuthClients,
  MCP_TOOLS,
  MCP_RESOURCES,
  MCP_PROMPTS,
} from '@/apps/mcp-server/src/index';
import { ensureOAuthClientsHydrated, resolveMcpIssuerOrigin } from '@/lib/mcp-adapter';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  await ensureOAuthClientsHydrated();
  const origin = resolveMcpIssuerOrigin(req);
  return NextResponse.json(
    {
      issuer: origin,
      mcpEndpoint: `${origin}/api/mcp`,
      protectedResourceMetadataUrl: `${origin}/.well-known/oauth-protected-resource`,
      authorizationServerMetadataUrl: `${origin}/.well-known/oauth-authorization-server`,
      clients: listPublicOAuthClients(),
      supportedScopes: SUPPORTED_MCP_SCOPES,
      tools: MCP_TOOLS,
      resources: MCP_RESOURCES,
      prompts: MCP_PROMPTS,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
