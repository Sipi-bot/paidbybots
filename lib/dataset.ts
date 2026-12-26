/**
 * Paid Verified x402 Market Dataset.
 * Rows come from seller-published manifests only. Opted-out domains are excluded.
 * The public directory verified402 count is the live figure shown on /dataset.
 */

export const DATASET_PRICE_USD = 49;
export const DATASET_DELIVERY = 'CSV and JSON, emailed within 1 hour of payment.';
export const DATASET_PROVENANCE =
  'Seller-published manifests only (OpenAPI, /.well-known/x402, and /.well-known/api-catalog). Third-party directory copies are not the source of record.';
export const DATASET_EXCLUSIONS = 'Domains that opted out or requested removal are excluded.';

export const DATASET_FIELDS = [
  { name: 'endpoint_url', detail: 'The HTTP URL that returned 402.' },
  { name: 'method', detail: 'HTTP method observed on the probe.' },
  { name: 'name', detail: 'Seller-published name, when present.' },
  { name: 'description', detail: 'Seller-published description, when present.' },
  { name: 'category', detail: 'Category from the listing, when present.' },
  { name: 'price_usd', detail: 'Decimal price reported by the endpoint.' },
  { name: 'price_atomic', detail: 'Atomic amount reported by the endpoint.' },
  { name: 'asset', detail: 'Payment asset, for example USDC.' },
  { name: 'network', detail: 'CAIP-2 network, for example eip155:8453.' },
  { name: 'pay_to', detail: 'Payment recipient address reported by the endpoint.' },
  { name: 'scheme', detail: 'x402 payment scheme, when present.' },
  { name: 'x402_version', detail: 'v1 or v2, when known.' },
  { name: 'verified_402', detail: 'True when the live probe saw HTTP 402 with payment terms.' },
  { name: 'last_checked', detail: 'UTC timestamp of the last successful probe.' },
  { name: 'operator_type', detail: 'first_party or third_party.' },
  { name: 'source', detail: 'Where the row was taken from.' },
  { name: 'source_url', detail: 'Manifest URL, when the seller published one.' },
] as const;
