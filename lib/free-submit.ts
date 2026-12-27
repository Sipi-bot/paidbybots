import { isPublicListing } from '@/lib/listing-kind';
import { queueEstimateSentence, queueWait, type QueueWait } from '@/lib/probe-queue';

export type QueuedListing = {
  endpointUrl: string;
  name: string | null;
  description: string | null;
  category: string | null;
  priceUsd: null;
  priceAtomic: null;
  asset: null;
  network: null;
  payTo: null;
  sellerContact: string | null;
  sellerWebsite: string | null;
  source: 'seller_submission';
  sourceLicense: 'Public';
  operatorType: 'third_party';
  verified402: false;
  lastCheckedAt: null;
  checkStatus: 'not_probed';
  checkMessage: null;
  sponsored: boolean;
  featuredPaidTx: string | null;
};

export type FreeSubmitResult = {
  success: true;
  queued: true;
  listed: false;
  listing: { id: string; endpointUrl: string; verified402: false; sponsored: boolean };
  queue: QueueWait & { sentence: string };
};

type ExistingListing = {
  id: string;
  verified402: boolean;
  checkStatus: string | null;
  listingKind?: string | null;
};

export type RequeuedListing = {
  checkStatus: 'not_probed';
  verified402: false;
  lastCheckedAt: null;
  checkMessage: null;
  source: 'seller_submission';
  name?: string | null;
  description?: string | null;
  category?: string | null;
  sellerContact?: string | null;
  sellerWebsite?: string | null;
  sponsored?: boolean;
  featuredPaidTx?: string | null;
};

export type FreeSubmitDeps = {
  countAhead: () => Promise<number>;
  findListing: (endpointUrl: string) => Promise<ExistingListing | null>;
  createListing: (data: QueuedListing) => Promise<{ id: string; endpointUrl: string; verified402: boolean; sponsored: boolean }>;
  requeueListing: (
    id: string,
    data: RequeuedListing
  ) => Promise<{ id: string; endpointUrl: string; verified402: boolean; sponsored: boolean }>;
  batchSize: number;
  featuredEnabled: boolean;
  verifyFeatured?: (txHash: string) => Promise<{ valid: boolean; message: string; status: number }>;
};

function sanitize(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, max);
  return cleaned || null;
}

function isPublicHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function queuedListingData(input: {
  endpointUrl: string;
  name: string | null;
  description: string | null;
  category: string | null;
  sellerContact: string | null;
  sellerWebsite: string | null;
  sponsored: boolean;
  featuredPaidTx: string | null;
}): QueuedListing {
  return {
    endpointUrl: input.endpointUrl.trim(),
    name: input.name,
    description: input.description,
    category: input.category,
    priceUsd: null,
    priceAtomic: null,
    asset: null,
    network: null,
    payTo: null,
    sellerContact: input.sellerContact,
    sellerWebsite: input.sellerWebsite,
    source: 'seller_submission',
    sourceLicense: 'Public',
    operatorType: 'third_party',
    verified402: false,
    lastCheckedAt: null,
    checkStatus: 'not_probed',
    checkMessage: null,
    sponsored: input.sponsored,
    featuredPaidTx: input.featuredPaidTx,
  };
}

export function createFreeSubmitHandler(deps: FreeSubmitDeps) {
  return async function handleFreeSubmit(request: Request): Promise<Response> {
    let raw: unknown = {};
    try {
      raw = await request.json();
    } catch {
      raw = {};
    }
    const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const endpointUrl = typeof body.endpointUrl === 'string' ? body.endpointUrl.trim() : '';
    if (!endpointUrl || !isPublicHttpUrl(endpointUrl)) {
      return Response.json({ error: 'Invalid endpoint URL format' }, { status: 400 });
    }
    if (endpointUrl.length > 500) {
      return Response.json({ error: 'Endpoint URL too long (max 500 characters)' }, { status: 400 });
    }

    const existing = await deps.findListing(endpointUrl);
    if (existing && isPublicListing(existing)) {
      return Response.json({ error: 'This endpoint is already listed' }, { status: 400 });
    }
    if (existing?.checkStatus === 'not_probed') {
      return Response.json({ error: 'This endpoint is already in the probe queue' }, { status: 400 });
    }

    const featuredTxHash = typeof body.featuredTxHash === 'string' ? body.featuredTxHash.trim() : '';
    let sponsored = false;
    let featuredPaidTx: string | null = null;
    if (featuredTxHash) {
      if (!deps.featuredEnabled) {
        return Response.json({ error: 'Featured listings are disabled' }, { status: 403 });
      }
      if (!deps.verifyFeatured) {
        return Response.json({ error: 'Featured listings are not configured yet' }, { status: 500 });
      }
      const payment = await deps.verifyFeatured(featuredTxHash);
      if (!payment.valid) {
        return Response.json(
          { error: 'Featured payment verification failed', details: payment.message },
          { status: payment.status || 400 }
        );
      }
      sponsored = true;
      featuredPaidTx = featuredTxHash.toLowerCase();
    }

    const sellerWebsite = typeof body.sellerWebsite === 'string' ? body.sellerWebsite : '';
    const ahead = await deps.countAhead();
    const wait = queueWait(ahead, deps.batchSize);
    const data = queuedListingData({
      endpointUrl,
      name: sanitize(body.name, 200),
      description: sanitize(body.description, 1000),
      category: sanitize(body.category, 100),
      sellerContact: sanitize(body.sellerContact, 200),
      sellerWebsite: sellerWebsite && isPublicHttpUrl(sellerWebsite) ? sanitize(sellerWebsite, 500) : null,
      sponsored,
      featuredPaidTx,
    });
    const listing = existing
      ? await deps.requeueListing(existing.id, {
          checkStatus: 'not_probed',
          verified402: false,
          lastCheckedAt: null,
          checkMessage: null,
          source: 'seller_submission',
          ...(data.name ? { name: data.name } : {}),
          ...(data.description ? { description: data.description } : {}),
          ...(data.category ? { category: data.category } : {}),
          ...(data.sellerContact ? { sellerContact: data.sellerContact } : {}),
          ...(data.sellerWebsite ? { sellerWebsite: data.sellerWebsite } : {}),
          ...(sponsored ? { sponsored: true, featuredPaidTx } : {}),
        })
      : await deps.createListing(data);
    const result: FreeSubmitResult = {
      success: true,
      queued: true,
      listed: false,
      listing: {
        id: listing.id,
        endpointUrl: listing.endpointUrl,
        verified402: false,
        sponsored: listing.sponsored,
      },
      queue: { ...wait, sentence: queueEstimateSentence(wait) },
    };
    return Response.json(result);
  };
}
