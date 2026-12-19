import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function redirectToCanonicalMcp(req: NextRequest) {
  return new NextResponse(null, {
    status: 308,
    headers: {
      Location: `/mcp${req.nextUrl.search}`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function GET(req: NextRequest) {
  return redirectToCanonicalMcp(req);
}

export async function POST(req: NextRequest) {
  return redirectToCanonicalMcp(req);
}

export async function DELETE(req: NextRequest) {
  return redirectToCanonicalMcp(req);
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      Allow: 'GET, POST, DELETE, OPTIONS',
      'Cache-Control': 'no-store',
    },
  });
}
