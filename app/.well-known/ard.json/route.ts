import { NextResponse } from 'next/server';
import { ardDocument } from '@/lib/discovery-docs';

export async function GET() {
  return NextResponse.json(ardDocument(), {
    headers: { 'Cache-Control': 'public, max-age=300' },
  });
}
