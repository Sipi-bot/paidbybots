import { NextRequest, NextResponse } from 'next/server';

function submitRedirect(request: NextRequest) {
  const destination = new URL('/submit', request.url);
  destination.search = request.nextUrl.search;
  return NextResponse.redirect(destination, 301);
}

export function GET(request: NextRequest) {
  return submitRedirect(request);
}

export function HEAD(request: NextRequest) {
  return submitRedirect(request);
}
