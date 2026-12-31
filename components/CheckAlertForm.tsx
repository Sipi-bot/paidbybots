'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CHECK_ALERT_CONSENT_LABEL } from '@/lib/check-alert';

export function CheckAlertForm({ checkedUrl }: { checkedUrl: string }) {
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setError('');
    const response = await fetch('/api/check-alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, url: checkedUrl, company, consent }),
    });
    const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    setBusy(false);
    if (!response.ok || !data.ok) {
      setError(data.error || 'Could not save the email. Try again later.');
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <p className="rounded-xl border border-line p-3 text-sm text-ink">
        Saved. We have your email and your consent for this endpoint.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-line p-4">
      <label className="block text-sm font-medium text-ink" htmlFor="check-alert-email">
        Alert me free if my 402 wallet or facilitator breaks (optional)
      </label>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
        <input
          id="check-alert-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          className="w-full min-w-0 rounded-xl border border-line bg-surface px-4 py-2 text-ink placeholder:text-faint"
        />
        <button
          type="submit"
          disabled={busy || !email.trim()}
          className="rounded-full border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-canvas disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
      <div className="hidden" aria-hidden="true">
        <label htmlFor="check-alert-company">Company</label>
        <input
          id="check-alert-company"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={company}
          onChange={(event) => setCompany(event.target.value)}
        />
      </div>
      <label className="flex items-start gap-2 text-xs text-muted">
        <input
          type="checkbox"
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          className="mt-0.5"
        />
        <span>
          {CHECK_ALERT_CONSENT_LABEL}{' '}
          <Link href="/privacy" className="text-warm hover:underline">
            Privacy Policy
          </Link>
          .
        </span>
      </label>
      {error ? (
        <p className="text-sm text-warn" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
