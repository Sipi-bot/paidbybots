import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { siteOrigin } from '@/lib/discovery-docs';
import {
  BOOST_MONTH_PAY_ON_PROOF_USD,
  KRISTO_PARTNER,
  NEXUS_PARTNER,
  SOORA_PARTNER,
} from '@/lib/revshare/constants';

export const metadata: Metadata = {
  title: 'Partner revshare attribution',
  description:
    'How PaidByBots attributes referred x402 calls for revshare partners and builds the monthly statement of Base USDC transaction hashes.',
  alternates: { canonical: '/docs/partners' },
};

export default function PartnerDocsPage() {
  const origin = siteOrigin();
  const referral = `${origin}/r/${NEXUS_PARTNER.listingId}`;
  const kristoReferral = `${origin}/r/${KRISTO_PARTNER.listingId}`;
  const sooraReferral = `${origin}/r/${SOORA_PARTNER.listingId}`;
  return (
    <div>
      <PageHeader
        title="Partner revshare attribution"
        lede="How a buyer wallet becomes attributable, what counts on the monthly statement, and how a partner verifies every hash on Basescan."
      />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 text-sm text-ink">
        <section className="rounded-card border border-line bg-surface p-6 shadow-card space-y-3">
          <h2 className="text-lg font-semibold">Written terms this page implements</h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>Only calls from a buyer wallet that first reached the seller through a PaidByBots referral link or the PaidByBots MCP route count.</li>
            <li>The attribution window is 30 days from that wallet&apos;s first referred paid call.</li>
            <li>Excluded: the seller&apos;s own wallets, PaidByBots wallets and verifier, directory probes, and any wallet the seller disputes.</li>
            <li>A statement is issued on the 5th of each month with transaction hashes, buyer wallet, and first-referral date.</li>
            <li>Payouts below $10 roll over to the next statement.</li>
            <li>NEXUS Conductor accepted 15% revshare on 26 Dec 2026 for GET {NEXUS_PARTNER.endpointUrl}. First statement: 5 Jan 2027.</li>
            <li>Kristo Intelligence is a 15% revshare partner from 26 Dec 2026 for GET {KRISTO_PARTNER.endpointUrl} at $0.05. This partner has no boost.</li>
            <li>Soora Fragrance API (Santiago Soñora) is a 15% revshare partner from 26 Dec 2026. The hero listing is POST {SOORA_PARTNER.endpointUrl} at $0.08. This partner has no boost. Attribution is partner-level: every listing on {SOORA_PARTNER.host} counts, not only the hero.</li>
            <li>
              During a boost month the ${BOOST_MONTH_PAY_ON_PROOF_USD} Pay-On-Proof fee replaces the 15% revshare. The two are never charged together. If verified external revenue for that month is below ${BOOST_MONTH_PAY_ON_PROOF_USD}, the Pay-On-Proof fee is $0.
            </li>
          </ul>
        </section>

        <section className="rounded-card border border-line bg-surface p-6 shadow-card space-y-3">
          <h2 className="text-lg font-semibold">Header attribution spec</h2>
          <p>
            The <Link className="text-warm hover:underline" href="/attribution-spec">attribution spec</Link>{' '}
            defines the <code>X-PaidByBots-Ref</code> header, marker format{' '}
            <code>pbb_&lt;seller&gt;_&lt;campaign&gt;_&lt;nonce&gt;</code>, capture and forwarding
            rules, settled transaction hash proof, the signed receipt schema, and the flagged
            test. The referral proxy and MCP <code>call_service</code> now issue and forward that
            header and echo it on the response.
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>Under a header agreement the rate is 15 percent only when the seller log shows a valid issued marker on the paid request and a settled hash pays the seller. Either proof missing means zero for that call.</li>
            <li>The flagged test starts with an unpaid 402 request carrying a test campaign marker. The seller confirms the header from its log, both sides flag the test wallet, and only then does one settled flagged test call prove the path. Commission is zero until that settled test passes, and zero for the test call itself.</li>
            <li>Discovery shows <code>revshare_ready: false</code> for every listing until its seller passes that test and agrees the header terms in writing.</li>
            <li>Signed receipts are a specification only. Key publication is pending, so no receipt signature can be verified today.</li>
            <li>The written agreements below keep their wallet window terms until both sides amend them in writing. The same transaction is never charged twice.</li>
          </ul>
        </section>

        <section className="rounded-card border border-line bg-surface p-6 shadow-card space-y-3">
          <h2 className="text-lg font-semibold">How a wallet becomes attributed</h2>
          <p>
            x402 payments move USDC from the buyer wallet to the seller <code>payTo</code> on Base. PaidByBots never holds those funds and never signs a payment. Attribution is therefore based on a referred call that we can observe, plus the public chain.
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              The buyer agent discovers the listing through PaidByBots and receives a referral URL, for NEXUS <code>{referral}</code>, from the listing, from MCP <code>get_service</code>, or by calling MCP <code>call_service</code>.
            </li>
            <li>
              The agent calls that referral URL, or <code>call_service</code>. PaidByBots forwards the request to the seller. An unpaid call returns the seller&apos;s HTTP 402 challenge. We log the referral, the channel (<code>referral</code> or <code>mcp</code>), and the agent identifier when one is supplied.
            </li>
            <li>
              The agent retries with its own <code>PAYMENT-SIGNATURE</code> or <code>X-PAYMENT</code> header. PaidByBots reads the payer address from that already-signed payload and forwards the header unchanged. We do not create, alter, or settle the payment.
            </li>
            <li>
              The first time we observe that payer wallet on a referred paid call, the wallet is attributed. That timestamp is the first-referral date. Later paid calls from the same wallet keep the original date.
            </li>
            <li>
              On statement day we read Base USDC <code>Transfer</code> logs to the partner <code>payTo</code>. A transfer counts only when <code>Transfer.from</code> is an attributed wallet, the block time sits inside that wallet&apos;s 30-day window, the transfer is inside the statement period and on or after the partner start date, and the wallet is not excluded.
            </li>
          </ol>
        </section>

        <section className="rounded-card border border-line bg-surface p-6 shadow-card space-y-3">
          <h2 className="text-lg font-semibold">What a partner can verify</h2>
          <p>
            Each statement line is a Base transaction hash, block time, payer wallet, USDC amount, and first-referral date. Open the hash on{' '}
            <a className="text-warm hover:underline" href="https://basescan.org" rel="noreferrer" target="_blank">
              Basescan
            </a>
            . Confirm the USDC transfer went to the partner <code>payTo</code> from the listed payer. The 15% share is 15% of the attributed USDC total for the period.
          </p>
        </section>

        <section className="rounded-card border border-line bg-surface p-6 shadow-card space-y-3">
          <h2 className="text-lg font-semibold">Limits</h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>A buyer who copies the seller URL from the listing and pays the seller directly is not attributable. We never see that wallet on a referred call.</li>
            <li>An unpaid referral click does not bind a wallet. The window starts when we first see the paying wallet on a referred paid call.</li>
            <li>A self-reported wallet with no payment header is not used on the statement.</li>
            <li>Directory probes are unpaid. They do not create USDC transfers and they do not attribute wallets.</li>
            <li>If the payment header names wallet A and the on-chain <code>Transfer.from</code> is wallet B, the statement follows the chain and requires B to be attributed.</li>
            <li>PaidByBots is a relay for the buyer&apos;s signed payment header. Settlement stays between the buyer, the seller, and any facilitator.</li>
          </ul>
        </section>

        <section className="rounded-card border border-line bg-surface p-6 shadow-card space-y-3">
          <h2 className="text-lg font-semibold">Boost months</h2>
          <p>
            A boost month is a calendar month in which the partner listing is on a paid ranking boost. In that month PaidByBots charges the ${BOOST_MONTH_PAY_ON_PROOF_USD} Pay-On-Proof fee in place of the 15% revshare. The partner does not pay both.
          </p>
          <p>
            Verified external revenue is the attributed Base USDC total on that month&apos;s statement, after the same referral, window, and exclusion rules. If that total is below ${BOOST_MONTH_PAY_ON_PROOF_USD}, the Pay-On-Proof fee is $0. The monthly statement generator still lists attributed hashes and the 15% share; a boost-month invoice is settled from this rule, not by adding 15% on top of the ${BOOST_MONTH_PAY_ON_PROOF_USD} fee.
          </p>
        </section>

        <section className="rounded-card border border-line bg-surface p-6 shadow-card space-y-3">
          <h2 className="text-lg font-semibold">NEXUS listing</h2>
          <p>
            Listing:{' '}
            <Link className="text-warm hover:underline" href={`/listing/${NEXUS_PARTNER.listingId}`}>
              {origin}/listing/{NEXUS_PARTNER.listingId}
            </Link>
          </p>
          <p>
            Referral proxy: <code>{referral}</code>
          </p>
          <p>
            payTo: <code>{NEXUS_PARTNER.payTo}</code>
          </p>
          <p>
            MCP: <code>{origin}/mcp</code> with <code>get_service</code> and <code>call_service</code>. Setup notes are on{' '}
            <Link className="text-warm hover:underline" href="/docs/mcp">
              /docs/mcp
            </Link>
            .
          </p>
        </section>

        <section className="rounded-card border border-line bg-surface p-6 shadow-card space-y-3">
          <h2 className="text-lg font-semibold">Kristo Intelligence listing</h2>
          <p>
            Listing:{' '}
            <Link className="text-warm hover:underline" href={`/listing/${KRISTO_PARTNER.listingId}`}>
              {origin}/listing/{KRISTO_PARTNER.listingId}
            </Link>
          </p>
          <p>
            Referral proxy: <code>{kristoReferral}</code>
          </p>
          <p>
            payTo: <code>{KRISTO_PARTNER.payTo}</code>
          </p>
          <p>Rate 15% from 26 Dec 2026. No boost on this partner.</p>
        </section>

        <section className="rounded-card border border-line bg-surface p-6 shadow-card space-y-3">
          <h2 className="text-lg font-semibold">Soora Fragrance API listing</h2>
          <p>
            Hero listing:{' '}
            <Link className="text-warm hover:underline" href={`/listing/${SOORA_PARTNER.listingId}`}>
              {origin}/listing/{SOORA_PARTNER.listingId}
            </Link>
          </p>
          <p>
            Referral proxy: <code>{sooraReferral}</code>
          </p>
          <p>
            payTo: <code>{SOORA_PARTNER.payTo}</code>
          </p>
          <p>
            Rate 15% from 26 Dec 2026. No boost on this partner. Any listing whose endpoint is on{' '}
            <code>{SOORA_PARTNER.host}</code> is in scope. A referred paid call to any of those listings attributes the buyer wallet for the partner statement.
          </p>
        </section>
      </main>
    </div>
  );
}
