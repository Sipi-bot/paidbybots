import { NextResponse } from 'next/server';
import { siteOrigin } from '@/lib/discovery-docs';
import { fullWellKnownManifest, loadWellKnownResources } from '@/lib/well-known-manifest';

// Full first-party x402 catalog, with complete descriptions. Same content that
// /.well-known/x402 served before it was limited to PaidByBots' own paid route.
export async function GET() {
  try {
    const origin = siteOrigin();
    const resources = await loadWellKnownResources(origin);
    return NextResponse.json(fullWellKnownManifest(resources, origin));
  } catch (error) {
    console.error('.well-known/x402.json error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
