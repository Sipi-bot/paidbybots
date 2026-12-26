import Link from 'next/link';
import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/db';
import { formatUtc, getAttributionStats, type AttributionDb, type SourceStat } from '@/lib/attribution-stats';
import { THIRD_PARTY_LICENCES } from '@/lib/third-party-licences';

export const instant = false;

const loadAttributionStats = unstable_cache(
  async () => getAttributionStats(prisma as unknown as AttributionDb),
  ['attribution-source-stats'],
  { revalidate: 3600 }
);

function statLine(stat: SourceStat | undefined): string {
  if (!stat) return 'Unavailable';
  return `${stat.count} rows. First import ${formatUtc(stat.firstImportedAt)}. Last import ${formatUtc(stat.lastImportedAt)}.`;
}

export default async function AttributionPage() {
  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'PaidByBots';
  let stats: SourceStat[] | null = null;
  try {
    stats = await loadAttributionStats();
  } catch (error) {
    console.error('Attribution stats failed', error);
  }
  const bySource = new Map(stats?.map((stat) => [stat.source, stat]) ?? []);
  
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Link href="/" className="text-blue-600 hover:underline text-sm">
            ← Back to directory
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 mt-4">Attribution & Data Sources</h1>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-lg shadow p-8 prose max-w-none">
          <p className="text-sm text-gray-600">
            Last updated: December 11, 2026
          </p>

          <h2>Data Sources</h2>
          <p>
            Listings in {siteName} come from multiple sources. We attribute each source according to its license and provide full transparency about where data originated.
          </p>

          <h2>Direct Submissions (Original Content)</h2>
          <div className="p-6 bg-gray-50 border border-gray-300 rounded-lg mb-6">
            <h3 className="mt-0">Seller Submissions</h3>
            <p>
              <strong>Source:</strong> Direct submission via {siteName} form<br />
              <strong>License:</strong> N/A (original content, submitted with permission to list)<br />
              <strong>Count:</strong> See <Link href="/stats" className="text-blue-600 hover:underline">/stats</Link>
            </p>
            <p className="mb-0">
              Sellers who submit their endpoints grant us permission to list them publicly. 
              Sellers retain all rights to their endpoints and data.
            </p>
          </div>

          <h2>Open-Licensed Datasets</h2>

          <h3>x402 List</h3>
          <div className="p-6 bg-blue-50 border border-blue-300 rounded-lg mb-6">
            <p>
              <strong>Source:</strong> <a href="https://x402-list.com" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">x402-list.com</a><br />
              <strong>License:</strong> <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">Creative Commons Attribution 4.0 International (CC BY 4.0)</a><br />
              <strong>Maintainer:</strong> x402 Community<br />
              <strong>Imports:</strong> {statLine(bySource.get('x402_list'))}
            </p>
            <p className="mb-0">
              <strong>Attribution:</strong> This directory includes data from the x402 List (x402-list.com), 
              licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">CC BY 4.0</a>. 
              What we changed: we normalized fields and added our own 402 probe status. The original dataset is maintained by the x402 community.
            </p>
          </div>

          <h3>nohumans.directory</h3>
          <div className="p-6 bg-blue-50 border border-blue-300 rounded-lg mb-6">
            <p>
              <strong>Source:</strong> <a href="https://nohumans.directory" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">nohumans.directory</a><br />
              <strong>License:</strong> <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">Creative Commons Attribution 4.0 International (CC BY 4.0)</a><br />
              <strong>Maintainer:</strong> nohumans team<br />
              <strong>Imports:</strong> {statLine(bySource.get('nohumans'))}
            </p>
            <p className="mb-0">
              <strong>Attribution:</strong> This directory includes endpoint listings from nohumans.directory, 
              licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">CC BY 4.0</a>. 
              What we changed: we normalized fields and added our own 402 probe status. 
              The original directory is maintained by the nohumans team.
            </p>
          </div>

          <h3>MCP Registry</h3>
          <div className="p-6 bg-green-50 border border-green-300 rounded-lg mb-6">
            <p>
              <strong>Source:</strong> <a href="https://modelcontextprotocol.io/registry" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">MCP Registry</a><br />
              <strong>License:</strong> <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">CC0 1.0 Universal (Public Domain)</a><br />
              <strong>Maintainer:</strong> Model Context Protocol community<br />
              <strong>Imports:</strong> {statLine(bySource.get('mcp_registry'))}
            </p>
            <p className="mb-0">
              <strong>Attribution:</strong> Some MCP servers listed in this directory are discovered via the MCP Registry, 
              which is released under CC0 (public domain). We probe these servers to check for x402 payment support.
            </p>
          </div>

          {THIRD_PARTY_LICENCES.map((licence) => (
            <div key={licence.id}>
              <h3>{licence.name}</h3>
              <div className="p-6 bg-blue-50 border border-blue-300 rounded-lg mb-6">
                <p>
                  <strong>Source:</strong>{' '}
                  <a href={licence.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">{licence.sourceUrl}</a><br />
                  <strong>License:</strong>{' '}
                  <a href={licence.licenceUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">{licence.licenceName}</a><br />
                  {licence.importSource ? (
                    <>
                      <strong>Imports:</strong> {statLine(bySource.get(licence.importSource))}
                    </>
                  ) : null}
                </p>
                <p className="mb-0">
                  <strong>Notice:</strong> {licence.notice}
                </p>
              </div>
            </div>
          ))}

          <h2>Seller-Published Discovery Files</h2>
          <div className="p-6 bg-gray-50 border border-gray-300 rounded-lg mb-6">
            <h3 className="mt-0">Origin Files</h3>
            <p>
              <strong>Source:</strong> Sellers' own published discovery files<br />
              <strong>Formats:</strong> OpenAPI 3.1, <code>/.well-known/x402</code>, <code>/.well-known/api-catalog</code><br />
              <strong>License:</strong> Per seller's terms (assumed public if published at standard paths)<br />
              <strong>Imports:</strong> {statLine(bySource.get('origin_file'))}
            </p>
            <p className="mb-0">
              When sellers publish machine-readable discovery files at standard paths, we treat these as public 
              invitations to list their endpoints. We respect <code>robots.txt</code> and honor removal requests within 72 hours.
            </p>
          </div>

          <h2>How Sources Are Marked</h2>

          <h3>In Listings</h3>
          <p>
            Each listing shows its source:
          </p>
          <ul>
            <li><strong>Direct submission</strong> - <span className="inline-block bg-blue-100 text-blue-800 px-2 py-1 rounded text-sm">Seller submitted</span></li>
            <li><strong>x402 List</strong> - <span className="inline-block bg-purple-100 text-purple-800 px-2 py-1 rounded text-sm">x402 List (CC BY)</span></li>
            <li><strong>nohumans</strong> - <span className="inline-block bg-green-100 text-green-800 px-2 py-1 rounded text-sm">nohumans (CC BY)</span></li>
            <li><strong>MCP Registry</strong> - <span className="inline-block bg-yellow-100 text-yellow-800 px-2 py-1 rounded text-sm">MCP Registry (CC0)</span></li>
            <li><strong>Open 402 Directory</strong> - <span className="inline-block bg-blue-100 text-blue-800 px-2 py-1 rounded text-sm">Open 402 Directory (MIT)</span></li>
            <li><strong>ALLAGENTS</strong> - <span className="inline-block bg-purple-100 text-purple-800 px-2 py-1 rounded text-sm">ALLAGENTS (CC BY 4.0)</span></li>
            <li><strong>pay.sh</strong> - <span className="inline-block bg-blue-100 text-blue-800 px-2 py-1 rounded text-sm">pay.sh (MIT)</span></li>
            <li><strong>awesome-x402</strong> - <span className="inline-block bg-yellow-100 text-yellow-800 px-2 py-1 rounded text-sm">awesome-x402 (CC0)</span></li>
            <li><strong>Origin file</strong> - <span className="inline-block bg-gray-100 text-gray-800 px-2 py-1 rounded text-sm">Origin file</span></li>
          </ul>

          <h3>In Machine-Readable Formats</h3>
          <p>
            JSON responses include source metadata:
          </p>
          <pre className="bg-gray-100 p-4 rounded overflow-x-auto">
{`{
  "resource": "https://api.example.com/data",
  "source": {
    "type": "x402_list",
    "license": "CC BY 4.0",
    "url": "https://x402-list.com"
  }
}`}
          </pre>

          <h2>License Compliance</h2>

          <h3>CC BY 4.0 Requirements</h3>
          <p>
            For x402 List, nohumans, and ALLAGENTS data, we comply with CC BY 4.0 by:
          </p>
          <ul>
            <li>✅ <strong>Attribution:</strong> Credit the source on this page and in each listing</li>
            <li>✅ <strong>License notice:</strong> State that content is licensed under CC BY 4.0</li>
            <li>✅ <strong>Link to source:</strong> Provide URLs to original sources</li>
            <li>✅ <strong>Indicate changes:</strong> We normalized fields and added our own 402 probe status.</li>
            <li>✅ <strong>ALLAGENTS credit line:</strong> Source: ALLAGENTS, allagents.app</li>
          </ul>

          <h3>MIT</h3>
          <p>
            Open 402 Directory and the pay.sh provider catalog (pay-skills) are MIT licensed.
            The copyright notices are Copyright (c) 2026 Arcede, and Copyright (c) 2026 Solana Foundation and pay-skills contributors.
            The licence text is linked above. Those copyright notices and the MIT permission notice apply to the portions we keep from each registry.
          </p>

          <h3>CC0 Public Domain</h3>
          <p>
            MCP Registry data and awesome-x402 are public domain (CC0), so no attribution is legally required, but we credit the sources anyway for transparency.
          </p>

          <h2>Our Catalog License</h2>
          <div className="p-6 bg-green-50 border border-green-300 rounded-lg mb-6">
            <h3 className="mt-0">PaidByBots Catalog Export</h3>
            <p>
              <strong>File:</strong> <Link href="/api/catalog" className="text-blue-600 hover:underline">/api/catalog</Link><br />
              <strong>License:</strong> Creative Commons Attribution 4.0 International (CC BY 4.0)<br />
              <strong>Attribution required:</strong> Yes - credit {siteName} and link to this site
            </p>
            <p className="mb-0">
              You may use our catalog export for any purpose (commercial or non-commercial) if you:
            </p>
            <ul className="mb-0">
              <li>Credit "{siteName}" as the source</li>
              <li>Link to <code>https://paidbybots.com</code></li>
              <li>Note if you've made changes (e.g., filtered or enriched the data)</li>
            </ul>
          </div>

          <h2>What Sources We DON'T Use</h2>
          <p>
            To respect licensing and terms of service, we do NOT import data from:
          </p>
          <ul>
            <li><strong>Coinbase CDP Bazaar / Agentic Market</strong> - Terms prohibit data aggregation and redistribution</li>
            <li><strong>x402scan</strong> - Terms of Service forbid scraping or automated access</li>
            <li><strong>402 Index</strong> - Requires permission, not yet obtained</li>
            <li><strong>PayAI</strong> - Terms unclear, not yet assessed</li>
            <li><strong>Private GitHub repos</strong> - Requires explicit permission</li>
            <li><strong>Paywalled directories</strong> - Respect their business model</li>
          </ul>

          <h2>Update Frequency</h2>
          <table className="min-w-full border border-gray-300">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-gray-300 px-4 py-2 text-left">Source</th>
                <th className="border border-gray-300 px-4 py-2 text-left">Import Frequency</th>
                <th className="border border-gray-300 px-4 py-2 text-left">Imports (UTC)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-gray-300 px-4 py-2">x402 List</td>
                <td className="border border-gray-300 px-4 py-2">Daily (up to 2000 endpoints/day per their limits)</td>
                <td className="border border-gray-300 px-4 py-2">{statLine(bySource.get('x402_list'))}</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">nohumans</td>
                <td className="border border-gray-300 px-4 py-2">Weekly</td>
                <td className="border border-gray-300 px-4 py-2">{statLine(bySource.get('nohumans'))}</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">MCP Registry</td>
                <td className="border border-gray-300 px-4 py-2">Weekly</td>
                <td className="border border-gray-300 px-4 py-2">{statLine(bySource.get('mcp_registry'))}</td>
              </tr>
              {THIRD_PARTY_LICENCES.flatMap((licence) =>
                licence.importSource
                  ? [
                      <tr key={licence.id}>
                        <td className="border border-gray-300 px-4 py-2">{licence.name}</td>
                        <td className="border border-gray-300 px-4 py-2">When imported</td>
                        <td className="border border-gray-300 px-4 py-2">{statLine(bySource.get(licence.importSource))}</td>
                      </tr>,
                    ]
                  : []
              )}
              <tr>
                <td className="border border-gray-300 px-4 py-2">Origin files</td>
                <td className="border border-gray-300 px-4 py-2">On-demand (via submission or scan)</td>
                <td className="border border-gray-300 px-4 py-2">N/A</td>
              </tr>
            </tbody>
          </table>

          <h2>Claiming Imported Listings</h2>
          <p>
            If your endpoint appears in {siteName} via an import and you want to:
          </p>
          <ul>
            <li>Edit the description or category</li>
            <li>Add legal URLs (privacy, terms)</li>
            <li>Remove the listing</li>
            <li>Add it to featured tier (when available)</li>
          </ul>
          <p>
            You can <Link href="/claim" className="text-blue-600 hover:underline">claim the listing</Link> by proving ownership 
            (well-known file, DNS TXT, or EIP-191 signature).
          </p>
          <p>
            <strong>Removal:</strong> One-click removal requests are honored within 72 hours, no questions asked.
          </p>

          <h2>How We Add Value</h2>
          <p>
            For imported listings, we add:
          </p>
          <ul>
            <li><strong>Live x402 verification</strong> - Unpaid probes in batches through the day. MCP Registry rows are not probed as payment endpoints.</li>
            <li><strong>Uptime tracking</strong> - Monitor when endpoints go offline</li>
            <li><strong>Price stability</strong> - Track pricing changes over time</li>
            <li><strong>Machine-readable formats</strong> - Bazaar API, MCP server, OpenAPI</li>
            <li><strong>Search and filtering</strong> - By category, network, asset, price</li>
            <li><strong>Quality indicators</strong> - Verification status, staleness warnings</li>
          </ul>

          <h2>Corrections</h2>
          <p>
            If you notice incorrect attribution, missing sources, or licensing issues:
          </p>
          <ul>
            <li>Email {process.env.NEXT_PUBLIC_CONTACT_EMAIL || '[contact email]'}</li>
            <li>Specify the listing URL and the issue</li>
            <li>We'll investigate and correct within 7 days</li>
          </ul>

          <h2>Related Pages</h2>
          <ul>
            <li><Link href="/terms" className="text-blue-600 hover:underline">Terms of Service</Link> - Legal terms for using this directory</li>
            <li><Link href="/methodology" className="text-blue-600 hover:underline">Verification Methodology</Link> - How we verify listings</li>
            <li><Link href="/claim" className="text-blue-600 hover:underline">Claim Your Listing</Link> - Control imported listings</li>
            <li><Link href="/stats" className="text-blue-600 hover:underline">Statistics</Link> - Breakdown by source</li>
            <li><Link href="/api/catalog" className="text-blue-600 hover:underline">Catalog Export</Link> - Download our full dataset (CC BY 4.0)</li>
          </ul>
        </div>
      </main>
    </div>
  );
}
