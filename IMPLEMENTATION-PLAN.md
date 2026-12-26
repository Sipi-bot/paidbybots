# Implementation Plan - Paid Routes

Based on PLAN-v2.md section 11, implementing all spec changes.

## Priority 1: Core Rebrand & Schema (Critical)

- [ ] 1.1 Rename to "Paid Routes" throughout codebase
- [ ] 1.2 Update database schema with new fields:
  - `operator_type` (first_party | third_party)
  - `claimed` (boolean)
  - `source` (seller_submission | x402_list | nohumans | mcp_registry | origin_file)
  - `source_license` (CC BY 4.0 | CC0 | Public)
  - `sponsored` (boolean)
  - Legal fields: terms_url, privacy_url, contact, sanctions_screen
  - Discovery file flags
- [ ] 1.3 Add LF attribution footer
- [ ] 1.4 Update all branding, titles, meta tags

## Priority 2: Bazaar-Compatible API (Critical for Discovery)

- [ ] 2.1 Implement `/discovery/resources` endpoint (Bazaar spec)
- [ ] 2.2 Implement `/discovery/search` endpoint (Bazaar spec)
- [ ] 2.3 Ensure CAIP-2 network format (eip155:8453)
- [ ] 2.4 Return atomic amounts + USD conversions

## Priority 3: MCP Server (Critical for Agent Discovery)

- [ ] 3.1 Implement `/mcp` streamable HTTP endpoint
- [ ] 3.2 Add tools: search_services, get_service, check_before_pay, list_changes
- [ ] 3.3 Create `/.well-known/mcp/server-card.json`
- [ ] 3.4 Document for registry (do not publish without approval)

## Priority 4: Discovery Files (Critical for Indexing)

- [ ] 4.1 `/openapi.json` with x-payment-info
- [ ] 4.2 `/.well-known/x402`
- [ ] 4.3 `/.well-known/api-catalog`
- [ ] 4.4 `/.well-known/ard.json`
- [ ] 4.5 `/SKILL.md`
- [ ] 4.6 Update `/llms.txt` with attribution
- [ ] 4.7 Add Agentmap: to robots.txt

## Priority 5: Probe Rules & Security (Critical)

- [ ] 5.1 Change to GET/HEAD only (no POST to third parties)
- [ ] 5.2 Add User-Agent with contact URL
- [ ] 5.3 Enforce 1 request per route per hour max
- [ ] 5.4 Honor 429 and Retry-After
- [ ] 5.5 Never store emails/names from imports
- [ ] 5.6 30-day log retention

## Priority 6: Claim System (High)

- [ ] 6.1 Claim via /.well-known/paidroutes.txt
- [ ] 6.2 Claim via DNS TXT record
- [ ] 6.3 Claim via EIP-191 signature from payTo
- [ ] 6.4 One-click removal
- [ ] 6.5 72-hour removal SLA tracking

## Priority 7: Legal Pages (High - Required Before Launch)

- [ ] 7.1 Privacy notice (GDPR Art. 13/14)
- [ ] 7.2 Terms of use
- [ ] 7.3 Acceptable use policy
- [ ] 7.4 Methodology page
- [ ] 7.5 Conflict of interest page
- [ ] 7.6 Imprint page
- [ ] 7.7 DSA contact and notice form
- [ ] 7.8 Removal/claim page
- [ ] 7.9 Attribution page

## Priority 8: Privacy Enhancements (High)

- [ ] 8.1 Remove all cookies
- [ ] 8.2 Hash IPs with daily salt
- [ ] 8.3 30-day retention policy
- [ ] 8.4 Cookieless analytics
- [ ] 8.5 No third-party scripts

## Priority 9: Featured Tier & Revenue (Medium - Behind Flag)

- [ ] 9.1 Hide featured behind ENABLE_FEATURED flag
- [ ] 9.2 Add `sponsored: true` to all featured
- [ ] 9.3 Exclude first-party from featured
- [ ] 9.4 Free seller check tool
- [ ] 9.5 Optional graded purchase (needs approval)

## Priority 10: Instrumentation (Medium)

- [ ] 10.1 Track distinct hashed client IPs by channel
- [ ] 10.2 Track claims
- [ ] 10.3 Track filter usage
- [ ] 10.4 Track check_before_pay usage
- [ ] 10.5 Publish only real numbers in /stats

## Implementation Order

1. Database schema migration (all new fields)
2. Rebrand to Paid Routes
3. Bazaar-compatible API endpoints
4. MCP server
5. Discovery files
6. Update probe logic
7. Claim system
8. Legal pages
9. Privacy enhancements
10. Instrumentation
11. Featured tier (behind flag)
12. Testing & verification

## NOT Implemented (Per Spec)

- No CDP Bazaar/Agentic Market ingestion
- No x402scan scraping
- No 402 Index data (needs permission)
- No deployment without approval
- No MCP registry publish without approval
- No imports run against production
- No positioning on uptime/price accuracy
