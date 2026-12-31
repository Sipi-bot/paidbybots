'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CopyButton } from '@/components/CopyButton';
import { displayNetwork } from '@/lib/payment-display';
import { CheckAlertForm } from '@/components/CheckAlertForm';

type Option = {
  family: 'evm' | 'solana' | 'kaspa';
  price: string;
  asset: string;
  network: string;
  payTo: string;
  testnet: boolean;
  verifies: boolean;
};

type CheckResponse = {
  url: string;
  paid: false;
  probe: {
    success: boolean;
    status: string;
    message: string;
    x402Version: string | null;
    method: string | null;
    httpStatus: number | null;
    postOnly: boolean;
    failureClass: string | null;
  };
  options: Option[];
  discovery: { wellKnownX402: boolean; openapi: boolean; apiCatalog: boolean };
  notes: string[];
  links: { claim: string; submit: string };
  error?: string;
};

function statusTone(result: CheckResponse): string {
  if (result.probe.success) return 'bg-accent-soft text-accent-soft-ink';
  if (result.probe.failureClass === 'solana_only') return 'bg-warn-soft text-warn';
  return 'bg-danger-soft text-danger';
}

function familyLabel(family: Option['family']): string {
  switch (family) {
    case 'evm':
      return 'EVM';
    case 'solana':
      return 'Solana';
    case 'kaspa':
      return 'Kaspa';
    default: {
      const exhaustive: never = family;
      return exhaustive;
    }
  }
}

export function CheckForm({ initialUrl = '' }: { initialUrl?: string }) {
  const [url, setUrl] = useState(initialUrl);
  const [result, setResult] = useState<CheckResponse | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    const response = await fetch(`/api/check?url=${encodeURIComponent(url)}`);
    const data = (await response.json().catch(() => ({}))) as CheckResponse;
    setBusy(false);
    if (!response.ok) {
      setError(data.error || 'Check failed');
      return;
    }
    setResult(data);
  }

  return (
    <div>
      <form onSubmit={onSubmit} className="flex min-w-0 max-w-full flex-col gap-3 sm:flex-row">
        <label className="sr-only" htmlFor="check-url">
          Endpoint URL
        </label>
        <input
          id="check-url"
          type="url"
          required
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://api.example.com/resource"
          className="w-full min-w-0 rounded-xl border border-line bg-surface px-4 py-3 text-ink placeholder:text-faint"
        />
        <button type="submit" disabled={busy} className="rounded-full bg-warm px-5 py-3 text-sm font-medium text-warm-ink disabled:opacity-50">
          {busy ? 'Checking…' : 'Check 402'}
        </button>
      </form>
      <p className="mt-2 text-sm text-muted">The check never pays. It is limited per network.</p>
      {busy && <p className="mt-6 text-sm text-muted">Requesting the endpoint without paying…</p>}
      {error && (
        <p className="mt-4 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="mt-6 min-w-0 max-w-full space-y-4 text-sm">
          <p className={`inline-flex max-w-full rounded-full px-3 py-1 font-medium [overflow-wrap:anywhere] ${statusTone(result)}`}>
            {result.probe.status} · HTTP {result.probe.httpStatus ?? '—'} via {result.probe.method ?? 'no method'}
          </p>
          <p className="text-ink">{result.probe.message}</p>
          {result.notes.map((note) => (
            <p key={note} className="rounded-xl bg-warn-soft px-3 py-2 text-warn">
              {note}
            </p>
          ))}
          <div>
            <h2 className="mb-2 font-semibold text-ink">Payment options</h2>
            {result.options.length === 0 ? (
              <p className="text-muted">No EVM, Solana, or Kaspa option parsed.</p>
            ) : (
              <ul className="space-y-2">
                {result.options.map((option) => (
                  <li key={`${option.family}-${option.network}-${option.payTo}`} className="min-w-0 max-w-full rounded-xl border border-line p-3">
                    <p className="min-w-0 text-ink [overflow-wrap:anywhere]">
                      {familyLabel(option.family)} · {option.price || '—'} {option.asset} · {displayNetwork(option.network) || option.network}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs break-all text-muted">
                      payTo {option.payTo}
                      <CopyButton value={option.payTo} label="Copy payTo" />
                    </p>
                    <p className="mt-1 text-faint">{option.verifies ? 'Option verifies' : 'Incomplete or testnet'}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="flex flex-wrap items-center gap-2 text-muted">
            <span className="break-all">{result.url}</span>
            <CopyButton value={result.url} label="Copy URL" />
          </p>
          <p className="text-muted">
            Discovery files: /.well-known/x402 {result.discovery.wellKnownX402 ? 'yes' : 'no'}, openapi.json{' '}
            {result.discovery.openapi ? 'yes' : 'no'}, api-catalog {result.discovery.apiCatalog ? 'yes' : 'no'}.
          </p>
          <CheckAlertForm checkedUrl={result.url} />
          <p className="flex gap-4">
            <Link href={result.links.claim} className="text-warm hover:underline">
              Claim this listing (free)
            </Link>
            <Link href={result.links.submit} className="text-warm hover:underline">
              Submit this URL
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
