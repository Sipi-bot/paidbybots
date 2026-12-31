import { prisma } from '@/lib/db';
import { distributionBlastCheckout } from '@/lib/distribution-blast';
import { distributionBlastAvailability } from '@/lib/distribution-blast-availability';

const headers = {
  'Cache-Control': 'private, no-store, max-age=0',
  'X-Robots-Tag': 'noindex',
  'Referrer-Policy': 'no-referrer',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]!);
}

function notice(message: string, status: number, listing = '', full = false): Response {
  const subject = full ? 'Distribution Blast: waiting list' : 'Distribution Blast: check my tool';
  const mail = 'mailto:sales@sipiteno.com?subject=' + encodeURIComponent(subject) +
    '&body=' + encodeURIComponent('PaidByBots listing URL: ' + listing.slice(0, 2000));
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Distribution Blast | PaidByBots</title></head>' +
    '<body style="font-family:system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem;line-height:1.5">' +
    '<h1>Distribution Blast</h1><p>' + escapeHtml(message) + '</p>' +
    (full ? '<p>Email us to join the waiting list. We will contact you when a slot is free; joining costs nothing.</p>' : '') +
    '<p><a href="' + escapeHtml(mail) + '">' + (full ? 'Email us to join the waiting list' : 'Email sales@sipiteno.com') + '</a></p>' +
    '<p><a href="/boost#distribution-blast">Back to Distribution Blast</a></p></body></html>';
  return new Response(html, {
    status,
    headers: {
      ...headers,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  const checkout = distributionBlastCheckout();
  if (!checkout) return notice('Checkout for Distribution Blast is not open yet.', 503);
  const listing = new URL(request.url).searchParams.get('listing');
  try {
    const availability = await distributionBlastAvailability(prisma, listing);
    if (!availability.ok) {
      return notice(availability.message, availability.status, listing ?? '', availability.reason === 'full');
    }
    const url = new URL(checkout);
    if (/^[A-Za-z0-9_-]{1,200}$/.test(availability.listingId)) {
      url.searchParams.set('client_reference_id', availability.listingId);
    }
    return new Response(null, { status: 303, headers: { ...headers, Location: url.toString() } });
  } catch {
    return notice('We could not check Sponsored availability. Please try again later. You have not been charged.', 503, listing ?? '');
  }
}
