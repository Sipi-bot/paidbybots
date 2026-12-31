import Link from 'next/link';

export default function TermsPage() {
  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'PaidByBots';
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://paidbybots.com';
  const company = process.env.NEXT_PUBLIC_COMPANY_NAME || 'Sipiteno Ltd';

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Link href="/" className="text-blue-600 hover:underline text-sm">
            ← Back to directory
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 mt-4">Terms of Service</h1>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-lg shadow p-8 prose max-w-none">
          <p>
            <strong>Last updated:</strong> December 27, 2026
          </p>
          <p>
            These terms govern {siteName} at {siteUrl}, operated by {company}, Larnaca, Cyprus.
          </p>

          <h2>Agreement</h2>
          <p>
            By using the directory, submitting a listing, claiming one, or calling the API or MCP server, you agree to these terms. If you disagree, do not use the service.
          </p>

          <h2>Who may use this service</h2>
          <ul>
            <li>You must be at least 18, or 16 in the EU with parental consent.</li>
            <li>You must have authority to agree, including for any endpoint you submit.</li>
            <li>You may not use the service if sanctions or other law prohibit you from doing so.</li>
          </ul>

          <h2>What the service is</h2>
          <p>
            {siteName} is a directory of HTTP endpoints that ask for payment with the x402 protocol. We:
          </p>
          <ul>
            <li>List endpoints submitted by sellers, found in sellers&apos; own origin files, or imported from sources named on the <Link href="/attribution" className="text-blue-600 hover:underline">attribution page</Link>.</li>
            <li>Probe with an unpaid GET or POST, at most once per route per hour, using the User-Agent PaidByBotsProbe/1.0.</li>
            <li>Publish search, a Bazaar-shaped discovery API, an OpenAPI file, and an MCP server. Those directory reads are free.</li>
            <li>Let a seller claim or remove a listing by proving control of the host or of the payTo wallet.</li>
          </ul>
          <p>
            We do not process the payment a buyer sends to a seller. We do not guarantee uptime, price accuracy, data quality, or that a payment will unlock the advertised response. Read the <Link href="/methodology" className="text-blue-600 hover:underline">methodology</Link> for what a probe does and does not prove.
          </p>

          <h2>Submitting an endpoint</h2>
          <p>You grant us a worldwide, non-exclusive, royalty-free license to display the listing, include it in machine-readable exports, and probe the URL.</p>
          <p>You represent that:</p>
          <ul>
            <li>You are allowed to list the endpoint.</li>
            <li>The listing complies with the <Link href="/submission-rules" className="text-blue-600 hover:underline">submission rules</Link> and the <Link href="/acceptable-use" className="text-blue-600 hover:underline">acceptable use policy</Link>.</li>
            <li>The payment address, price, and description are not knowingly false.</li>
            <li>The endpoint does not break the law or other people&apos;s rights.</li>
          </ul>
          <p>
            We may reject, correct, or delist an endpoint. Imported rows stay unclaimed until the seller proves control. We do not store email addresses or personal names copied from imports.
          </p>

          <h2>Claims and removal</h2>
          <p>
            A claim requires a token from <code>POST /api/claim/generate-token</code> and one of: a file at <code>/.well-known/paidbybots-claim.txt</code>, a DNS TXT record, or an EIP-191 signature from the listing&apos;s payTo address. The same proofs authorize <code>POST /api/removal</code>, which deletes the listing when the proof checks out. See <Link href="/claim" className="text-blue-600 hover:underline">/claim</Link>.
          </p>

          <h2>Sponsored shelf and featured placement</h2>
          <p>
            A sponsored shelf is a labelled block of at most 6 third-party listings, sold as Category
            Sponsor at $199 per month or exchanged as a 7-day partner barter. Every shelf card is
            labelled Sponsored and machine-readable exports carry <code>sponsored: true</code> with a
            shelf identifier where available. Sponsorship never changes directory ranking, verification
            status, probe results, or any score, and first-party listings are excluded. Each shelf runs
            only between agreed start and end dates and switches off automatically at the end date.
            Performance is reported only as verified external paid calls with transaction hashes.
            There is no refund for a placement period already shown.
          </p>
          <p>
            Launch Boost: for 30 days from payment, up to 2 active Launch Boost listings are shown first
            in their category and in searches within that category on the website, ahead of other
            listings. The earliest paid listings get these slots. Each active Launch Boost card is
            labelled Sponsored. Additional Launch Boost listings, and listings whose 30 days have ended,
            appear in the normal order. Launch Boost does not change verification, probe results, scores,
            or the order of API and agent feeds. First-party listings are never Sponsored.
          </p>

          <h2>First-party listings</h2>
          <p>
            {company} also operates endpoints in this directory. Those rows have <code>operator_type: first_party</code>. They are listed first in the default directory order, carry an operator badge, and are excluded from featured slots. Details are on the <Link href="/conflict-of-interest" className="text-blue-600 hover:underline">conflict of interest</Link> page.
          </p>


          <h2>Listing fees and revenue share</h2>
          <p>
            Listing an endpoint is free. Claiming a listing is free. The default revenue share is
            0 percent. A revenue share applies only when a seller agrees it with Sipiteno in
            writing before the calls happen. Nothing in these terms or in the attribution spec
            creates a revenue share agreement by itself.
          </p>
          <p>
            Under a header attribution agreement the rate is 15 percent, and it applies only to a
            call that carries both proofs in the{' '}
            <Link href="/attribution-spec" className="text-blue-600 hover:underline">attribution spec</Link>:
            a valid <code>X-PaidByBots-Ref</code> marker, format{' '}
            <code>pbb_&lt;seller&gt;_&lt;campaign&gt;_&lt;nonce&gt;</code>, issued by PaidByBots
            and logged by the seller on the paid request, and a settled on-chain transaction hash
            that pays the agreed asset and amount to the seller payTo address from an external
            buyer wallet. No marker, no commission. No settled hash, no commission. Excluded:
            seller, Sipiteno and PaidByBots wallets, and test, probe, canary, relayer and flagged
            test wallets. Calls from any other channel are the seller revenue in full.
          </p>
          <p>
            Commission is zero until the flagged test in the attribution spec passes: the seller
            logs the header on an unpaid 402 request at no spend, both sides flag the test wallet
            in writing, and one settled flagged test transaction matches marker to hash. The test
            call itself earns no commission. Discovery shows <code>revshare_ready: false</code>{' '}
            for a seller until that test passes.
          </p>
          <p>
            PaidByBots sends a monthly report by the 5th day of the following month listing each
            counted call with marker, payer, amount, network and transaction hash, including a
            zero report for a month with no counted calls. The seller pays the reported 15
            percent share within 14 days of the report. Balances under $10 roll forward to the
            next report, are paid once the total reaches $10, and are settled in the final report
            on termination regardless of size. The seller may dispute a line within 14 days by
            naming the marker and hash and showing its log. A line with no valid marker or no
            settled hash that pays the seller is removed.
          </p>
          <p>
            Either side may terminate a header attribution agreement on 14 days written notice,
            email is enough. Commission applies only to counted calls that settled before
            termination takes effect. Accrued shares, the final report and dispute rights survive
            termination. Termination does not remove the free listing. Existing written partner
            agreements keep their own terms until both sides amend them in writing, and the same
            transaction is never charged twice.
          </p>

          <h2>Maintenance and corrections</h2>
          <p>
            Corrections are free. If a price, description, category, network or payTo address on a
            listing is wrong, tell us at sales@sipiteno.com or claim the listing and edit it.
            Re-verification after a seller fixes an endpoint is free. Removal is free and honoured
            within 72 hours. Paid services are optional. Paying never skips the 402 check, never
            changes a probe result, and never turns a failing endpoint into a verified listing.
          </p>

          <h2>Signed receipts, honest status</h2>
          <p>
            Today you can verify a listing verdict yourself: probe the endpoint unpaid, read the
            HTTP 402 challenge, and compare price, network and payTo address with the listing.
            The signed receipt JSON schema and signature verification rules are published in the{' '}
            <Link href="/attribution-spec" className="text-blue-600 hover:underline">attribution spec</Link>,
            but signed receipts are a specification, not a live feature. No signing key is
            published yet, so no PaidByBots receipt signature can be verified today. We will not
            charge revenue share that depends on signed receipts until the key set is published,
            a flagged test transaction settles end to end, and both sides can verify the receipt.
            Until then the proof standard is the seller log marker plus the public settled hash.
          </p>

          <h2>Statistics, honest status</h2>
          <p>
            Public listing pages show verification status, price and last checked time. They do not
            show call counts or revenue figures, and the claim page does not promise a dashboard or
            discovery statistics. Seller Paid Call Watch, described on the pricing page, is the
            paid way to get alerts instead of watching a wallet. It reports only what can be
            verified: settled transactions with hashes, and probe results with the exact failing
            route.
          </p>

          <h2>Acceptable use</h2>
          <ul>
            <li>Do not overload the service, bypass rate limits, or attack the probe.</li>
            <li>Do not submit listings you do not control, except through the published importers we run ourselves.</li>
            <li>Do not use the directory to distribute malware, stolen data, or anything illegal.</li>
          </ul>
          <p>
            Reports of illegal content go through the <Link href="/dsa-notice" className="text-blue-600 hover:underline">DSA notice form</Link>.
          </p>

          <h2>No warranties</h2>
          <p className="uppercase font-bold">
            The directory is provided as is, without warranties of any kind.
          </p>
          <p>
            We do not warrant availability, that an endpoint is safe or honest, that a displayed price is current, or that machine-readable formats will stay unchanged. Verification is a technical check of an HTTP 402 response, nothing more.
          </p>

          <h2>Liability</h2>
          <p>
            To the fullest extent Cyprus law allows, we are not liable for lost money, lost data, downtime, a seller&apos;s conduct, or reliance on a listing. Where liability cannot be excluded, it is limited to the amount you paid us in the previous 12 months, which is zero if you only browsed. Nothing here limits liability for intent or gross negligence, or any liability the law does not let us limit.
          </p>

          <h2>Indemnity</h2>
          <p>
            If you submit a listing, you will cover claims that arise from that listing or from your breach of these terms, including reasonable legal costs, except to the extent we caused the claim.
          </p>

          <h2>Law and changes</h2>
          <p>
            Cyprus law governs these terms. Courts in Cyprus have jurisdiction. If you are an EU consumer, you keep the mandatory protections of your home country and may sue there.
          </p>
          <p>
            We may update these terms by posting a new version on this page. Continued use after the update is acceptance. The <Link href="/privacy" className="text-blue-600 hover:underline">privacy policy</Link>, acceptable use policy, and submission rules are part of the agreement.
          </p>

          <p className="text-sm text-gray-600 mt-8">
            x402 and the x402 logo design are trademarks of LF Projects, LLC. {siteName} is not affiliated with the x402 Foundation, Coinbase, or the Linux Foundation.
          </p>
          <p className="text-sm text-gray-600">
            <strong>Company:</strong> {company}
            <br />
            <strong>Location:</strong> {process.env.NEXT_PUBLIC_COMPANY_LOCATION || 'Larnaca, Cyprus'}
          </p>
        </div>
      </main>
    </div>
  );
}
