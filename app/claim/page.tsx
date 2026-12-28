import type { Metadata } from 'next';
import Link from 'next/link';
import { ClaimForm } from '@/components/ClaimForm';
import { PageHeader } from '@/components/PageHeader';
import { PaidListingOptions } from '@/components/PaidListingOptions';

export const instant = false;

export const metadata: Metadata = {
  title: 'Claim a listing',
  description: 'Claim an imported listing for free with a well-known file, DNS TXT record, or wallet signature.',
  alternates: { canonical: '/claim' },
};

export default async function ClaimPage({
  searchParams,
}: {
  searchParams: Promise<{ endpoint?: string }>;
}) {
  const params = await searchParams;
  const initialEndpoint = typeof params.endpoint === 'string' ? params.endpoint : '';
  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'PaidByBots';
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://paidbybots.com';
  const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL || '[contact email]';
  
  return (
    <div>
      <PageHeader
        title="Claim or remove a listing"
        lede="Claiming is free. Prove control with a well-known file, a DNS TXT record, or a wallet signature."
      />

      <main className="mx-auto max-w-3xl px-4 py-8">
        <div className="prose max-w-none rounded-card border border-line bg-surface p-6 text-ink shadow-card sm:p-8">
          <div className="not-prose mb-8">
            <PaidListingOptions heading="Optional paid services" />
          </div>

          <h2>Why Claim Your Listing</h2>
          <p>
            If your endpoint appears in {siteName} (from direct submission, imports, or discovered files), 
            claiming it gives you control:
          </p>
          <ul>
            <li>Edit description, category, and tags</li>
            <li>Add legal URLs (privacy policy, terms of service)</li>
            <li>Update pricing when it changes</li>
            <li>Add contact information</li>
            <li>See that the listing is claimed by its operator</li>
            <li>Remove the listing anytime (72-hour SLA)</li>
          </ul>

          <h2>Three Ways to Claim</h2>
          <p>
            Choose the method that works best for you. All are free and instant (after verification).
          </p>

          <h3>Method 1: Well-Known File (Easiest)</h3>
          <div className="p-6 bg-surface border border-line rounded-lg mb-6 text-ink">
            <h4 className="mt-0">How it works:</h4>
            <ol>
              <li>Create a text file at <code>https://yourdomain.com/.well-known/paidbybots-claim.txt</code></li>
              <li>Add this line to the file:
                <pre className="bg-canvas text-ink p-3 rounded mt-2 overflow-x-auto">
paidbybots-claim: CLAIM-TOKEN-HERE
                </pre>
              </li>
              <li>Submit your claim with the endpoint URL</li>
              <li>We verify the file exists and matches</li>
              <li>Claim approved instantly</li>
            </ol>

            <h4>Get your claim token</h4>
            <ClaimForm initialEndpoint={initialEndpoint} />
          </div>

          <h3>Method 2: DNS TXT Record</h3>
          <div className="p-6 bg-surface border border-line rounded-lg mb-6 text-ink">
            <h4 className="mt-0">How it works:</h4>
            <ol>
              <li>Add a TXT record to your domain's DNS</li>
              <li>Record name: <code>_paidbybots</code> or <code>@</code></li>
              <li>Record value: <code>paidbybots-claim=CLAIM-TOKEN-HERE</code></li>
              <li>Wait for DNS propagation (usually 5-30 minutes)</li>
              <li>Submit your claim</li>
              <li>We query DNS and verify the record</li>
            </ol>

            <h4>Example:</h4>
            <pre className="bg-canvas text-ink p-3 rounded overflow-x-auto">
Name: _paidbybots.example.com
Type: TXT
Value: paidbybots-claim=abc123xyz456
TTL: 3600
            </pre>

            <p className="mb-0">
              <strong>Pros:</strong> Works even if you can't modify your website<br />
              <strong>Cons:</strong> Requires DNS access and propagation time
            </p>
          </div>

          <h3>Method 3: Wallet Signature (For Crypto-Native)</h3>
          <div className="p-6 bg-surface border border-line rounded-lg mb-6 text-ink">
            <h4 className="mt-0">How it works:</h4>
            <ol>
              <li>Sign a message with the wallet that receives payments (the <code>payTo</code> address)</li>
              <li>Message format: <code>I claim {siteUrl}/listing/ENDPOINT-ID for {'{'}payTo address{'}'}</code></li>
              <li>Use EIP-191 (Ethereum signed message standard)</li>
              <li>Submit the signature</li>
              <li>We verify the signature matches the <code>payTo</code> wallet</li>
            </ol>

            <h4>Example (using ethers.js):</h4>
            <pre className="bg-canvas text-ink p-3 rounded overflow-x-auto text-xs">
{`const message = "I claim ${siteUrl}/listing/abc123 for 0x1234...";
const signature = await signer.signMessage(message);
// Submit signature to claim endpoint`}
            </pre>

            <p className="mb-0">
              <strong>Pros:</strong> No website or DNS changes needed<br />
              <strong>Cons:</strong> Only works if you control the payment wallet<br />
              <strong>Security:</strong> Never share your private key - use a wallet app to sign
            </p>
          </div>

          <h2>How to submit a claim</h2>
          <p>
            Use the form above. It calls <code>POST /api/claim/generate-token</code>, then <code>/api/claim/well-known</code>, <code>/api/claim/dns</code>, or <code>/api/claim/signature</code>. No email is collected. Questions can go to {contactEmail}.
          </p>

          <h2>One-Click Removal</h2>
          <div className="p-6 bg-surface border-2 border-line rounded-lg mb-6 text-ink">
            <h3 className="mt-0 text-ink">Remove Your Listing</h3>
            <p className="text-ink">
              Don't want to be listed? We honor all removal requests within 72 hours, no questions asked.
            </p>

            <h4 className="text-ink">How to Request Removal:</h4>
            <ol className="text-ink">
              <li>Email {contactEmail} with subject "Removal Request"</li>
              <li>Include your endpoint URL</li>
              <li>Prove ownership (any method above) OR just ask nicely</li>
              <li>We remove it within 72 hours</li>
            </ol>

            <p className="text-ink mb-0">
              <strong>No appeals:</strong> Removal is immediate and permanent. You can resubmit later if you change your mind.
            </p>
          </div>

          <h2>What Happens After Claiming</h2>
          <ul>
            <li><strong>Listing control:</strong> Your verified claim is recorded and your edits take priority over imported data. Claiming unlocks the free seller dashboard at /dashboard for that host.</li>
            <li><strong>Host scope:</strong> A well-known file or DNS TXT claim covers every listing on the same host, including listings added later. A wallet signature claim covers the single listing signed for.</li>
            <li><strong>Verification badge:</strong> Shows "Claimed by owner"</li>
            <li><strong>Price updates:</strong> Change pricing when your endpoint changes</li>
            <li><strong>Statistics, honestly:</strong> The free dashboard shows per-listing discovery impressions recorded from ship date, probe history from ship date, and price drift flags. Verified paid calls stay zero until a settled transaction hash is recorded. No revenue is inferred.</li>
            <li><strong>Optional paid services:</strong> Fast-Track and Launch Boost are listed on <Link href="/pricing">/pricing</Link>. Claiming stays free.</li>
          </ul>


          <h2>Already listed? Watch the money, not the wallet</h2>
          <p>
            Public listing pages show verification status, price and last checked time. They do not
            show call counts or revenue. Claim complete? Your next step is a free readiness sample
            before any paid offer. Seller Paid Call Watch at $29 per month pilot alerts you on gate
            drops, link loss, price drift, failing probes, unanswered questions, and first and
            repeat verified external paid calls with the transaction hash, plus a monthly proof
            report with transaction hashes or an honest zero. Details are on the{' '}
            <Link href="/pricing">pricing page</Link>. Watch does not guarantee paid calls and does
            not change ranking or verification. Price before any tax that may apply.
          </p>

          <h2>Claiming Imported Listings</h2>
          <p>
            If your endpoint was imported from:
          </p>
          <ul>
            <li>x402 List (CC BY 4.0)</li>
            <li>nohumans.directory (CC BY 4.0)</li>
            <li>MCP Registry (CC0)</li>
            <li>Your own OpenAPI or .well-known/x402 file</li>
          </ul>
          <p>
            You can claim it to take control. Once claimed:
          </p>
          <ul>
            <li>Your edits override imported data</li>
            <li>We stop re-importing updates (you control it)</li>
            <li>Badge changes to "Claimed" instead of showing import source</li>
          </ul>

          <h2>Security & Privacy</h2>
          <ul>
            <li><strong>No passwords:</strong> Claims are verified by proof of domain/wallet control, not logins</li>
            <li><strong>No stored emails:</strong> We only email you once to confirm, then forget it (unless you opt in to notifications)</li>
            <li><strong>Revocable:</strong> Remove your well-known file or DNS record to revoke claim</li>
            <li><strong>Transferable:</strong> Sell your domain/wallet? New owner can re-claim automatically</li>
          </ul>

          <h2>Troubleshooting</h2>

          <h3>Well-Known File Not Found</h3>
          <ul>
            <li>Check the file is at exactly <code>/.well-known/paidbybots-claim.txt</code></li>
            <li>Ensure it's publicly accessible (no password protection)</li>
            <li>Check for HTTPS certificate errors</li>
            <li>Verify no redirects (file must be on same domain as endpoint)</li>
            <li>Wait 5 minutes after creating the file (CDN cache)</li>
          </ul>

          <h3>DNS Record Not Found</h3>
          <ul>
            <li>DNS propagation can take up to 48 hours (usually 5-30 minutes)</li>
            <li>Test with <code>dig TXT _paidbybots.yourdomain.com</code></li>
            <li>Ensure no typos in record name or value</li>
            <li>Some registrars require <code>@</code> instead of <code>_paidbybots</code></li>
          </ul>

          <h3>Wallet Signature Invalid</h3>
          <ul>
            <li>Ensure the wallet address matches the <code>payTo</code> in your listing exactly</li>
            <li>Use EIP-191 format (most wallet apps do this automatically)</li>
            <li>Check for the correct message format (copy exactly from instructions)</li>
            <li>Lowercase vs uppercase addresses: we normalize to lowercase checksummed format</li>
          </ul>

          <h2>Claiming Multiple Endpoints</h2>
          <p>
            If you operate multiple endpoints:
          </p>
          <ul>
            <li><strong>Same domain:</strong> One well-known file or DNS record claims all</li>
            <li><strong>Different domains:</strong> Verify each domain separately</li>
            <li><strong>Same wallet:</strong> One signature can claim multiple listings (list all in message)</li>
          </ul>

          <h2>Reclaiming After Removal</h2>
          <p>
            Removed your listing and want it back?
          </p>
          <ul>
            <li>Resubmit via the normal <Link href="/submit" className="text-blue-600 hover:underline">submission form</Link></li>
            <li>Or email us to restore it (if removed within 30 days)</li>
            <li>Verification history is preserved</li>
          </ul>

          <h2>Disputes</h2>
          <p>
            If someone else claims your endpoint:
          </p>
          <ul>
            <li>Email {contactEmail} with proof of ownership</li>
            <li>We'll verify both parties' claims</li>
            <li>Domain/wallet control wins (not "first to claim")</li>
            <li>Resolution within 7 business days</li>
          </ul>

          <h2>Related Pages</h2>
          <ul>
            <li><Link href="/submit" className="text-blue-600 hover:underline">Submit New Endpoint</Link> - Add your endpoint to the directory</li>
            <li><Link href="/attribution" className="text-blue-600 hover:underline">Attribution & Sources</Link> - Where imported listings come from</li>
            <li><Link href="/methodology" className="text-blue-600 hover:underline">Verification Methodology</Link> - How we verify claims</li>
            <li><Link href="/terms" className="text-blue-600 hover:underline">Terms of Service</Link> - Legal terms for claimed listings</li>
          </ul>

          <div className="p-6 bg-surface border border-line rounded-lg mt-8 text-ink">
            <h3 className="mt-0">Claim System Status</h3>
            <p className="mb-0">
              The browser form on this page and the API verify well-known file, DNS and signature proofs. Removal is handled on <code>POST /api/removal</code>. Repeat verification after a successful claim returns already claimed, because claim tokens are consumed on success.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
