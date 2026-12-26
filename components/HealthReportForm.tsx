'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CopyButton } from '@/components/CopyButton';
import { SELLER_LEAD_CONSENT_LABEL } from '@/lib/seller-lead';
import { captureUtmFromLocation } from '@/lib/utm';

const SPRINT_CTA_HREF =
  'https://sipiteno.com/sprint?utm_source=paidbybots&utm_medium=referral&utm_campaign=health_report&utm_content=sprint_cta';

type HealthFix = { priority: number; title: string; detail: string };

type SummaryResponse = {
  domain: string;
  score: number;
  summary: string;
  highlights: string[];
  listed: boolean;
  verified: boolean;
  listingId: string | null;
  unlocked: boolean;
  paid: false;
  error?: string;
  checks?: Record<string, unknown>;
  fixes?: HealthFix[];
  badgeSnippet?: string;
};

export function HealthReportForm({
  initialDomain = '',
  fixItLink = null,
}: {
  initialDomain?: string;
  fixItLink?: string | null;
}) {
  const [domain, setDomain] = useState(initialDomain);
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState<SummaryResponse | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

  async function runReport(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    const response = await fetch(`/api/health-report?domain=${encodeURIComponent(domain)}`);
    const data = (await response.json().catch(() => ({}))) as SummaryResponse;
    setBusy(false);
    if (!response.ok) {
      setError(data.error || 'Health report failed');
      return;
    }
    setResult(data);
  }

  async function unlock(event: React.FormEvent) {
    event.preventDefault();
    if (!result) return;
    setUnlocking(true);
    setError('');
    const utm = captureUtmFromLocation();
    const response = await fetch('/api/health-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        domain: result.domain,
        email,
        consent,
        utmSource: utm.utmSource,
        utmMedium: utm.utmMedium,
        utmCampaign: utm.utmCampaign,
        utmContent: utm.utmContent,
        utmTerm: utm.utmTerm,
        sourcePage: utm.sourcePage || '/health',
      }),
    });
    const data = (await response.json().catch(() => ({}))) as SummaryResponse;
    setUnlocking(false);
    if (!response.ok) {
      setError(data.error || 'Could not unlock the full report');
      return;
    }
    setResult(data);
  }

  return (
    <div>
      <form onSubmit={runReport} className="flex min-w-0 max-w-full flex-col gap-3 sm:flex-row">
        <label className="sr-only" htmlFor="health-domain">
          Domain
        </label>
        <input
          id="health-domain"
          type="text"
          required
          value={domain}
          onChange={(event) => setDomain(event.target.value)}
          placeholder="api.example.com"
          className="w-full min-w-0 rounded-xl border border-line bg-surface px-4 py-3 text-ink placeholder:text-faint"
        />
        <button type="submit" disabled={busy} className="rounded-full bg-warm px-5 py-3 text-sm font-medium text-warm-ink disabled:opacity-50">
          {busy ? 'Checking…' : 'Run free report'}
        </button>
      </form>
      <p className="mt-2 text-sm text-muted">The report never pays. Checks use unpaid HTTPS requests and are limited per network.</p>
      {busy && <p className="mt-6 text-sm text-muted">Fetching discovery files and unpaid 402 responses…</p>}
      {error && (
        <p className="mt-4 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="mt-6 min-w-0 max-w-full space-y-4 text-sm">
          <p className="text-3xl font-semibold tracking-tight text-ink">{result.score}/100</p>
          <p className="text-ink">{result.summary}</p>
          <ul className="space-y-1 text-muted">
            {result.highlights.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>
            <img
              src={`/badge/${result.domain}.svg`}
              alt="Listed on PaidByBots"
              width={280}
              height={44}
            />
          </p>
          {!result.unlocked && (
            <form onSubmit={unlock} className="space-y-3 rounded-xl border border-line bg-canvas p-4">
              <h2 className="font-semibold text-ink">Unlock the full fix list</h2>
              <p className="text-muted">The score and summary are free. Enter an email to see every prioritised fix.</p>
              <label className="block text-sm font-medium text-ink" htmlFor="health-email">
                Email
              </label>
              <input
                id="health-email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-ink"
              />
              <label className="flex items-start gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                  required
                />
                <span>{SELLER_LEAD_CONSENT_LABEL}</span>
              </label>
              <button type="submit" disabled={unlocking} className="rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink disabled:opacity-50">
                {unlocking ? 'Unlocking…' : 'Email me the full report'}
              </button>
            </form>
          )}
          {result.unlocked && result.fixes && (
            <div>
              <h2 className="mb-2 font-semibold text-ink">Prioritised fixes</h2>
              {result.fixes.length === 0 ? (
                <p className="text-muted">No fixes from the sampled checks.</p>
              ) : (
                <ol className="space-y-3">
                  {result.fixes.map((fix) => (
                    <li key={`${fix.priority}-${fix.title}`} className="rounded-xl border border-line p-3">
                      <p className="font-medium text-ink">{fix.title}</p>
                      <p className="mt-1 text-muted">{fix.detail}</p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
          {result.badgeSnippet && (
            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 className="font-semibold text-ink">Badge snippet</h2>
                <CopyButton value={result.badgeSnippet} label="Copy HTML" />
              </div>
              <pre className="overflow-x-auto rounded-xl bg-canvas p-3 text-ink">{result.badgeSnippet}</pre>
            </div>
          )}
          <div className="rounded-xl border border-line bg-canvas p-4">
            <h2 className="font-semibold text-ink">Want this fixed on production in 7 business days?</h2>
            <p className="mt-2 text-muted">
              This page is the free Seller Audit. If you want the failed checks fixed on your live domain, the Agent-Ready Checkout and MCP Sprint is $1,500, pay on proof. $0 upfront. You pay only after every agreed check passes live. 3 slots per month.
            </p>
            <p className="mt-3">
              <a
                href={SPRINT_CTA_HREF}
                className="inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
                rel="noopener noreferrer"
              >
                See sprint details ($0 upfront)
              </a>
            </p>
          </div>
          <div className="rounded-xl border border-line bg-canvas p-4">
            <h2 className="font-semibold text-ink">Fix-It Sprint</h2>
            <p className="mt-2 text-muted">
              We fix every item and list you in 35+ agent catalogs in 7 days, $149 one-time, full refund if we can&apos;t fix every item.
            </p>
            {fixItLink ? (
              <p className="mt-3">
                <a href={fixItLink} className="inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink" rel="noopener noreferrer">
                  Start the Fix-It Sprint, $149
                </a>
              </p>
            ) : null}
            <p className="mt-3 text-muted">
              Or keep it free: we take 15% only of verified paid calls we send you.{' '}
              <a href="mailto:sales@sipiteno.com" className="text-warm hover:underline">
                sales@sipiteno.com
              </a>
            </p>
          </div>
          <p className="flex flex-wrap gap-4">
            <Link href="/submit" className="text-warm hover:underline">
              List an endpoint
            </Link>
            <Link href="/pricing" className="text-warm hover:underline">
              Pricing
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
