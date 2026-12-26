import { NextResponse } from 'next/server';
import { apiCatalog } from '@/lib/discovery-docs';

export async function GET() {
  return NextResponse.json(apiCatalog(), {
    headers: {
      'Content-Type': 'application/linkset+json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
