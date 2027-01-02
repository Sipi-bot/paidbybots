import { NextResponse } from 'next/server';
import { siteOrigin } from '@/lib/discovery-docs';
import { ownWellKnownManifest } from '@/lib/well-known-manifest';

export async function GET() {
  try {
    const origin = siteOrigin();
    return NextResponse.json(ownWellKnownManifest(origin), {
      headers: { Link: '<' + origin + '/.well-known/x402.json>; rel="related"' },
    });
  } catch (error) {
    console.error('.well-known/x402 error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
