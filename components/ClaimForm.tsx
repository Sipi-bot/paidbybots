'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CopyButton } from '@/components/CopyButton';

type TokenBody = {
  token: string;
  endpointUrl: string;
  expiresAt: string;
  instructions: {
    wellKnown: { path: string; content: string };
    dns: { name: string; type: string; value: string };
    signature: { message: string };
  };
};

type Props = { initialEndpoint?: string };

async function postJson(path: string, body: Record<string, string>) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string; claimed?: boolean };
  return { ok: response.ok, data };
}

export function ClaimForm({ initialEndpoint = '' }: Props) {
  const [endpointUrl, setEndpointUrl] = useState(initialEndpoint);
  const [tokenBody, setTokenBody] = useState<TokenBody | null>(null);
  const [signature, setSignature] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function generateToken(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    setTokenBody(null);
    const result = await postJson('/api/claim/generate-token', { endpointUrl });
    setBusy(false);
    if (!result.ok || !('token' in result.data)) {
      setError(result.data.error || 'Could not generate a token');
      return;
    }
    setTokenBody(result.data as TokenBody);
    setMessage('Claim started, not finished. Resume here: publish one proof below, then verify before the token expires. No need to restart unless it expires. Claiming is free.');
  }

  async function verify(path: '/api/claim/well-known' | '/api/claim/dns' | '/api/claim/signature') {
    if (!tokenBody) return;
    setBusy(true);
    setError('');
    setMessage('');
    const body: Record<string, string> = { endpointUrl: tokenBody.endpointUrl, token: tokenBody.token };
    if (path === '/api/claim/signature') body.signature = signature;
    const result = await postJson(path, body);
    setBusy(false);
    if (!result.ok) {
      setError(result.data.error || 'Verification failed');
      return;
    }
    setMessage(result.data.claimed ? 'Claimed. This listing is now marked as yours.' : 'Verification succeeded.');
  }

  return (
    <div className="not-prose rounded-card border border-line bg-canvas p-4">
      <form onSubmit={generateToken} className="space-y-3">
        <label className="block text-sm font-bold" htmlFor="endpoint-url-token">
          Endpoint URL
        </label>
        <input
          type="url"
          id="endpoint-url-token"
          required
          value={endpointUrl}
          onChange={(event) => setEndpointUrl(event.target.value)}
          className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-ink"
          placeholder="https://api.example.com/data"
        />
        <button type="submit" disabled={busy} className="rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink disabled:opacity-50">
          {busy ? 'Working…' : 'Generate token'}
        </button>
      </form>

      {tokenBody && (
        <div className="mt-6 space-y-4 text-sm">
          <p>
            Token expires {tokenBody.expiresAt}. Publish one of these, then verify. No email is collected.
          </p>
          <div>
            <p className="font-semibold">Well-known file</p>
            <p>
              {tokenBody.instructions.wellKnown.path}
            </p>
            <pre className="overflow-x-auto rounded-xl bg-surface p-3 text-ink">{tokenBody.instructions.wellKnown.content}</pre>
            <div className="mt-2 flex flex-wrap gap-2">
              <CopyButton value={tokenBody.instructions.wellKnown.content} label="Copy file" />
              <button type="button" disabled={busy} onClick={() => verify('/api/claim/well-known')} className="rounded-full bg-warm px-3 py-1 text-sm font-medium text-warm-ink disabled:opacity-50">
                Verify well-known file
              </button>
            </div>
          </div>
          <div>
            <p className="font-semibold">DNS TXT</p>
            <pre className="overflow-x-auto rounded-xl bg-surface p-3 text-ink">{`${tokenBody.instructions.dns.name} ${tokenBody.instructions.dns.type} ${tokenBody.instructions.dns.value}`}</pre>
            <div className="mt-2 flex flex-wrap gap-2">
              <CopyButton value={`${tokenBody.instructions.dns.name} ${tokenBody.instructions.dns.type} ${tokenBody.instructions.dns.value}`} label="Copy record" />
              <button type="button" disabled={busy} onClick={() => verify('/api/claim/dns')} className="rounded-full bg-warm px-3 py-1 text-sm font-medium text-warm-ink disabled:opacity-50">
                Verify DNS TXT
              </button>
            </div>
          </div>
          <div>
            <p className="font-semibold">Wallet signature</p>
            <p>Sign this exact message with the payTo wallet:</p>
            <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl bg-surface p-3 text-ink">{tokenBody.instructions.signature.message}</pre>
            <CopyButton value={tokenBody.instructions.signature.message} label="Copy message" />
            <label className="block font-semibold mt-2" htmlFor="claim-signature">
              Signature
            </label>
            <textarea
              id="claim-signature"
              value={signature}
              onChange={(event) => setSignature(event.target.value)}
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-ink"
              rows={3}
            />
            <button type="button" disabled={busy || !signature.trim()} onClick={() => verify('/api/claim/signature')} className="mt-2 rounded-full bg-warm px-3 py-1 text-sm font-medium text-warm-ink disabled:opacity-50">
              Verify signature
            </button>
          </div>
        </div>
      )}

      {message && (
        <div className="mt-4 space-y-2">
          <p className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent-soft-ink">{message}</p>
          {message.startsWith('Claimed') && (
            <p className="text-sm text-muted">
              Claim complete. Your next step is a free readiness sample, before any paid offer:{' '}
              <a href="https://sipiteno.com/three-doors#seller" className="text-warm hover:underline">
                Reply SELLER, free readiness sample
              </a>
              {' '}or open your{' '}
              <Link href="/dashboard" className="text-warm hover:underline">
                free seller dashboard
              </Link>
              .
            </p>
          )}
        </div>
      )}
      {error && <p className="mt-4 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{error}</p>}
    </div>
  );
}
