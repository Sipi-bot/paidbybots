import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { siteOrigin } from '@/lib/discovery-docs';
import {
  ATTRIBUTION_HEADER,
  ATTRIBUTION_SPEC_VERSION,
  SIGNED_RECEIPT_SCHEMA,
} from '@/lib/attribution-spec';

export const metadata: Metadata = {
  title: 'Attribution spec',
  description:
    'The X-PaidByBots-Ref header format, capture and forwarding rules, settled transaction hash proof, signed receipt schema, and the no-spend flagged test for PaidByBots revshare attribution.',
  alternates: { canonical: '/attribution-spec' },
  openGraph: {
    title: 'PaidByBots attribution spec',
    description:
      'Header marker plus settled transaction hash. No marker, no commission. No settled hash, no commission.',
    url: `${siteOrigin()}/attribution-spec`,
  },
};

const sectionClass = 'rounded-card border border-line bg-surface p-6 shadow-card space-y-3';
const preClass = 'overflow-x-auto rounded-xl bg-canvas p-3 text-xs text-ink';

export default function AttributionSpecPage() {
  const origin = siteOrigin();
  return (
    <div>
      <PageHeader
        title="Attribution spec"
        lede={`Version ${ATTRIBUTION_SPEC_VERSION}. How a PaidByBots originated call is marked, captured, and proved with a settled transaction hash. No marker, no commission. No settled hash, no commission.`}
      />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 text-sm text-ink">
        <section className={sectionClass}>
          <h2 className="text-lg font-semibold">Status, honestly</h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              The referral proxy (<code>/r/&lt;listingId&gt;</code>) and MCP <code>call_service</code>{' '}
              now issue and forward the <code>{ATTRIBUTION_HEADER}</code> header described here, and
              echo it on the response so the buyer and the seller can correlate logs.
            </li>
            <li>
              Discovery exports carry an <code>attribution</code> flag with the header name, this
              spec URL, and <code>revshare_ready</code>. That flag is <code>false</code> for every
              listing today. It turns <code>true</code> for a seller only after that seller passes
              the flagged test below and agrees the header terms in writing.
            </li>
            <li>
              Signed receipts are a specification on this page, not a live feature. No signing key
              is published yet, so nobody can verify a PaidByBots receipt signature today. No
              commission depends on a signed receipt until key publication and a settled flagged
              test both happen.
            </li>
            <li>
              Listing and claiming stay free at 0 percent unless a seller agrees different written
              terms. Existing written partner agreements keep their own terms until both sides
              amend them in writing. The same transaction is never charged twice.
            </li>
          </ul>
        </section>

        <section className={sectionClass}>
          <h2 className="text-lg font-semibold">1. Header and marker format</h2>
          <p>
            The header is <code>{ATTRIBUTION_HEADER}</code>. The value is one marker:
          </p>
          <pre className={preClass}>{'pbb_<seller>_<campaign>_<nonce>'}</pre>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <code>seller</code>: the seller slug agreed with PaidByBots. Lowercase letters,
              digits and hyphens, 1 to 48 characters, starting with a letter or digit. No
              underscores, so the underscore stays an unambiguous delimiter.
            </li>
            <li>
              <code>campaign</code>: where the call came from, same character rules. Current
              values are <code>referral</code> for the referral proxy, <code>mcp</code> for MCP{' '}
              <code>call_service</code>, and <code>test</code> for the flagged test. A seller and
              PaidByBots may agree another campaign name in writing.
            </li>
            <li>
              <code>nonce</code>: 16 to 64 lowercase alphanumeric characters, unique per issued
              marker. PaidByBots issues 32 hex characters from a random UUID.
            </li>
            <li>One header, one marker. No commas, no lists, no extra parameters.</li>
          </ul>
          <pre className={preClass}>
            {`${ATTRIBUTION_HEADER}: pbb_example-seller_referral_0123456789abcdef0123456789abcdef`}
          </pre>
          <p>
            Full pattern:{' '}
            <code>
              ^pbb_[a-z0-9][a-z0-9-]&#123;0,47&#125;_[a-z0-9][a-z0-9-]&#123;0,47&#125;_[a-z0-9]&#123;16,64&#125;$
            </code>
          </p>
        </section>

        <section className={sectionClass}>
          <h2 className="text-lg font-semibold">2. Who issues a marker</h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              PaidByBots issues the marker when the buyer reaches the seller through a PaidByBots
              surface: the referral proxy or MCP <code>call_service</code>. A marker agreed in
              writing for another named surface counts the same way.
            </li>
            <li>
              A buyer must not invent a marker. A self-invented value proves nothing and earns no
              commission. If a buyer sends a marker through the proxy, PaidByBots forwards it
              unchanged only when it parses and names the same seller. Otherwise PaidByBots
              replaces it with a marker it issues.
            </li>
            <li>
              A direct call to the seller with no marker is the seller revenue in full. A direct
              call with a copied marker is not attributable unless the marker was issued for that
              call or campaign in writing and the settled hash matches the seller log for that
              marker.
            </li>
          </ul>
        </section>

        <section className={sectionClass}>
          <h2 className="text-lg font-semibold">3. Capture and forwarding rules</h2>
          <p>For the seller endpoint:</p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Read <code>{ATTRIBUTION_HEADER}</code> on every request, including the unpaid request
              that returns HTTP 402 and the paid retry. Header names are case-insensitive.
            </li>
            <li>
              Log the exact marker value with the request time, method, route, response status,
              and, on the paid call, the payer wallet and settlement transaction hash when the
              seller or its facilitator reports one. Keep the log at least until the monthly
              report for that call is settled and the dispute window has closed.
            </li>
            <li>
              Do not reject, reprice, or degrade a request because the header is present or absent.
              The header changes accounting only, never the 402 challenge, price, or response.
            </li>
            <li>
              If the seller forwards the request to its own upstream, forward the header unchanged.
              Do not rewrite the seller, campaign, or nonce.
            </li>
            <li>
              Treat a marker that fails the pattern, or names a different seller, as no marker.
              Log it for debugging if useful, but it cannot support commission.
            </li>
          </ol>
          <p>For PaidByBots surfaces:</p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              The referral proxy and MCP <code>call_service</code> set the header on the request
              they forward to the seller, on both the unpaid 402 step and the paid retry.
            </li>
            <li>
              The proxy echoes the marker on the response in the same header and exposes it to
              browser clients through CORS, so the buyer can send the same marker on the paid
              retry. A retry that arrives without a marker gets a fresh issued marker, and the
              marker on the settled paid request is the one that counts.
            </li>
            <li>
              PaidByBots never signs or custodies the buyer payment. The payment header is
              forwarded unchanged, exactly as before this spec.
            </li>
          </ol>
        </section>

        <section className={sectionClass}>
          <h2 className="text-lg font-semibold">4. What counts: marker plus settled hash</h2>
          <p>
            Under a header attribution agreement, the rate is 15 percent, and a call counts only
            when every line below is true:
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              The seller log shows a valid marker, issued by PaidByBots for that seller and
              campaign, on the paid request.
            </li>
            <li>
              The payment settled on chain to the seller <code>payTo</code> address, and the
              settled transaction hash is recorded. A signed payment header, a 402 challenge, or a
              facilitator promise without settlement is not proof.
            </li>
            <li>
              The hash checks out in public: the transfer in that transaction pays the agreed
              asset and amount to the seller <code>payTo</code>, from the payer wallet in the
              seller log.
            </li>
            <li>
              The payer is an external buyer. Excluded: seller wallets, Sipiteno and PaidByBots
              wallets, test, probe, canary and relayer wallets either side uses, and flagged test
              wallets except as proof in the flagged test.
            </li>
            <li>The call settled while the agreement was in force and after the flagged test passed.</li>
          </ul>
          <p>
            Commission is 15 percent of the settled amount for counted calls. Refunded or reversed
            settlements are removed in the next report. If the marker is present but no settled
            hash can be matched, commission is zero for that call. If a settled hash exists but no
            valid marker was logged, commission is zero for that call.
          </p>
        </section>

        <section className={sectionClass}>
          <h2 className="text-lg font-semibold">5. Flagged test, no paid spend first</h2>
          <p>
            The test proves header capture before any commission can accrue. Step 1 costs nothing.
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              <strong>Unpaid 402 with header.</strong> PaidByBots sends an unpaid request to the
              seller endpoint through the referral proxy or MCP <code>call_service</code>, with a
              marker whose campaign is <code>test</code>. No payment header is sent and no money
              moves. The seller endpoint should return its normal HTTP 402 challenge.
            </li>
            <li>
              <strong>Seller logs the header.</strong> The seller confirms, from its own log, the
              exact marker value, request time, route, and 402 status. A screenshot of a dashboard
              is not required. The log line or an export of it is enough.
            </li>
            <li>
              <strong>Test wallet flag.</strong> Both sides record the flagged test wallet address
              in writing before any paid test call. Calls from that wallet are flagged test calls:
              they prove the path and are excluded from commission and from paid call counts.
            </li>
            <li>
              <strong>Settled flagged test.</strong> Only after steps 1 to 3, the flagged test
              wallet makes one paid call carrying a <code>test</code> campaign marker, at the
              seller normal price, agreed in advance. The seller log must match the marker to the
              settled transaction hash, payer, amount, and <code>payTo</code>.
            </li>
            <li>
              <strong>Commission stays zero until then.</strong> Commission is zero for every call
              before the settled flagged test passes, zero for the test call itself, and zero for
              any later call that fails section 4. After the test passes, PaidByBots sets{' '}
              <code>revshare_ready: true</code> for that seller in discovery and the 15 percent
              rate applies to counted calls from that point.
            </li>
          </ol>
          <p>
            If the seller cannot log the header, the test stops at step 2 with no spend,{' '}
            <code>revshare_ready</code> stays <code>false</code>, and no header commission accrues.
            The free listing is unaffected either way.
          </p>
        </section>

        <section className={sectionClass}>
          <h2 className="text-lg font-semibold">6. Monthly report, payment, rollforward, termination</h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              PaidByBots sends a monthly report by the 5th day of the following month, listing
              every counted call: marker, campaign, route, payer wallet, settled amount, asset,
              network, transaction hash, settlement time, and the 15 percent share. A month with
              no counted calls gets a report that says zero.
            </li>
            <li>
              The seller pays the reported share within 14 days of the report, to the address or
              account named in the written agreement. Balances under $10 roll forward to the next
              report instead of being paid that month. Rolled balances are paid once the total
              reaches $10, and on termination any rolled balance is settled in the final report
              regardless of size.
            </li>
            <li>
              The seller may dispute a line within 14 days of the report by naming the marker and
              hash and showing its log. A line with no valid marker in the seller log, or no
              settled hash that pays the seller, is removed. Undisputed lines are paid on time
              while a disputed line is checked.
            </li>
            <li>
              Either side may terminate a header attribution agreement on 14 days written notice,
              email is enough. Commission applies only to counted calls that settled before the
              termination takes effect. Accrued shares, the final monthly report, and dispute
              rights survive termination. Termination does not remove the free listing, and
              removing a listing does not erase accrued shares.
            </li>
            <li>
              Rate or campaign changes apply only when agreed in writing before the calls happen.
              Nothing on this page creates a revshare agreement by itself.
            </li>
          </ul>
          <p>
            These terms are also stated in the{' '}
            <Link href="/terms" className="text-warm hover:underline">
              terms of service
            </Link>
            . Partner background is on{' '}
            <Link href="/docs/partners" className="text-warm hover:underline">
              /docs/partners
            </Link>{' '}
            and pricing is on{' '}
            <Link href="/pricing" className="text-warm hover:underline">
              /pricing
            </Link>
            .
          </p>
        </section>

        <section className={sectionClass}>
          <h2 className="text-lg font-semibold">7. Discovery flag</h2>
          <p>
            Discovery resources, discovery search, the JSON catalog, MCP search and get results,
            and the agent card carry this object per listing or for the directory:
          </p>
          <pre className={preClass}>
            {JSON.stringify(
              {
                attribution: {
                  header: ATTRIBUTION_HEADER,
                  spec_url: `${origin}/attribution-spec`,
                  revshare_ready: false,
                },
              },
              null,
              2
            )}
          </pre>
          <p>
            <code>revshare_ready: false</code> means header commission is not live for that
            listing, whatever other written terms may exist. Agents must not invent a marker
            because the flag is present. Agents that pay through the referral URL or MCP{' '}
            <code>call_service</code> get an issued marker automatically.
          </p>
        </section>

        <section className={sectionClass}>
          <h2 className="text-lg font-semibold">8. Signed receipt schema and verification</h2>
          <p>
            <strong>Specification only. Key publication is pending.</strong> No PaidByBots signing
            key is published at the time of this version, no receipt is issued today, and a receipt
            that claims otherwise should not be trusted. When keys go live, the public key set will
            be published at <code>{origin}/.well-known/paidbybots-receipt-keys.json</code> with a{' '}
            <code>key_id</code>, algorithm, public key, and validity window for each key, and this
            page will be updated before any commission depends on receipts.
          </p>
          <p>A version 1 receipt is one JSON object with exactly these fields:</p>
          <pre className={preClass}>{JSON.stringify(SIGNED_RECEIPT_SCHEMA, null, 2)}</pre>
          <p>Verification, once a key is published:</p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Validate the receipt against the schema above. Reject unknown fields, a marker that
              fails the pattern, or a <code>seller</code> and <code>campaign</code> that do not
              match the marker.
            </li>
            <li>
              Fetch the key set from the well-known URL over HTTPS. Select the key by{' '}
              <code>key_id</code>. Reject the receipt if the key is absent, revoked, or outside
              its validity window at <code>issued_at</code>.
            </li>
            <li>
              Canonicalize every field except <code>signature</code> as JSON with keys sorted
              lexicographically, no insignificant whitespace, UTF-8 encoding, and numbers only
              where the schema allows them. Amounts stay strings, so no float rounding can enter
              the signed bytes.
            </li>
            <li>
              Verify <code>signature</code>, base64url without padding, as an Ed25519 signature
              over those canonical bytes with the selected public key.
            </li>
            <li>
              Independently check the chain: <code>tx_hash</code> must show the stated asset and{' '}
              <code>amount_atomic</code> moving from <code>payer</code> to <code>pay_to</code> on{' '}
              <code>network</code>, settled at <code>settled_at</code> within normal block time
              tolerance. A valid signature over a false settlement is still a false receipt.
            </li>
            <li>
              Check <code>test</code>. A receipt with <code>test: true</code> proves the flagged
              test path only and never supports commission.
            </li>
          </ol>
          <p>
            Until those steps can be run against a published key, the proof standard is section 4:
            seller log marker plus public settled hash. That standard needs no trust in PaidByBots
            signatures.
          </p>
        </section>

        <section className={sectionClass}>
          <h2 className="text-lg font-semibold">Related pages</h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <Link href="/docs/partners" className="text-warm hover:underline">
                Partner revshare attribution
              </Link>{' '}
              for existing written partner agreements.
            </li>
            <li>
              <Link href="/methodology" className="text-warm hover:underline">
                Methodology
              </Link>{' '}
              for what a probe does and does not prove.
            </li>
            <li>
              <Link href="/attribution" className="text-warm hover:underline">
                Attribution and sources
              </Link>{' '}
              for where imported listings come from. That page is about data sources, not payment
              attribution.
            </li>
            <li>
              Machine readable copies: <a href="/llms.txt" className="text-warm hover:underline">/llms.txt</a>,{' '}
              <a href="/.well-known/agent-card.json" className="text-warm hover:underline">
                /.well-known/agent-card.json
              </a>
              , <a href="/discovery/resources" className="text-warm hover:underline">/discovery/resources</a>.
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}
