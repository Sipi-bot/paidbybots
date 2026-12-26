'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export function SubmissionForm({
  initialEndpoint = '',
  queueSentence = '',
}: {
  initialEndpoint?: string;
  queueSentence?: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [listingId, setListingId] = useState('');
  const [queuedSentence, setQueuedSentence] = useState('');
  const [track, setTrack] = useState<'free' | 'fast'>('free');
  const [challenge, setChallenge] = useState<{
    accepts?: Array<{ amount?: string; asset?: string; network?: string; payTo?: string }>;
    resource?: { description?: string; url?: string };
  } | null>(null);

  const [formData, setFormData] = useState({
    endpointUrl: initialEndpoint,
    name: '',
    description: '',
    category: '',
    sellerName: '',
    sellerContact: '',
    sellerWebsite: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess(false);

    try {
      if (track === 'fast') {
        const response = await fetch('/api/submit/fast-track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpointUrl: formData.endpointUrl,
            name: formData.name,
            description: formData.description,
            category: formData.category,
          }),
        });
        const data = await response.json();
        if (response.status === 402) {
          setChallenge(data);
          return;
        }
        if (!response.ok || data.listed === false) {
          throw new Error(data.diagnosis || data.error || data.details || 'Fast-track did not list this endpoint');
        }
        setQueuedSentence('');
        setSuccess(true);
        setListingId(data.listing.id);
        return;
      }

      const response = await fetch('/api/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || data.details || 'Submission failed');
      }

      setQueuedSentence(typeof data.queue?.sentence === 'string' ? data.queue.sentence : queueSentence);
      setSuccess(true);
      setListingId(data.listing.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="text-center py-8">
        <div className="mb-4">
          <svg
            className="mx-auto h-16 w-16 text-accent"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </div>
        <h3 className="mb-2 text-xl font-semibold text-ink">
          {queuedSentence ? 'Joined the probe queue' : 'Listed'}
        </h3>
        <p className="mb-6 text-muted">
          {queuedSentence
            ? `Free submissions join the regular probe queue, which the cron handles. ${queuedSentence}`
            : 'Paid fast-track probed this endpoint and listed it. The full /check diagnosis report is saved on the listing.'}
        </p>
        <div className="flex gap-4 justify-center">
          <button
            onClick={() => router.push(`/listing/${listingId}`)}
            className="rounded-full bg-warm px-6 py-2 font-medium text-warm-ink"
          >
            View Listing
          </button>
          <button
            onClick={() => router.push('/')}
            className="rounded-full border border-line px-6 py-2 text-ink hover:bg-canvas"
          >
            Back to Directory
          </button>
        </div>
        <p className="mt-6 text-sm text-muted">
          <Link href="/health" className="text-warm hover:underline">
            Free: check why agents aren&apos;t paying you
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div className="rounded-xl border border-line bg-danger-soft p-4" role="alert">
          <p className="text-sm text-danger">{error}</p>
        </div>
      )}

      <div>
        <label htmlFor="endpointUrl" className="block text-sm font-medium text-ink mb-2">
          Endpoint URL *
        </label>
        <input
          type="url"
          id="endpointUrl"
          required
          value={formData.endpointUrl}
          onChange={(e) => setFormData({ ...formData, endpointUrl: e.target.value })}
          className="w-full rounded-xl border border-line bg-canvas px-4 py-2 text-ink"
          placeholder="https://api.example.com/v1/data"
        />
        <p className="mt-1 text-sm text-faint">
          The URL of your x402 endpoint that returns HTTP 402
        </p>
      </div>

      <div>
        <label htmlFor="name" className="block text-sm font-medium text-ink mb-2">
          Name
        </label>
        <input
          type="text"
          id="name"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          className="w-full rounded-xl border border-line bg-canvas px-4 py-2 text-ink"
          placeholder="My Data API"
        />
      </div>

      <div>
        <label htmlFor="description" className="block text-sm font-medium text-ink mb-2">
          Description
        </label>
        <textarea
          id="description"
          rows={3}
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          className="w-full rounded-xl border border-line bg-canvas px-4 py-2 text-ink"
          placeholder="Describe what your API provides..."
        />
      </div>

      <div>
        <label htmlFor="category" className="block text-sm font-medium text-ink mb-2">
          Category
        </label>
        <input
          type="text"
          id="category"
          value={formData.category}
          onChange={(e) => setFormData({ ...formData, category: e.target.value })}
          className="w-full rounded-xl border border-line bg-canvas px-4 py-2 text-ink"
          placeholder="e.g., Weather, Finance, AI"
        />
      </div>

      <fieldset className="border-t pt-6">
        <legend className="text-lg font-semibold mb-3">Review speed</legend>
        <label className="flex gap-3 items-start mb-3">
          <input
            type="radio"
            name="track"
            checked={track === 'free'}
            onChange={() => {
              setTrack('free');
              setChallenge(null);
            }}
          />
          <span>
            <span className="font-medium">Free listing</span>
            <span className="block text-sm text-muted">
              Free submissions join the regular probe queue, which the cron handles. {queueSentence}
            </span>
          </span>
        </label>
        <label className="flex gap-3 items-start">
          <input
            type="radio"
            name="track"
            checked={track === 'fast'}
            onChange={() => setTrack('fast')}
          />
          <span>
            <span className="font-medium">Fast-track: $0.25 USDC via x402</span>
            <span className="block text-sm text-muted">
              Paid fast-track gets an immediate probe, an immediate listing if it passes, and the full /check diagnosis report saved on the listing. A failing endpoint is not listed and the payment is not refunded.
            </span>
          </span>
        </label>
      </fieldset>

      {challenge && (
        <div className="rounded-xl border border-line bg-warn-soft p-4 text-sm">
          <p className="mb-2 font-medium text-warn">Payment required before the probe runs</p>
          <p className="mb-2 text-warn">{challenge.resource?.description}</p>
          <p className="break-all font-mono text-ink">
            {challenge.accepts?.[0]?.amount} atomic {challenge.accepts?.[0]?.asset} on {challenge.accepts?.[0]?.network} to {challenge.accepts?.[0]?.payTo}
          </p>
          <p className="mt-2 text-warn">
            Pay with an x402 client by retrying POST {challenge.resource?.url} with a PAYMENT-SIGNATURE header. This page does not transfer USDC.
          </p>
        </div>
      )}

      {track === 'free' && (
      <div className="border-t pt-6">
        <h3 className="text-lg font-semibold mb-4">Seller Information (Optional)</h3>
        
        <div className="space-y-4">
          <div>
            <label htmlFor="sellerName" className="block text-sm font-medium text-ink mb-2">
              Your Name / Organization
            </label>
            <input
              type="text"
              id="sellerName"
              value={formData.sellerName}
              onChange={(e) => setFormData({ ...formData, sellerName: e.target.value })}
              className="w-full rounded-xl border border-line bg-canvas px-4 py-2 text-ink"
            />
          </div>

          <div>
            <label htmlFor="sellerContact" className="block text-sm font-medium text-ink mb-2">
              Contact (Email or X handle)
            </label>
            <input
              type="text"
              id="sellerContact"
              value={formData.sellerContact}
              onChange={(e) => setFormData({ ...formData, sellerContact: e.target.value })}
              className="w-full rounded-xl border border-line bg-canvas px-4 py-2 text-ink"
            />
          </div>

          <div>
            <label htmlFor="sellerWebsite" className="block text-sm font-medium text-ink mb-2">
              Website
            </label>
            <input
              type="url"
              id="sellerWebsite"
              value={formData.sellerWebsite}
              onChange={(e) => setFormData({ ...formData, sellerWebsite: e.target.value })}
              className="w-full rounded-xl border border-line bg-canvas px-4 py-2 text-ink"
            />
          </div>
        </div>
      </div>
      )}

      <div className="flex gap-4">
        <button
          type="submit"
          disabled={loading}
          className="flex-1 rounded-full bg-warm px-6 py-3 font-medium text-warm-ink disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (track === 'fast' ? 'Requesting terms...' : 'Submitting...') : track === 'fast' ? 'Request fast-track terms' : 'Submit Endpoint'}
        </button>
        <button
          type="button"
          onClick={() => router.push('/')}
          className="rounded-full border border-line px-6 py-3 text-ink hover:bg-canvas"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
