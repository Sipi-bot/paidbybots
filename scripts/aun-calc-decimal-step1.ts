/**
 * Local runner for the unpaid step 1 (same library as the deployed admin route).
 * Usage:
 *   tsx scripts/aun-calc-decimal-step1.ts prepare <dir>
 *   tsx scripts/aun-calc-decimal-step1.ts run <dir> <private-key.pem>
 *   tsx scripts/aun-calc-decimal-step1.ts readback <dir> <private-key.pem>
 * "prepare" writes the order-attempt ID and marker before any network call.
 * "run" refuses to start twice (request-started.lock) and never retries.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { newMarker, newOrderAttemptId, readback, runUnpaidStep1, sha256Hex } from '../lib/aun-partner-step1';

async function main() {
  const [cmd, dir, pemPath] = process.argv.slice(2);
  if (!cmd || !dir) throw new Error('usage: prepare|run|readback <dir> [pem]');
  mkdirSync(dir, { recursive: true });
  const idsPath = join(dir, 'local-ids.json');
  if (cmd === 'prepare') {
    const ids = { order_attempt_id: newOrderAttemptId(), marker: newMarker(), prepared_at: new Date().toISOString() };
    writeFileSync(idsPath, JSON.stringify({ ...ids, order_attempt_sha256: sha256Hex(ids.order_attempt_id), marker_sha256: sha256Hex(ids.marker) }, null, 2), { flag: 'wx', mode: 0o600 });
    console.log('prepared', sha256Hex(ids.order_attempt_id), sha256Hex(ids.marker));
    return;
  }
  const ids = JSON.parse(readFileSync(idsPath, 'utf8'));
  const pem = readFileSync(pemPath, 'utf8');
  if (cmd === 'run') {
    writeFileSync(join(dir, 'request-started.lock'), new Date().toISOString(), { flag: 'wx' });
    const record = await runUnpaidStep1({ privateKeyPem: pem, orderAttemptId: ids.order_attempt_id, marker: ids.marker, validMinutes: 60 });
    writeFileSync(join(dir, 'step1-record.json'), JSON.stringify(record, null, 2), { mode: 0o600 });
    const pub: Record<string, unknown> = { ...record };
    delete pub.marker;
    delete pub.order_attempt_id;
    console.log(JSON.stringify(pub, null, 2));
    return;
  }
  if (cmd === 'readback') {
    const result = await readback({ privateKeyPem: pem, orderAttemptSha256: sha256Hex(ids.order_attempt_id), markerSha256: sha256Hex(ids.marker) });
    writeFileSync(join(dir, 'readback-' + Date.now() + '.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  throw new Error('unknown command');
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
