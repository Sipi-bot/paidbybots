# Self-audit: our own x402 surface quality (2027-01-01 22:0x-22:2x Athens, Sipi)

Scope: every first-party paid route in /.well-known/x402 (paidbybots + sipiteno manifests,
deduped 1063 routes), probed unpaid with browser UA. Perfect-quality bar per Maryan 21:39.

## Results
- TOTAL 1063 routes: 1062 OK, 1 failure.
- OK = HTTP 402 + parseable payment-required (x402 v2), amount (atomic) matches manifest
  price exactly, payTo = 0xD9F5...3ef2 (or GDF own wallet for signals.gitdealflow),
  dual-rail Base+BSC present.
- 0 matches of retired wallet 0xe30f...4b85 in both manifests; repo grep shows only 2
  intentional references (revshare exclusion constant + seed migration predicate).
- Failure: paidbybots.com/api/submit/fast-track returned 400 on empty POST (body
  validated BEFORE the paywall) - spec violation class we sell fixes for.

## Fix shipped tonight
- Repo ~/sip616/paidbybots, commit 54916f4 "fast-track: paywall-first ordering per x402
  spec": unpaid POSTs always get the 402 challenge; body validation + already-listed
  check moved after the challenge, still before settlement (no charge for invalid body).
- Tests: fast-track suite 14/14 green (2 tests rewritten to spec order + 1 new);
  4 failing suites (stripe-links, importers, recheck) are pre-existing on clean main,
  unrelated. eslint clean on changed files.

## Open findings (fixes queued, need owner lane)
1. sipiteno.com /.well-known/x402 = 3.65 MB (3.4 KB/route, full descriptions).
   Same class of finding we pitch sellers about (479 KB at helpmyagent). Fix: compact
   manifest route descriptions on sipiteno - needs SWE PR, deploy BANNED without Maryan.
2. paidbybots manifest 681 KB / 1063 routes (~640 B/route) - acceptable, monitor.
3. bot.sipi /.well-known/x402 - no DNS/HTTP response from this lane (probe code 000);
   check whether bot.sipi is the right host (sipi.bot is the MCP domain) - verify next pass.

## Deployment status
- Commit 54916f4 pushed to origin/main; prod deploy in progress (paidbybots-3nf2wpnt1,
  Building; duplicate queued paidbybots-aj92fnvig from CLI retry - cancel the duplicate
  after Ready lands).
