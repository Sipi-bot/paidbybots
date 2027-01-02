import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getPublicStats, type StatsDb } from '@/lib/stats';
import { licencePlainLines } from '@/lib/third-party-licences';
import { publicListingAnd } from '@/lib/listing-kind';

export async function GET() {
  try {
    const stats = await getPublicStats(prisma as unknown as StatsDb);
    const categories = await prisma.listing.groupBy({
      by: ['category'],
      where: publicListingAnd({ NOT: { category: null } }),
      _count: { _all: true },
    });
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://paidbybots.com';
    const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'PaidByBots';
    const verified = stats.listings.verified402;
    const firstPartyCount = stats.listings.firstParty;
    const thirdPartyCount = stats.listings.thirdParty;

    // Generate llms.txt format
    let content = `# ${siteName}

Get paid by bots: the honest directory of agent-payable APIs.

This directory lists verified paid API endpoints that use the x402 protocol.
x402 endpoints require payment (usually in USDC on Base) before delivering data.
Public listings are strictly Verified 402 endpoints. Free, keyed, queued, invalid, and unverified rows are tracked internally and are not public catalog rows.
Paid MCP servers that charge with x402 inside JSON-RPC (HTTP 200 plus a payment challenge) are listed as paid x402 (MCP).

## Discovery Endpoints

For programmatic access, use these machine-readable formats:

- Bazaar-compatible API: ${siteUrl}/discovery/resources and /discovery/search
- MCP server: ${siteUrl}/mcp
- OpenAPI 3.1: ${siteUrl}/openapi.json
- JSON catalog (CC BY 4.0), paged with limit and offset, first-party rows first: ${siteUrl}/api/catalog?limit=1000&offset=0
- Well-known file: ${siteUrl}/.well-known/x402
- Full first-party x402 catalog (larger than 512 KB): ${siteUrl}/.well-known/x402.json
- ARD format: ${siteUrl}/.well-known/ard.json
- Agent card: ${siteUrl}/.well-known/agent-card.json
- API catalog: ${siteUrl}/.well-known/api-catalog
- SKILL.md: ${siteUrl}/SKILL.md
- Attribution spec: ${siteUrl}/attribution-spec

## About

- Directory: ${siteUrl}
- Operator: ${process.env.NEXT_PUBLIC_COMPANY_NAME || 'Sipiteno Ltd'}
- Location: ${process.env.NEXT_PUBLIC_COMPANY_LOCATION || 'Larnaca, Cyprus'}
- Contact: ${process.env.NEXT_PUBLIC_CONTACT_EMAIL || '[contact email]'}

## Conflict of Interest Disclosure

This directory is operated by an entity that also operates paid endpoints. First-party endpoints are:
- Clearly marked with operator_type: "first_party"
- Excluded from featured/sponsored slots
- Listed first in the default directory order (disclosed), with no other ranking advantage
- Subject to the same rules as all other listings

See ${siteUrl}/conflict-of-interest for full details.

First-party share: ${stats.listings.firstPartyShare}% of all rows (${firstPartyCount} first-party, ${thirdPartyCount} third-party). Counts match ${siteUrl}/stats.

## Trademarks

x402 and the x402 logo design are trademarks of LF Projects, LLC.
This service is not affiliated with the x402 Foundation, Coinbase or the Linux Foundation.

## Data Sources & Attribution

Listings come from:
- Direct seller submissions
- Sellers' own published discovery files (OpenAPI, .well-known/x402)
- x402 List (CC BY 4.0) - https://x402-list.com
- nohumans.directory (CC BY 4.0) - https://nohumans.directory
- MCP Registry (CC0) - https://modelcontextprotocol.io/registry
${licencePlainLines().join('\n')}

Full attribution: ${siteUrl}/attribution

## Statistics

- Total verified endpoints: ${verified}
- First-party rows: ${firstPartyCount}
- Third-party rows: ${thirdPartyCount}
- Categories: ${categories.length}

## Categories

${categories.map((row) => `- ${row.category}: ${row._count._all} verified endpoints`).join('\n')}

## Submission

Submit your endpoint at ${siteUrl}/submit
- Free submission with automated verification
- Claim a listing for free at ${siteUrl}/claim
- Seller dashboard for claimed hosts, discovery counts, probe history, price drift: ${siteUrl}/dashboard
- Pricing for optional paid services: ${siteUrl}/pricing
- Verified x402 Market Dataset: ${siteUrl}/dataset
- One-click removal honored within 72 hours
- Longer machine-readable copy: ${siteUrl}/llms-full.txt
- Check an endpoint without paying: ${siteUrl}/check
- Free x402 seller health report: ${siteUrl}/health
- MCP client setup: ${siteUrl}/docs/mcp
- Partner revshare attribution: ${siteUrl}/docs/partners
- Attribution spec (X-PaidByBots-Ref): ${siteUrl}/attribution-spec

## For AI Agents

Use our Bazaar-compatible API or MCP server for programmatic access.
Each listing includes complete payment requirements in CAIP-2 format.

Key fields:
- resource: The API endpoint URL
- accepts[]: Payment options with network (CAIP-2), asset, amount (atomic), payTo
- operator_type: "first_party" or "third_party"
- sponsored: Present and true for paid placements
- source: Where the listing came from, with license
- attribution: { header: "X-PaidByBots-Ref", spec_url, revshare_ready }
  revshare_ready is false until a seller passes the flagged test in the spec.
  Each third-party catalog row also has referral_url = https://paidbybots.com/r/<listingId>.
  Paying through referral_url or MCP call_service is what lets PaidByBots see the payer wallet.
  A browser click on the listing page is logged as a click only and is not a paid call.
  Direct calls to the seller URL are not attributable.
  Do not invent a marker. The referral URL and MCP call_service issue one:
  pbb_<seller>_<campaign>_<nonce>. Commission needs that marker in the seller
  log plus a settled transaction hash. Signed receipts are a spec only, key
  publication pending.

Machine-readable formats are designed for SDK clients and agent frameworks.
See ${siteUrl}/SKILL.md for integration guide.

Before your agent pays a seller, run the free checks first:
- Pre-pay verdict from catalog truth (listed, verified 402, held, price fit): ${siteUrl}/api/spend-guard?endpoint=<url>
- Check an endpoint without paying it (live 402 challenge decoder): ${siteUrl}/check
- Onchain demand scan for a seller's payTo wallet: ${siteUrl}/api/demand?payTo=<wallet>
These are free PaidByBots APIs; they never spend the buyer's funds.

Merchants selling to agents: PayPal settled agent orders can arrive as one-time virtual cards
(Agentic Commerce Merchant Virtual Card Terms, 23 Nov 2026). Those payments are outside PayPal
Seller Protection and disputes go through card network chargeback. Evidence pack (checklist,
evidence template, chargeback response template), $29 one time: ${siteUrl}/agentic-chargeback-pack

Merchants on UCP platforms: the January 7, 2027 release ships two breaking changes (https-only
resource URLs, stricter cart-to-checkout) and pre-11.4 WooCommerce stores keep the agent switch
off. Readiness checklist + weekly monitoring log, $29 one time: ${siteUrl}/ucp-jan7-readiness

Agent operators that pay per call: flat Agent Monitor subscription, $19/month for unlimited
x402 can-i-pay pre-checks (live 402 challenge, price, payTo stability, catalog corroboration)
plus a payment receipt for every settled call, cancel anytime: ${siteUrl}/agent-monitor

x402 sellers with decayed listings: done-for-you Listing Repair, $299 one time. We repair the
challenge readability, payTo and rail fit, preview twin and catalog resubmission, include 30
days of Market Monitor, and guarantee the listing passes our own seller-safety check or a full
refund: ${siteUrl}/listing-repair

Case study of a $19 audit that found header description loss, preview drift and a stale catalog
sample on a live listing: ${siteUrl}/case-study

## Legal

- Privacy: ${siteUrl}/privacy
- Terms: ${siteUrl}/terms
- Acceptable use: ${siteUrl}/acceptable-use
- Methodology: ${siteUrl}/methodology
- Imprint: ${siteUrl}/imprint
`;

    return new NextResponse(content, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
      },
    });
  } catch (error) {
    console.error('llms.txt error:', error);
    return new NextResponse('Error generating llms.txt', { status: 500 });
  }
}
