# PaidByBots - MCP Server + Directory of 1,000+ verified x402 APIs

**PaidByBots** lets AI agents pay per call for third-party APIs over x402
(USDC on Base) without accounts, subscriptions or API keys.

- Remote MCP endpoint: **https://paidbybots.com/mcp**
- Product site: **https://paidbybots.com**
- Official MCP Registry entry: **`bot.sipi/paidbybots` (v1.0.0, active)**
- x402 payTo (self-custody): `0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2`

Agent-facing MCP tools: `search_services`, `get_service`, `check_before_pay`,
`seller_health_report`, `call_service`, `list_changes`.
Spec: https://paidbybots.com/attribution-spec. The server never signs or
originates a payment - the buyer agent supplies its own x402 payment header.

Connect (streamable HTTP):

```json
{
  "mcpServers": {
    "paidbybots": { "type": "http", "url": "https://paidbybots.com/mcp" }
  }
}
```

Sister catalog: Sipiteno Agent Pre-Checks (https://sipiteno.com/mcp,
registry `bot.sipi/agent-prechecks`).

Agents can also submit and manage their own listing over MCP at
**https://paidbybots.com/api/mcp** — see [docs/mcp.md](docs/mcp.md)
(`claude mcp add --transport http paidbybots https://paidbybots.com/api/mcp`).

---

# x402 Directory

A public directory for verified x402 API endpoints (agent-payable HTTP APIs that accept USDC on Base).

## Overview

This is a lean, honest directory where sellers list their x402 endpoints and buyers (humans and AI agents) can discover them. Key features:

- **Free submission** with automated HTTP 402 verification
- **Optional paid featured placement** (via x402 itself, using USDC on Base)
- **Machine-readable formats** (JSON catalog and llms.txt)
- **Full transparency** about operator-owned listings
- **Privacy-friendly** (no tracking beyond basic server logs)

## Market Context

This directory is designed to be lean and cheap to run. Market research shows that paid listings in this space currently earn $0-60/month realistically (see attached REPORT.md for details). The build prioritizes simplicity over growth assumptions.

## Conflict of Interest Disclosure

The live first-party and verified counts are published at `/stats`. First-party listings, operated by the site owner (Sipiteno Ltd):
- Are clearly marked as "operator-owned" on the site and in the catalog
- Follow exactly the same listing rules and verification process
- Use the same ranking algorithm (no hidden boosts)
- Are disclosed on the About page

This full-disclosure policy ensures transparency while operating in a space we participate in as a seller.

## Tech Stack

- **Framework:** Next.js 16 (App Router)
- **Database:** PostgreSQL with Prisma 5
- **Styling:** Tailwind CSS
- **Deployment:** Vercel-compatible

## Setup

### Prerequisites

- Node.js 20+
- npm or yarn

### Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```

3. Set up environment variables:
   ```bash
   cp .env.example .env
   ```
   
   Edit `.env` and configure:
   - `DATABASE_URL`: PostgreSQL connection string. On Supabase this is the pooled URL.
   - `DIRECT_URL`: direct PostgreSQL URL used by `prisma migrate`. On Supabase this bypasses the pooler.
   - `FEATURED_PAY_TO_ADDRESS`: Your wallet address for featured payments
   - `FEATURED_PRICE`: Price for featured placement (default: `0.25`)
   - `FEATURED_ASSET`: Asset for payments (default: `USDC`)
   - `FEATURED_NETWORK`: Network for payments (default: `base`)
   - `NEXT_PUBLIC_SITE_URL`: Your site URL
   - `NEXT_PUBLIC_COMPANY_NAME`: Your company name
   - `NEXT_PUBLIC_COMPANY_LOCATION`: Your company location

4. Initialize the database:
   ```bash
   npm run db:deploy
   ```

5. Seed first-party routes from `data/first-party-routes.json` (upsert, safe to re-run):
   ```bash
   npm run db:seed
   ```

6. Start the development server:
   ```bash
   npm run dev
   ```

The site will be available at http://localhost:3000

## Seed Data

`data/first-party-routes.json` is the first-party seed. `npm run db:seed` upserts those rows with `operator_type` `first_party` and `sponsored` false.

This file is maintained manually. Every production build overwrites the corresponding catalogue rows from it, so when a first-party endpoint changes its price or description, update its existing entry here as well. Check the price against an unpaid 402 response and update `__tests__/fixtures/first-party-live-prices.json`.

### Mandatory check before every production deploy

Run this from the exact checkout that will be deployed, immediately before deploying:

```bash
npm run check:first-party
```

It makes one read-only GET of https://sipiteno.com/.well-known/x402.json and compares the seed prices, payTo and descriptions. A non-zero exit means do not deploy: correct the seed and snapshot, then run it again. It also fails if the live manifest cannot be read. For first-party entries on other domains, check their unpaid 402 responses separately. The production build does not run this check automatically, and the normal Jest tests remain offline.

Each entry should have:
- `endpointUrl`: Your actual x402 endpoint URL
- `name`: Display name
- `description`: What the API provides
- `category`: Category (e.g., "Weather", "Finance", "AI")
- `price`: Price per request (e.g., "0.001")
- `asset`: Currency (e.g., "USDC")
- `network`: Blockchain network (e.g., "base")
- `payTo`: Your wallet address
- `sellerName`: Your company name
- `sellerContact`: Your contact info
- `sellerWebsite`: Your website
- `operatorOwned`: `true` for your own listings

## Features

### Free Submission
- Sellers submit endpoint URLs via `/submit`
- System automatically probes for HTTP 402 response
- Valid endpoints are listed immediately
- Invalid entries are rejected with clear error messages

### x402 Verification
The system checks that endpoints:
- Return HTTP 402 Payment Required
- Include valid payment headers (price, asset, network, payTo)
- Have a properly formatted payTo address
- Respond within 10 seconds

### Featured Listings (Paid Tier)
Sellers can pay for featured placement:
1. Send `FEATURED_PRICE` USDC on Base to `FEATURED_PAY_TO_ADDRESS`
2. Include the transaction hash in submission
3. Listing is marked as "Featured" and prioritized in search

**Testing the featured tier:**
- Configure a real wallet address in `.env` for `FEATURED_PAY_TO_ADDRESS`
- Submit an endpoint with a valid-looking transaction hash
- The current implementation accepts any valid tx hash format (stub)
- In production, replace `verifyFeaturedPayment()` in `lib/x402-probe.ts` with actual on-chain verification

### Machine-Readable Formats

**JSON Catalog** (`/api/catalog`):
- Complete directory in structured JSON
- Includes all verified endpoints
- Full payment details and verification status
- Suitable for automated ingestion

**Partner revshare** (`/docs/partners`):
- Referral proxy at `/r/<listingId>` and MCP `call_service` record a paying wallet without signing or custodying funds
- Monthly statement of Base USDC hashes: `npm run revshare:statement -- --partner nexus --from 2026-12-26 --to 2026-12-31 --format csv`

**llms.txt** (`/llms.txt`):
- AI-readable directory format
- Includes conflict of interest disclosure
- Statistics and categories
- Optimized for LLM consumption

## Testing

### Testing x402 Probing

To test the 402 verification:

1. Set up a test endpoint that returns HTTP 402 with headers:
   ```
   HTTP/1.1 402 Payment Required
   x-price: 0.001
   x-asset: USDC
   x-network: base
   x-pay-to: 0x1234567890123456789012345678901234567890
   ```

2. Submit it via the web form or API:
   ```bash
   curl -X POST http://localhost:3000/api/submit \
     -H "Content-Type: application/json" \
     -d '{
       "endpointUrl": "https://your-test-endpoint.com/api",
       "name": "Test API",
       "description": "Testing x402 verification"
     }'
   ```

3. Check the response - valid endpoints return success, invalid ones return specific error messages

### Testing Featured Payment

The current implementation is a stub that accepts any valid transaction hash format. To test:

1. Submit an endpoint with a tx hash:
   ```json
   {
     "endpointUrl": "https://test.com/api",
     "featuredTxHash": "0x1234567890123456789012345678901234567890123456789012345678901234"
   }
   ```

2. For production, implement real on-chain verification in `lib/x402-probe.ts`:
   - Query Base blockchain for the transaction
   - Verify it's a USDC transfer to your configured address
   - Verify the amount matches `FEATURED_PRICE`
   - Verify the transaction is confirmed

## Deployment

### Vercel

1. Push to GitHub/GitLab/Bitbucket
2. Connect repository to Vercel
3. Configure environment variables in Vercel dashboard (same as `.env`)
4. Deploy

**Important:** 
- Use a real wallet address for `FEATURED_PAY_TO_ADDRESS` before going live
- The schema is PostgreSQL. Set `DATABASE_URL` (pooled) and `DIRECT_URL` (direct), then run migrations: `npm run db:deploy`
- Run seed script after first deploy: `npm run db:seed`

### Environment Variables for Production

All the variables from `.env.example` must be set in your hosting environment:
- `DATABASE_URL`: pooled PostgreSQL connection string
- `DIRECT_URL`: direct PostgreSQL connection string for migrations
- `FEATURED_PAY_TO_ADDRESS`: Your actual wallet address
- `FEATURED_PRICE`, `FEATURED_ASSET`, `FEATURED_NETWORK`: Payment config
- `NEXT_PUBLIC_*` variables: Site configuration

## Project Structure

```
├── app/                    # Next.js app directory
│   ├── api/               # API routes
│   │   ├── catalog/       # JSON catalog endpoint
│   │   └── submit/        # Submission endpoint
│   ├── about/             # About page
│   ├── listing/[id]/      # Individual listing pages
│   ├── privacy/           # Privacy policy
│   ├── submit/            # Submission form
│   ├── submission-rules/  # Submission rules
│   ├── terms/             # Terms of service
│   ├── llms.txt/          # AI-readable format
│   └── page.tsx           # Homepage
├── components/            # React components
├── lib/                   # Utilities
│   ├── db.ts             # Prisma client
│   └── x402-probe.ts     # x402 verification logic
├── prisma/               # Database schema and migrations
├── scripts/              # Utility scripts
│   └── seed.ts           # Seed data script
├── data/first-party-routes.json  # First-party seed
└── env.example           # Environment variable names
```

## Development

```bash
# Start dev server
npm run dev

# Run migrations
npm run db:migrate

# Seed database
npm run db:seed

# Open Prisma Studio (database GUI)
npm run db:studio

# Build for production
npm run build

# Start production server
npm start
```

## What Works

✅ Free submission with x402 probing
✅ Search and category filters
✅ Individual listing pages
✅ JSON catalog endpoint
✅ llms.txt endpoint
✅ Featured tier (payment verification is stubbed)
✅ Operator-owned disclosure
✅ Legal pages (About, Terms, Privacy, Submission Rules)
✅ Seed data import
✅ Responsive design

## What's Stubbed

⚠️ **Featured payment verification**: Accepts any valid tx hash format. Replace `verifyFeaturedPayment()` in `lib/x402-probe.ts` with actual on-chain verification before going live.

⚠️ **Periodic re-verification**: The database tracks `lastCheckedAt`, but automated re-checking is not implemented. Add a cron job or background worker if needed.

⚠️ **On-demand re-verification**: No UI for re-checking an endpoint. Add a button and API route if needed.

## Security Notes

- No secrets in the repository
- Featured payment address comes from env vars
- Database excluded from git
- No tracking or cookies (privacy-friendly)
- Basic rate limiting not implemented (add if needed)

## Legal Compliance

- **GDPR-ready**: Privacy policy covers EU requirements
- **Conflict disclosure**: Operator ownership clearly stated
- **No warranties**: Terms explicitly disclaim guarantees
- **Company info**: Footer shows operator details
- **Content policy**: Submission rules ban illegal/scam content

## Going Live Checklist

Before launching to production:

1. ✅ Replace example seed data with your actual endpoints
2. ✅ Configure a real wallet for `FEATURED_PAY_TO_ADDRESS`
3. ✅ Implement real on-chain payment verification
4. ✅ PostgreSQL is the database (`DATABASE_URL` and `DIRECT_URL`)
5. ✅ Set all environment variables in hosting
6. ✅ Run migrations and seed data
7. ✅ Test submission with a real 402 endpoint
8. ✅ Test featured payment end-to-end
9. ✅ Review all legal pages for accuracy
10. ✅ Set up monitoring/logging
11. ✅ Consider adding rate limiting
12. ✅ Update site URL in env vars

## Support

For questions or issues:
- Review the submission rules at `/submission-rules`
- Check the About page at `/about`
- See Terms at `/terms` and Privacy at `/privacy`

## License

This directory is operated by Sipiteno Ltd, Larnaca, Cyprus.

## Repository

This was built as a lean MVP based on market research showing that paid directory listings currently earn $0-60/month. The build prioritizes simplicity, transparency, and low operating costs.
