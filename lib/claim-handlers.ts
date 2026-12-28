import { prisma as defaultPrisma } from '@/lib/db';
import {
  CLAIM_TOKEN_TTL_MS,
  claimMessage,
  verifyDnsClaim,
  verifySignatureClaim,
  verifyWellKnownClaim,
  type ClaimAction,
  type ResolveTxt,
} from '@/lib/claim';
import crypto from 'crypto';
import { endpointHost, isHostClaimMethod, sameEndpointHost } from '@/lib/host-claim';

type ListingRow = {
  id: string;
  endpointUrl: string;
  payTo: string | null;
  claimed?: boolean;
  claimMethod?: string | null;
  claimedAt?: Date | null;
};

type TokenRow = {
  id: string;
  listingId: string;
  token: string;
  expiresAt: Date;
};

export type ClaimDb = {
  listing: {
    findUnique: (args: { where: { endpointUrl?: string; id?: string } }) => Promise<ListingRow | null>;
    findMany?: (args: { where: Record<string, unknown>; take?: number }) => Promise<ListingRow[]>;
    update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<ListingRow>;
    delete: (args: { where: { id: string } }) => Promise<ListingRow>;
  };
  claimToken: {
    create: (args: { data: Record<string, unknown> }) => Promise<TokenRow>;
    findUnique: (args: { where: { token: string } }) => Promise<TokenRow | null>;
    deleteMany: (args: { where: { listingId: string } }) => Promise<{ count: number }>;
  };
  claimHistory: {
    create: (args: { data: Record<string, unknown> }) => Promise<unknown>;
  };
};

export type HandlerResult = { status: number; body: Record<string, unknown> };

function asObject(body: unknown): Record<string, unknown> | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  return body as Record<string, unknown>;
}

function readString(body: Record<string, unknown>, key: string): string | null {
  const value = body[key];
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function loadTokenContext(
  db: ClaimDb,
  endpointUrl: string,
  token: string
): Promise<{ ok: true; listing: ListingRow; token: TokenRow } | { ok: false; result: HandlerResult }> {
  const listing = await db.listing.findUnique({ where: { endpointUrl } });
  if (!listing) {
    return { ok: false, result: { status: 404, body: { error: 'Listing not found' } } };
  }
  const claimToken = await db.claimToken.findUnique({ where: { token } });
  if (!claimToken || claimToken.listingId !== listing.id) {
    if (listing.claimed) {
      return {
        ok: false,
        result: {
          status: 200,
          body: {
            claimed: true,
            alreadyClaimed: true,
            endpointUrl: listing.endpointUrl,
            message: 'Already claimed. The claim token was consumed on success.',
          },
        },
      };
    }
    return { ok: false, result: { status: 400, body: { error: 'Token does not match this endpoint' } } };
  }
  if (claimToken.expiresAt.getTime() <= Date.now()) {
    return { ok: false, result: { status: 400, body: { error: 'Token expired' } } };
  }
  return { ok: true, listing, token: claimToken };
}

async function markClaimed(
  db: ClaimDb,
  listing: ListingRow,
  method: 'well_known_file' | 'dns_txt' | 'eip191_signature',
  email: string | null
): Promise<{ host: string | null; claimedListings: number; propagatedListings: number }> {
  const host = endpointHost(listing.endpointUrl);
  let targets: ListingRow[] = [listing];
  if (isHostClaimMethod(method) && host && db.listing.findMany) {
    // Host proof covers the exact hostname only. The contains query is a
    // coarse prefilter; sameEndpointHost rejects subdomains, parent domains
    // and hosts that merely contain this hostname in a path or subdomain.
    const candidates = await db.listing.findMany({
      where: { endpointUrl: { contains: host, mode: 'insensitive' } },
      take: 5000,
    });
    const sameHost = candidates.filter((row) => sameEndpointHost(row.endpointUrl, listing.endpointUrl));
    if (!sameHost.some((row) => row.id === listing.id)) sameHost.push(listing);
    // Siblings first, the token listing last, so a mid-way failure leaves
    // the claim token valid for a retry that skips already claimed rows.
    targets = [
      ...sameHost.filter((row) => row.id !== listing.id),
      ...sameHost.filter((row) => row.id === listing.id),
    ];
  }

  const claimedAt = new Date();
  let propagatedListings = 0;
  for (const target of targets) {
    if (target.id !== listing.id && target.claimed) continue;
    // Claim fields only. Price, payTo and verification are never touched.
    await db.listing.update({
      where: { id: target.id },
      data: {
        claimed: true,
        claimedAt,
        claimMethod: method,
        claimProof: null,
      },
    });
    await db.claimHistory.create({
      data: {
        listingId: target.id,
        method,
        claimedBy: email,
      },
    });
    await db.claimToken.deleteMany({ where: { listingId: target.id } });
    if (target.id !== listing.id) propagatedListings += 1;
  }
  return { host, claimedListings: targets.length, propagatedListings };
}

async function markRemoved(db: ClaimDb, listing: ListingRow, method: string): Promise<void> {
  await db.claimHistory.create({
    data: {
      listingId: listing.id,
      method: `removal_${method}`,
      claimedBy: null,
    },
  });
  await db.claimToken.deleteMany({ where: { listingId: listing.id } });
  await db.listing.delete({ where: { id: listing.id } });
}

export async function createClaimToken(
  endpointUrl: string,
  db: ClaimDb = defaultPrisma as unknown as ClaimDb
): Promise<HandlerResult> {
  if (!endpointUrl) {
    return { status: 400, body: { error: 'endpointUrl is required' } };
  }
  let parsed: URL;
  try {
    parsed = new URL(endpointUrl);
  } catch {
    return { status: 400, body: { error: 'endpointUrl is invalid' } };
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { status: 400, body: { error: 'endpointUrl must be http or https' } };
  }

  const listing = await db.listing.findUnique({ where: { endpointUrl } });
  if (!listing) {
    return { status: 404, body: { error: 'Listing not found' } };
  }

  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + CLAIM_TOKEN_TTL_MS);
  await db.claimToken.create({
    data: {
      listingId: listing.id,
      token,
      method: 'pending',
      expiresAt,
    },
  });

  return {
    status: 200,
    body: {
      token,
      endpointUrl,
      expiresAt: expiresAt.toISOString(),
      claimMessage: claimMessage(endpointUrl, token, 'claim'),
      removalMessage: claimMessage(endpointUrl, token, 'removal'),
      instructions: {
        wellKnown: {
          path: '/.well-known/paidbybots-claim.txt',
          content: `paidbybots-claim: ${token}`,
        },
        dns: {
          name: `_paidbybots.${parsed.hostname}`,
          type: 'TXT',
          value: `paidbybots-claim=${token}`,
        },
        signature: {
          message: claimMessage(endpointUrl, token, 'claim'),
          signer: 'payTo',
        },
      },
    },
  };
}

async function finishOwnershipProof(
  db: ClaimDb,
  listing: ListingRow,
  method: 'well_known_file' | 'dns_txt' | 'eip191_signature',
  action: ClaimAction,
  email: string | null
): Promise<HandlerResult> {
  if (action === 'removal') {
    await markRemoved(db, listing, method);
    return {
      status: 200,
      body: {
        removed: true,
        endpointUrl: listing.endpointUrl,
        method,
      },
    };
  }
  const result = await markClaimed(db, listing, method, email);
  return {
    status: 200,
    body: {
      claimed: true,
      endpointUrl: listing.endpointUrl,
      method,
      host: result.host,
      claimedListings: result.claimedListings,
      propagatedListings: result.propagatedListings,
    },
  };
}

export async function performWellKnownClaim(
  raw: unknown,
  action: ClaimAction,
  deps: { prisma?: ClaimDb; fetchImpl?: typeof fetch } = {}
): Promise<HandlerResult> {
  const db = deps.prisma ?? (defaultPrisma as unknown as ClaimDb);
  const body = asObject(raw);
  if (!body) return { status: 400, body: { error: 'JSON body required' } };
  const endpointUrl = readString(body, 'endpointUrl');
  const token = readString(body, 'token');
  const email = readString(body, 'email');
  if (!endpointUrl || !token) {
    return { status: 400, body: { error: 'endpointUrl and token are required' } };
  }
  const loaded = await loadTokenContext(db, endpointUrl, token);
  if (!loaded.ok) return loaded.result;
  const proof = await verifyWellKnownClaim(endpointUrl, token, deps.fetchImpl);
  if (!proof.ok) return { status: 403, body: { error: proof.message } };
  return finishOwnershipProof(db, loaded.listing, 'well_known_file', action, email);
}

export async function performDnsClaim(
  raw: unknown,
  action: ClaimAction,
  deps: { prisma?: ClaimDb; resolveTxt?: ResolveTxt } = {}
): Promise<HandlerResult> {
  const db = deps.prisma ?? (defaultPrisma as unknown as ClaimDb);
  const body = asObject(raw);
  if (!body) return { status: 400, body: { error: 'JSON body required' } };
  const endpointUrl = readString(body, 'endpointUrl');
  const token = readString(body, 'token');
  const email = readString(body, 'email');
  if (!endpointUrl || !token) {
    return { status: 400, body: { error: 'endpointUrl and token are required' } };
  }
  const loaded = await loadTokenContext(db, endpointUrl, token);
  if (!loaded.ok) return loaded.result;
  const proof = await verifyDnsClaim(endpointUrl, token, deps.resolveTxt);
  if (!proof.ok) return { status: 403, body: { error: proof.message } };
  return finishOwnershipProof(db, loaded.listing, 'dns_txt', action, email);
}

export async function performSignatureClaim(
  raw: unknown,
  action: ClaimAction,
  deps: { prisma?: ClaimDb } = {}
): Promise<HandlerResult> {
  const db = deps.prisma ?? (defaultPrisma as unknown as ClaimDb);
  const body = asObject(raw);
  if (!body) return { status: 400, body: { error: 'JSON body required' } };
  const endpointUrl = readString(body, 'endpointUrl');
  const token = readString(body, 'token');
  const signature = readString(body, 'signature');
  const email = readString(body, 'email');
  if (!endpointUrl || !token || !signature) {
    return { status: 400, body: { error: 'endpointUrl, token, and signature are required' } };
  }
  const loaded = await loadTokenContext(db, endpointUrl, token);
  if (!loaded.ok) return loaded.result;
  const proof = await verifySignatureClaim(endpointUrl, token, signature, loaded.listing.payTo, action);
  if (!proof.ok) return { status: 403, body: { error: proof.message } };
  return finishOwnershipProof(db, loaded.listing, 'eip191_signature', action, email);
}
