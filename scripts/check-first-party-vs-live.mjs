// Read-only pre-deploy check. Compares the PaidByBots seed with sipiteno's live full manifest.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MANIFEST_URL = 'https://sipiteno.com/.well-known/x402.json';
const OPERATOR_PAY_TO = '0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const sameWallet = (a, b) =>
  typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

const samePrice = (a, b) =>
  a !== null && a !== undefined && b !== null && b !== undefined &&
  String(a).trim() !== '' && String(b).trim() !== '' &&
  Number.isFinite(Number(a)) && Number.isFinite(Number(b)) && Number(a) === Number(b);

async function main() {
  const seedFile = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.join(root, 'data', 'first-party-routes.json');
  const seed = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
  if (!Array.isArray(seed) || seed.length === 0) {
    throw new Error('First-party seed must be a non-empty JSON array');
  }

  const response = await fetch(MANIFEST_URL, {
    method: 'GET',
    headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error('GET ' + MANIFEST_URL + ' returned HTTP ' + response.status);
  const manifest = await response.json();
  if (!manifest || !Array.isArray(manifest.resources) || manifest.resources.length === 0) {
    throw new Error('Live manifest has no resources');
  }

  const problems = [];
  const report = (url, field, actual, live) => {
    problems.push(url + ': ' + field + '\n  seed: ' + JSON.stringify(actual) + '\n  live: ' + JSON.stringify(live));
  };

  const liveByUrl = new Map();
  for (const resource of manifest.resources) {
    if (!resource || typeof resource.url !== 'string') continue;
    if (liveByUrl.has(resource.url)) {
      problems.push(resource.url + ': duplicate resource in live manifest');
    }
    liveByUrl.set(resource.url, resource);
  }

  const seen = new Set();
  let checked = 0;
  const skipped = [];
  for (const row of seed) {
    const url = row?.endpointUrl;
    if (typeof url !== 'string' || !url) throw new Error('Seed entry has no endpointUrl');
    if (seen.has(url)) problems.push(url + ': duplicate entry in seed');
    seen.add(url);

    if (!sameWallet(row.payTo, OPERATOR_PAY_TO)) {
      report(url, 'payTo (operator wallet)', row.payTo, OPERATOR_PAY_TO);
    }

    const host = new URL(url).hostname;
    if (host !== 'sipiteno.com' && host !== 'www.sipiteno.com') {
      skipped.push(url);
      continue;
    }
    const live = liveByUrl.get(url);
    if (!live) {
      problems.push(url + ': missing from live manifest');
      continue;
    }
    checked += 1;
    const base = Array.isArray(live.accepts)
      ? live.accepts.filter((option) => option?.network === 'eip155:8453')
      : [];
    if (base.length !== 1) {
      problems.push(url + ': expected one live Base payment option, found ' + base.length);
      continue;
    }
    const option = base[0];
    const liveUsd = live.price_usdc ?? live.priceUsdc;
    if (row.network !== option.network) report(url, 'network', row.network, option.network);
    if (!samePrice(row.priceUsd, liveUsd)) report(url, 'priceUsd', row.priceUsd, liveUsd);
    if (!samePrice(row.priceAtomic, option.amount) || String(row.priceAtomic) !== String(option.amount)) {
      report(url, 'priceAtomic', row.priceAtomic, option.amount);
    }
    for (const accepted of live.accepts) {
      if (!sameWallet(row.payTo, accepted?.payTo)) {
        report(url, 'payTo (' + (accepted?.network ?? 'unknown network') + ')', row.payTo, accepted?.payTo);
      }
    }
    if (typeof live.description !== 'string' || row.description !== live.description) {
      report(url, 'description', row.description, live.description);
    }
  }

  if (checked === 0) problems.push('No sipiteno seed entries were compared');
  if (skipped.length) {
    console.log('Not in sipiteno manifest; verify with unpaid 402 requests: ' + skipped.join(', '));
  }
  if (problems.length) {
    console.error(problems.join('\n'));
    console.error('FAIL: ' + problems.length + ' mismatch(es); ' + checked + ' sipiteno entries compared. Do not deploy.');
    process.exitCode = 1;
    return;
  }
  console.log('OK: ' + checked + ' sipiteno seed entries match the live prices, payTo and descriptions.');
}

main().catch((error) => {
  console.error('FAIL: ' + (error instanceof Error ? error.message : String(error)) + '. Do not deploy.');
  process.exitCode = 1;
});
