import { NextResponse } from 'next/server';


/** OpenAI domain verification. Plain text from env; 404 until the value is set. */
export async function GET() {
  const value = process.env.OPENAI_APPS_CHALLENGE?.trim();
  if (!value) return new NextResponse('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  return new NextResponse(value, {
    status: 200,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}
