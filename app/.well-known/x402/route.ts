import { NextResponse } from 'next/server';
import { siteOrigin } from '@/lib/discovery-docs';
import { compactWellKnownManifest, loadWellKnownResources } from '@/lib/well-known-manifest';

export async function GET() {
  try {
    const origin = siteOrigin();
    const resources = await loadWellKnownResources(origin);
    return NextResponse.json(compactWellKnownManifest(resources, origin));
  } catch (error) {
    console.error('.well-known/x402 error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
