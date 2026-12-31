'use client';

import { useState } from 'react';
import { BOOST_LEAD_CONSENT_LABEL } from '@/lib/boost-lead';
import { captureUtmFromLocation } from '@/lib/utm';

export function BoostLeadForm() {
  const [email, setEmail] = useState('');
  const [domain, setDomain] = useState('');
  const [company, setCompany] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const utm = captureUtmFromLocation();
    const response = await fetch('/api/boost-lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        domain,
        company,
        consent,
        utmSource: utm.utmSource,
        utmMedium: utm.utmMedium,
        utmCampaign: utm.utmCampaign,
        utmContent: utm.utmContent,
        utmTerm: utm.utmTerm,
      }),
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
    return <p className="mt-4 text-sm text-ink">Saved. We have your email.</p>;
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3">
      <div>
        <label className="block text-sm font-medium text-ink" htmlFor="boost-email">
          Email
        </label>
        <input
          id="boost-email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="mt-1 w-full rounded-xl border border-line bg-surface px-4 py-3 text-ink"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-ink" htmlFor="boost-domain">
          Listing domain (optional)
        </label>
        <input
          id="boost-domain"
          type="text"
          value={domain}
          onChange={(event) => setDomain(event.target.value)}
          placeholder="api.example.com"
          className="mt-1 w-full rounded-xl border border-line bg-surface px-4 py-3 text-ink placeholder:text-faint"
        />
      </div>
      <div className="hidden" aria-hidden="true">
        <label htmlFor="boost-company">Company</label>
        <input
          id="boost-company"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={company}
          onChange={(event) => setCompany(event.target.value)}
        />
      </div>
      <label className="flex items-start gap-2 text-sm text-muted">
        <input
          type="checkbox"
          required
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          className="mt-1"
        />
        <span>{BOOST_LEAD_CONSENT_LABEL}</span>
      </label>
      <button
        type="submit"
        disabled={busy}
        className="rounded-full border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-canvas disabled:opacity-50"
      >
        {busy ? 'Saving…' : 'Save my email'}
      </button>
      {error ? <p className="text-sm text-warn">{error}</p> : null}
    </form>
  );
}
