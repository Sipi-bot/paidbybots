/**
 * Generates the content-addressed precheck policy file:
 * public/.well-known/precheck-policy/<hex>.json where hex = sha256 of JCS(policy).
 * Run once; commit both the file and the hash constant in lib/precheck-issuer.ts.
 */
const { createHash } = require('node:crypto');
const { jcsCanonicalize, computeReceiptFirstPolicyVersion } = require('valid8tion-x402');
const fs = require('node:fs');
const path = require('node:path');

const policyObject = {
  intentBinding: {
    comparisons: [
      ['resource', 'resource', 'equals'],
      ['network', 'network', 'equals'],
      ['asset', 'asset', 'equals'],
      ['payTo', 'payTo', 'equals'],
      ['maxAmount', 'amount', 'at_least'],
    ],
  },
};

const version = computeReceiptFirstPolicyVersion(policyObject);
const hex = version.slice('sha256:'.length);
const dir = path.join(__dirname, '..', 'public', '.well-known', 'precheck-policy');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, `${hex}.json`), JSON.stringify(policyObject, null, 2) + '\n');
console.log('policyVersion:', version);
console.log('file:', `public/.well-known/precheck-policy/${hex}.json`);
// Sanity: canonical bytes must hash to the same version
const digest = createHash('sha256').update(jcsCanonicalize(policyObject)).digest('hex');
if (digest !== hex) throw new Error('canonical hash mismatch');
console.log('canonical hash OK');
