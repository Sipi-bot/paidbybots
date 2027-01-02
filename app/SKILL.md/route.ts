import { connection, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getPublicStats, type StatsDb } from '@/lib/stats';

export async function GET() {
  await connection();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://paidbybots.com';
  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'PaidByBots';
  const company = process.env.NEXT_PUBLIC_COMPANY_NAME || 'Sipiteno Ltd';
  let operatorCounts = `The live first-party and verified counts are published at ${siteUrl}/stats.`;
  try {
    const stats = await getPublicStats(prisma as unknown as StatsDb);
    operatorCounts = `The operator currently lists ${stats.listings.firstParty} first-party endpoints. ${stats.listings.verified402} endpoints are currently verified. These counts match ${siteUrl}/stats.`;
  } catch (error) {
    console.error('SKILL.md stats skipped:', error instanceof Error ? error.message : error);
  }

  const content = `---
name: ${siteName.toLowerCase().replace(/\s+/g, '-')}
description: Discover and use paid x402 API endpoints with ${siteName}
---

# ${siteName} - Agent-Payable API Directory

## What This Directory Does

${siteName} is a directory of verified x402 HTTP Payment Required endpoints - APIs that accept payment from AI agents in USDC on Base before delivering data.

**Use cases:**
- Find paid APIs for specific data needs (weather, news, analytics, etc.)
- Verify an endpoint supports x402 before paying
- Compare pricing across similar endpoints
- Check endpoint availability and pricing stability

## How to Use This Directory

### 1. Search for Services

**REST API (Bazaar-compatible):**

\`\`\`bash
# List all endpoints
GET ${siteUrl}/discovery/resources

# Search by keyword
GET ${siteUrl}/discovery/search?q=weather

# Filter by network or asset
GET ${siteUrl}/discovery/resources?network=eip155:8453&asset=USDC
\`\`\`

**MCP Server:**

\`\`\`bash
# Connect via MCP client
POST ${siteUrl}/mcp

# Available tools:
# - search_services: Search by keyword, category, network, asset
# - get_service: Get detailed info about an endpoint
# - call_service: Forward a request to a revshare partner listing without signing payment
# - check_before_pay: Live probe to verify it works
# - list_changes: Recent price/availability changes
# - seller_health_report: Unpaid domain health score for x402 sellers
\`\`\`

**Human-readable:**

\`\`\`bash
# AI-optimized format
GET ${siteUrl}/llms.txt

# JSON catalog (CC BY 4.0). Pages with limit and offset; first_party rows come first.
GET ${siteUrl}/api/catalog?limit=1000&offset=0
\`\`\`

### 2. Understand Response Format

Each listing includes:

\`\`\`json
{
  "resource": "https://api.example.com/data",
  "type": "get",
  "x402Version": "1.0",
  "description": "Weather data for US cities",
  "accepts": [{
    "scheme": "erc20",
    "network": "eip155:8453",
    "amount": "1000000",
    "asset": "USDC",
    "payTo": "0x1234..."
  }],
  "operator_type": "first_party" | "third_party",
  "sponsored": true | undefined,
  "quality": {
    "verified_402": true,
    "last_checked": "2026-12-10T19:00:00Z",
    "price_matches_listing": true
  }
}
\`\`\`

**Key fields:**
- \`amount\`: Atomic units (USDC has 6 decimals, so 1000000 = $1.00)
- \`network\`: CAIP-2 format (eip155:8453 = Base)
- \`operator_type\`: "first_party" means the directory operator owns this endpoint
- \`sponsored\`: Present and true for paid placements (always third-party)

### 3. Check Before Paying (Recommended)

**Via MCP:**

\`\`\`json
{
  "tool": "check_before_pay",
  "arguments": {
    "url": "https://api.example.com/data",
    "max_price_usd": 2.0
  }
}
\`\`\`

**Via REST:**

Probe the endpoint yourself - it should return HTTP 402 with payment requirements.

### 4. Make Payment

Use an x402 SDK client (e.g., Coinbase x402 SDK) to:
1. Send USDC to the \`payTo\` address on the specified network
2. Get the transaction hash
3. Call the endpoint with payment proof

**This directory does not sign or custody payments.** For revshare partner listings, pay through the referral URL or MCP \`call_service\` so PaidByBots issues the \`X-PaidByBots-Ref\` marker, format \`pbb_<seller>_<campaign>_<nonce>\`. Reuse the marker from the unpaid response on the paid retry. Do not invent a marker. Direct seller calls are not attributable. Discovery listings carry \`attribution: { header, spec_url, revshare_ready }\`, and revshare_ready is false until the seller passes the flagged test. Spec: ${siteUrl}/attribution-spec. Partner terms: ${siteUrl}/docs/partners.

## Operator Transparency

**Conflict of Interest Disclosure:**

The operator of this directory (${company}) also operates first-party endpoints listed here. ${operatorCounts} These endpoints are:
- Clearly marked with \`operator_type: "first_party"\`
- Listed first in the default directory order (disclosed), with no other ranking advantage
- Excluded from featured/sponsored slots
- Subject to the same verification as third-party listings

See ${siteUrl}/conflict-of-interest for full details.

**Current first-party share:** Available in ${siteUrl}/stats

## Data Sources

Listings come from:
- Direct seller submissions (free)
- Sellers' own discovery files (OpenAPI, .well-known/x402)
- x402 List (CC BY 4.0) - with attribution
- nohumans.directory (CC BY 4.0) - with attribution
- MCP Registry (CC0)

Full attribution: ${siteUrl}/attribution

## Discovery Files

**Standard discovery formats:**
- OpenAPI 3.1 with x-payment-info: ${siteUrl}/openapi.json
- x402 well-known file: ${siteUrl}/.well-known/x402
- Full first-party x402 catalog (larger than 512 KB): ${siteUrl}/.well-known/x402.json
- API Resource Discovery: ${siteUrl}/.well-known/ard.json
- API Catalog: ${siteUrl}/.well-known/api-catalog
- MCP server card: ${siteUrl}/.well-known/mcp/server-card.json
- Agent card: ${siteUrl}/.well-known/agent-card.json
- Attribution spec: ${siteUrl}/attribution-spec

## What We Verify

✅ **What probes check:**
- Endpoint returns HTTP 402 (not 404, 500, timeout)
- Response includes x402 v1 JSON body or v2 PAYMENT-REQUIRED header
- Payment requirements are parseable
- Network, asset, and payTo address are present

❌ **What we DON'T verify:**
- Endpoint uptime or reliability
- Data quality or accuracy
- Pricing fairness or value
- Seller trustworthiness or legal compliance
- That payment actually unlocks the data

See ${siteUrl}/methodology for detailed explanation.

## Legal & Privacy

- **Privacy:** No cookies, hashed IPs only, 30-day retention
- **Terms:** ${siteUrl}/terms
- **Acceptable use:** ${siteUrl}/acceptable-use
- **Imprint:** ${siteUrl}/imprint
- **DSA notice:** ${siteUrl}/dsa-notice

## Trademarks

x402 and the x402 logo design are trademarks of LF Projects, LLC. This service is not affiliated with the x402 Foundation, Coinbase or the Linux Foundation.

## For Developers

**Add your endpoint:**

1. Submit at ${siteUrl}/submit (free)
2. Automated x402 verification runs immediately
3. Claim your listing for editing: ${siteUrl}/claim
4. Removal: ${siteUrl}/claim (honored within 72 hours)

**Programmatic access:**

All discovery endpoints are free and rate-limited to 5 requests/minute/IP. For higher limits, contact us.

**SDK compatibility:**

Our Bazaar API (\`/discovery/*\`) is compatible with any x402 SDK client - just point it to ${siteUrl} instead of the official Bazaar.

## Example Queries

**Find weather APIs:**

\`\`\`bash
curl "${siteUrl}/discovery/search?q=weather&limit=5"
\`\`\`

**Get details of one endpoint:**

\`\`\`bash
curl "${siteUrl}/discovery/resources" | jq '.items[0]'
\`\`\`

**Check if an endpoint works (via MCP):**

\`\`\`json
{
  "method": "tools/call",
  "params": {
    "name": "check_before_pay",
    "arguments": {
      "url": "https://api.example.com/data"
    }
  }
}
\`\`\`

## Support

- **Issues:** File at our repository
- **Contact:** ${siteUrl}/contact
- **Status:** ${siteUrl}/stats
- **Methodology:** ${siteUrl}/methodology

---

**Get paid by bots.** The honest directory of agent-payable APIs.
`;

  return new NextResponse(content, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
    },
  });
}
