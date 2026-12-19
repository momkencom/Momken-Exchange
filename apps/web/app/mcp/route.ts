import { NextRequest, NextResponse } from 'next/server';
import {
  MCP_PROTOCOL_VERSION,
  handleMcpJsonRpc,
  type JsonRpcRequest,
} from '@/apps/mcp-server/src/index';
import {
  authenticateAnyRequest,
  buildWwwAuthenticateHeader,
  createExchangeStoreMcpAdapter,
  resolveMcpIssuerOrigin,
} from '@/lib/mcp-adapter';

export const dynamic = 'force-dynamic';

const MCP_SCOPE_HINT =
  'mcp:tools mcp:mail.read mcp:mail.write mcp:mail.send mcp:calendar.read mcp:calendar.write mcp:contacts.read mcp:contacts.write mcp:tasks.read mcp:tasks.write mcp:notes.read mcp:notes.write mcp:admin.read mcp:admin.write mcp:setup';

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      Allow: 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers':
        'Content-Type, Authorization, X-API-Key, X-Setup-Token, X-Vanguard-Token, Accept, Mcp-Session-Id',
      'Cache-Control': 'no-store',
    },
  });
}

export async function DELETE(req: NextRequest) {
  const origin = resolveMcpIssuerOrigin(req);
  const verified = await authenticateAnyRequest(req);
  if (!verified.ok) {
    return NextResponse.json(
      { error: 'invalid_token', error_description: verified.error },
      {
        status: 401,
        headers: {
          'WWW-Authenticate': buildWwwAuthenticateHeader({
            origin,
            error: 'invalid_token',
            errorDescription: verified.error,
            scope: MCP_SCOPE_HINT,
          }),
        },
      }
    );
  }
  return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(req: NextRequest) {
  const origin = resolveMcpIssuerOrigin(req);
  const verified = await authenticateAnyRequest(req);

  if (!verified.ok) {
    return NextResponse.json(
      {
        error: 'invalid_token',
        error_description: verified.error,
      },
      {
        status: 401,
        headers: {
          'WWW-Authenticate': buildWwwAuthenticateHeader({
            origin,
            error: 'invalid_token',
            errorDescription: verified.error,
            scope: MCP_SCOPE_HINT,
          }),
        },
      }
    );
  }

  const accept = req.headers.get('accept') ?? '';
  if (accept.includes('text/event-stream')) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        const endpointEvent = `event: endpoint\ndata: ${JSON.stringify({
          endpoint: `${origin}/mcp`,
          protocolVersion: MCP_PROTOCOL_VERSION,
          tenant: verified.token.org,
          authMethod: verified.authMethod,
        })}\n\n`;
        controller.enqueue(encoder.encode(endpointEvent));
        controller.close();
      },
    });
    return new NextResponse(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
      },
    });
  }

  return NextResponse.json({
    protocolVersion: MCP_PROTOCOL_VERSION,
    endpoint: `${origin}/mcp`,
    transport: 'streamable-http',
    authenticated: true,
    authMethod: verified.authMethod,
    organizationId: verified.token.org,
    subject: verified.token.sub,
    clientId: verified.token.clientId,
    scopes: verified.token.scopes,
  });
}

export async function POST(req: NextRequest) {
  const origin = resolveMcpIssuerOrigin(req);
  const verified = await authenticateAnyRequest(req);

  if (!verified.ok) {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32001,
          message: verified.error,
        },
      },
      {
        status: 401,
        headers: {
          'WWW-Authenticate': buildWwwAuthenticateHeader({
            origin,
            error: 'invalid_token',
            errorDescription: verified.error,
            scope: MCP_SCOPE_HINT,
          }),
        },
      }
    );
  }

  try {
    const rpcBody = (await req.json()) as JsonRpcRequest;
    const adapter = createExchangeStoreMcpAdapter();
    const result = await handleMcpJsonRpc({
      request: rpcBody,
      token: verified.token,
      adapter,
    });

    if (result.httpStatus === 202 || !result.body) {
      return new NextResponse(null, { status: 202 });
    }

    const headers: Record<string, string> = {
      'Cache-Control': 'no-store',
    };

    if (result.httpStatus === 403 && result.insufficientScope) {
      headers['WWW-Authenticate'] = buildWwwAuthenticateHeader({
        origin,
        error: 'insufficient_scope',
        errorDescription: `Requires scope ${result.insufficientScope}`,
        scope: result.insufficientScope,
      });
    }

    return NextResponse.json(result.body, {
      status: result.httpStatus,
      headers,
    });
  } catch (err) {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32700,
          message: err instanceof Error ? err.message : 'Parse error',
        },
      },
      { status: 400 }
    );
  }
}
