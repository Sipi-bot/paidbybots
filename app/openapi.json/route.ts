import { NextRequest, NextResponse } from 'next/server';
import { logRequest } from '@/lib/access-log';
import { openApiDocument } from '@/lib/discovery-docs';

export async function GET(request: NextRequest) {
  await logRequest(request, { path: '/openapi.json', channel: 'openapi' });
  return NextResponse.json(openApiDocument(), {
    headers: { 'Cache-Control': 'public, max-age=300' },
  });
}
