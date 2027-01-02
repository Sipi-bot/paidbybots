# Deployment Guide

## Repository

**URL:** https://origin.cursor.com/git/maryan-kondratyuk/tmp-e8f90f7d1f8c52a4

This repository contains a complete x402 API directory. Before deploying to production, you should publish the repository with a proper name using:

```bash
# From the Cursor interface or CLI
cursor-cloud-publish-repo --url <repo-url> --name "<your-chosen-name>"
```

## What Works ✅

### Core Features
1. **Free Submission with x402 Probing**
   - Sellers submit endpoint URLs via `/submit`
   - System probes for HTTP 402 response
   - Validates x402 payment headers (price, asset, network, payTo)
   - Rejects invalid entries with clear error messages
   - Valid endpoints listed immediately

2. **Search and Filtering**
   - Full-text search across name, description, URL
   - Category filtering
   - Responsive listing cards
   - Clean, fast UI

3. **Individual Listing Pages**
   - Detailed endpoint information
   - Payment requirements
   - Seller information
   - Verification status
   - Operator-owned disclosure badge

4. **Machine-Readable Formats**
   - `/api/catalog` - JSON catalog with all verified endpoints
   - `/llms.txt` - AI-readable directory format
   - Both include conflict-of-interest disclosures

5. **Featured Listings (Paid Tier)**
   - Sellers can pay for featured placement
   - Payment via USDC on Base (configurable)
   - Featured listings clearly labeled as paid placement
   - Prioritized in search results

6. **Legal Pages**
   - About page with full operator disclosure
   - Terms of Service
   - Privacy Policy (GDPR-ready)
   - Submission Rules

7. **Operator Transparency**
   - Operator-owned listings clearly marked
   - Disclosure on About page
   - Badges on each operator listing
   - Same rules and ranking for all listings

## What's Stubbed ⚠️

### Featured Payment Verification
**Location:** `lib/x402-probe.ts`, function `verifyFeaturedPayment()`

**Current behavior:** Accepts any valid-looking transaction hash (0x followed by 64 hex characters)

**Production implementation needed:**
```typescript
// Replace the stub with real on-chain verification:
// 1. Query Base blockchain for the transaction
// 2. Verify it's a USDC transfer
// 3. Verify the recipient matches FEATURED_PAY_TO_ADDRESS
// 4. Verify the amount matches FEATURED_PRICE
// 5. Verify the transaction is confirmed

// Example using ethers.js:
import { ethers } from 'ethers';

const provider = new ethers.JsonRpcProvider('https://mainnet.base.org');
const tx = await provider.getTransaction(txHash);
// ... verify transfer details
```

**Testing without on-chain verification:**
- For testing, the stub works fine
- Just use any valid tx hash format: `0x1234...` (64 hex chars)

### Periodic Re-verification
**Status:** Database tracks `lastCheckedAt` and `checkStatus`, but no automated re-checking

**To implement:**
- Add a cron job or background worker
- Periodically call `probeX402Endpoint()` for existing listings
- Update `lastCheckedAt`, `checkStatus`, `checkMessage`
- Optionally notify sellers if endpoint becomes invalid

**Not critical for MVP:** Manual re-verification via re-submission works

## Environment Variables

Required for production:

```bash
# Database (PostgreSQL). DATABASE_URL may be the pooler. DIRECT_URL is the direct connection Prisma uses to migrate.
DATABASE_URL="postgresql://user:password@host:5432/dbname"
DIRECT_URL="postgresql://user:password@host:5432/dbname"

# Featured listing payment
FEATURED_PAY_TO_ADDRESS="0xYourActualWalletAddress"
FEATURED_PRICE="0.25"
FEATURED_ASSET="USDC"
FEATURED_NETWORK="base"

# Site configuration
NEXT_PUBLIC_SITE_URL="https://your-domain.com"
NEXT_PUBLIC_COMPANY_NAME="Sipiteno Ltd"
NEXT_PUBLIC_COMPANY_LOCATION="Larnaca, Cyprus"
```

## Deployment Steps

### 1. Prepare Database

Production uses PostgreSQL:

**Update `prisma/schema.prisma`:**
```prisma
datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}
```

**Run migrations:**
```bash
npx prisma migrate deploy
```

### 2. Deploy to Vercel

#### Option A: Vercel Dashboard
1. Import repository from Origin
2. Configure environment variables
3. Deploy

#### Option B: Vercel CLI
```bash
# Install Vercel CLI
npm install -g vercel

# Login
vercel login

# Deploy
vercel --prod

# Set environment variables
vercel env add DATABASE_URL production
vercel env add DIRECT_URL production
vercel env add FEATURED_PAY_TO_ADDRESS production
# ... (set all other env vars)
```

### 3. Seed Operator Listings

**After first deploy:**

1. **First-party routes** live in `data/first-party-routes.json`. The Vercel build upserts that file. To seed by hand:
   ```bash
   # Locally (will seed to production DB if DATABASE_URL points there)
   npm run db:seed
   
   # Or via Vercel CLI
   vercel run npm run db:seed
   ```

**Seed data format:**
```json
[
  {
    "endpointUrl": "https://example.com/api/v1",
    "method": "GET",
    "name": "Example",
    "description": "What the route returns",
    "priceUsd": "0.01",
    "priceAtomic": "10000",
    "asset": "USDC",
    "network": "eip155:8453",
    "payTo": "0x0000000000000000000000000000000000000000",
    "scheme": "exact",
    "verified402": true
  }
]
```
The seed forces `operator_type` `first_party` and `sponsored` false. It upserts on `endpointUrl`.

**Mandatory before every production deploy:** run `npm run check:first-party` from the exact checkout to be deployed. Stop if it exits non-zero.

### 4. Configure Domain

In Vercel dashboard:
1. Go to project settings → Domains
2. Add your custom domain
3. Update DNS records as instructed
4. Update `NEXT_PUBLIC_SITE_URL` to match

### 5. Test Everything

**Before announcing:**

1. **Test free submission:**
   - Submit a test endpoint via `/submit`
   - Verify 402 probing works
   - Check listing appears

2. **Test featured payment:**
   - Submit with a real tx hash (or test stub)
   - Verify "Featured" badge appears
   - Check prioritization in results

3. **Test machine-readable formats:**
   - Visit `/api/catalog`
   - Visit `/llms.txt`
   - Verify operator-owned disclosures present

4. **Test search:**
   - Search by keyword
   - Filter by category
   - Verify results correct

5. **Review legal pages:**
   - Check all company details correct
   - Verify operator disclosure prominent
   - Ensure contact info accurate

## Post-Deployment

### Monitoring
- Watch for failed submissions (check logs)
- Monitor API endpoint errors
- Track featured payment attempts

### Maintenance
- Periodically re-verify listings (manual or automated)
- Update legal pages as needed
- Respond to delisting requests

### Marketing
- List in other x402 directories (whatagentsbuy, nohumans, etc.)
- Share machine-readable formats with agent developers
- Maintain transparency about operator listings

## Testing Commands

```bash
# Install dependencies
npm install

# Set up database
npm run db:migrate

# Seed example data
npm run db:seed

# Start dev server
npm run dev

# Build for production
npm run build

# Start production server
npm start

# View database
npm run db:studio
```

## Security Checklist

- [ ] Real wallet address in `FEATURED_PAY_TO_ADDRESS`
- [ ] Database credentials secure
- [ ] No secrets in repository
- [ ] HTTPS enabled
- [ ] Rate limiting configured (if needed)
- [ ] Database backups configured
- [ ] Error logging configured

## Support & Issues

- Review README.md for full documentation
- Check REPORT.md for market research context
- All legal pages accessible at `/about`, `/terms`, `/privacy`, `/submission-rules`

## Repository Status

- ✅ Code complete and tested
- ✅ Builds successfully
- ✅ Dev server runs
- ✅ Seed script works
- ⚠️ Featured payment verification stubbed
- ⚠️ Needs PostgreSQL for production
- ⚠️ Needs domain and deployment

**Ready for production deployment with the notes above.**
