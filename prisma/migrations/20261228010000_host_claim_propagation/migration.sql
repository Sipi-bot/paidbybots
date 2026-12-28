-- Host claim propagation backfill.
--
-- A well-known file or DNS TXT claim proves control of a hostname, but the
-- claim handler used to mark only the single listing the token was issued
-- for. Sibling listings on the exact same hostname stayed unclaimed (for
-- example a claimed service-level host row with 36 verified endpoint rows
-- on the same host still unclaimed).
--
-- This backfills claim fields only, from an existing verified host claim to
-- unclaimed listings whose endpoint hostname matches exactly. Subdomains,
-- parent domains and different hosts are never matched. Wallet signature
-- claims are not host proof and are excluded. Price, payTo and verification
-- columns are not touched.

WITH host_claims AS (
  SELECT DISTINCT ON (host) host, "claimMethod", "claimedAt"
  FROM (
    SELECT
      lower(regexp_replace(
        regexp_replace(
          split_part(split_part("endpointUrl", '://', 2), '/', 1),
          ':[0-9]+$', ''
        ),
        '\.$', ''
      )) AS host,
      "claimMethod",
      "claimedAt"
    FROM "Listing"
    WHERE "claimed" = true
      AND "claimMethod" IN ('well_known_file', 'dns_txt')
  ) AS claimed_hosts
  WHERE host <> ''
    AND host NOT LIKE '%@%'
  ORDER BY host, "claimedAt" ASC NULLS LAST
),
updated AS (
  UPDATE "Listing" AS listing
  SET
    "claimed" = true,
    "claimedAt" = COALESCE(host_claims."claimedAt", NOW()),
    "claimMethod" = host_claims."claimMethod",
    "claimProof" = NULL,
    "updatedAt" = NOW()
  FROM host_claims
  WHERE listing."claimed" = false
    AND lower(regexp_replace(
      regexp_replace(
        split_part(split_part(listing."endpointUrl", '://', 2), '/', 1),
        ':[0-9]+$', ''
      ),
      '\.$', ''
    )) = host_claims.host
  RETURNING listing."id" AS "listingId", listing."claimMethod" AS method
)
INSERT INTO "ClaimHistory" ("id", "listingId", "method", "claimedAt", "claimedBy")
SELECT
  'hostclaim_' || md5(updated."listingId" || ':' || updated.method),
  updated."listingId",
  updated.method,
  NOW(),
  NULL
FROM updated
ON CONFLICT ("id") DO NOTHING;
