import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import {
  bodyHasClaimToken,
  claimMessage,
  txtRecordsHaveToken,
  verifyDnsClaim,
  verifySignatureClaim,
  verifyWellKnownClaim,
} from '@/lib/claim';
import {
  createClaimToken,
  performDnsClaim,
  performSignatureClaim,
  performWellKnownClaim,
  type ClaimDb,
} from '@/lib/claim-handlers';

const ENDPOINT = 'https://seller.example/api/data';
const TOKEN = 'a'.repeat(64);

function memoryDb(payTo: string | null = '0x0000000000000000000000000000000000000001'): ClaimDb & {
  state: { claimed: boolean; deleted: boolean; history: string[] };
} {
  const listing = { id: 'listing-1', endpointUrl: ENDPOINT, payTo };
  const tokens: Array<{ id: string; listingId: string; token: string; expiresAt: Date }> = [];
  const state = { claimed: false, deleted: false, history: [] as string[] };
  const db: ClaimDb = {
    listing: {
      findUnique: async ({ where }) => {
        if (state.deleted) return null;
        if (where.endpointUrl === ENDPOINT || where.id === listing.id) return listing;
        return null;
      },
      update: async () => {
        state.claimed = true;
        return listing;
      },
      delete: async () => {
        state.deleted = true;
        return listing;
      },
    },
    claimToken: {
      create: async ({ data }) => {
        const row = {
          id: `tok-${tokens.length + 1}`,
          listingId: String(data.listingId),
          token: String(data.token),
          expiresAt: data.expiresAt as Date,
        };
        tokens.push(row);
        return row;
      },
      findUnique: async ({ where }) => tokens.find((row) => row.token === where.token) ?? null,
      deleteMany: async () => {
        const count = tokens.length;
        tokens.length = 0;
        return { count };
      },
    },
    claimHistory: {
      create: async ({ data }) => {
        state.history.push(String(data.method));
        return data;
      },
    },
  };
  return Object.assign(db, { state });
}

describe('claim file and DNS token matching', () => {
  it('accepts the three published token line formats', () => {
    expect(bodyHasClaimToken(`paidbybots-claim: ${TOKEN}\n`, TOKEN)).toBe(true);
    expect(bodyHasClaimToken(`paidbybots-claim=${TOKEN}`, TOKEN)).toBe(true);
    expect(bodyHasClaimToken(TOKEN, TOKEN)).toBe(true);
    expect(bodyHasClaimToken(`paidbybots-claim: ${TOKEN}extra`, TOKEN)).toBe(false);
    expect(txtRecordsHaveToken([[`paidbybots-claim=${TOKEN}`]], TOKEN)).toBe(true);
    expect(txtRecordsHaveToken([['paidbybots-claim=other']], TOKEN)).toBe(false);
  });
});

describe('well-known claim', () => {
  it('claims when the token file matches and rejects a mismatch', async () => {
    const db = memoryDb();
    const issued = await createClaimToken(ENDPOINT, db);
    const token = String(issued.body.token);

    const mismatch = await performWellKnownClaim(
      { endpointUrl: ENDPOINT, token },
      'claim',
      {
        prisma: db,
        fetchImpl: async () => new Response('paidbybots-claim: nope', { status: 200 }),
      }
    );
    expect(mismatch.status).toBe(403);
    expect(db.state.claimed).toBe(false);

    const ok = await performWellKnownClaim(
      { endpointUrl: ENDPOINT, token },
      'claim',
      {
        prisma: db,
        fetchImpl: async (url) => {
          expect(String(url)).toBe('https://seller.example/.well-known/paidbybots-claim.txt');
          return new Response(`paidbybots-claim: ${token}\n`, { status: 200 });
        },
      }
    );
    expect(ok.status).toBe(200);
    expect(ok.body.claimed).toBe(true);
    expect(ok.body.method).toBe('well_known_file');
    expect(db.state.claimed).toBe(true);
  });

  it('refuses a private endpoint and a redirect', async () => {
    const blocked = await verifyWellKnownClaim(
      'http://127.0.0.1/secret',
      TOKEN,
      async () => {
        throw new Error('fetch should not run');
      }
    );
    expect(blocked.ok).toBe(false);

    const redirected = await verifyWellKnownClaim(ENDPOINT, TOKEN, async () =>
      new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1/' } })
    );
    expect(redirected.ok).toBe(false);
    expect(redirected.message).toContain('redirect');
  });
});

describe('DNS TXT claim', () => {
  it('claims when the TXT record matches and rejects a missing record', async () => {
    const db = memoryDb();
    const issued = await createClaimToken(ENDPOINT, db);
    const token = String(issued.body.token);

    const missing = await performDnsClaim(
      { endpointUrl: ENDPOINT, token },
      'claim',
      {
        prisma: db,
        resolveTxt: async () => {
          throw new Error('ENOTFOUND');
        },
      }
    );
    expect(missing.status).toBe(403);

    const ok = await performDnsClaim(
      { endpointUrl: ENDPOINT, token },
      'claim',
      {
        prisma: db,
        resolveTxt: async (hostname) => {
          if (hostname === '_paidbybots.seller.example') {
            return [[`paidbybots-claim=${token}`]];
          }
          throw new Error('ENOTFOUND');
        },
      }
    );
    expect(ok.status).toBe(200);
    expect(ok.body.method).toBe('dns_txt');
    expect(db.state.history).toEqual(['dns_txt']);
  });

  it('does not treat a different token as a match', async () => {
    const result = await verifyDnsClaim(ENDPOINT, TOKEN, async () => [['paidbybots-claim=bbbb']]);
    expect(result.ok).toBe(false);
  });
});

describe('EIP-191 signature claim', () => {
  it('accepts a signature from payTo and rejects a different signer', async () => {
    const ownerKey = generatePrivateKey();
    const owner = privateKeyToAccount(ownerKey);
    const other = privateKeyToAccount(generatePrivateKey());
    const db = memoryDb(owner.address.toLowerCase());
    const issued = await createClaimToken(ENDPOINT, db);
    const token = String(issued.body.token);
    const message = claimMessage(ENDPOINT, token, 'claim');
    const signature = await owner.signMessage({ message });
    const wrongSignature = await other.signMessage({ message });

    const wrong = await performSignatureClaim(
      { endpointUrl: ENDPOINT, token, signature: wrongSignature },
      'claim',
      { prisma: db }
    );
    expect(wrong.status).toBe(403);
    expect(db.state.claimed).toBe(false);

    const ok = await performSignatureClaim(
      { endpointUrl: ENDPOINT, token, signature },
      'claim',
      { prisma: db }
    );
    expect(ok.status).toBe(200);
    expect(ok.body.method).toBe('eip191_signature');
    expect(db.state.claimed).toBe(true);
  });

  it('rejects a signature over the wrong message', async () => {
    const owner = privateKeyToAccount(generatePrivateKey());
    const signature = await owner.signMessage({ message: 'something else' });
    const result = await verifySignatureClaim(ENDPOINT, TOKEN, signature, owner.address, 'claim');
    expect(result.ok).toBe(false);
  });
});

describe('one-click removal', () => {
  it('deletes the listing after a valid well-known proof', async () => {
    const db = memoryDb();
    const issued = await createClaimToken(ENDPOINT, db);
    const token = String(issued.body.token);
    const result = await performWellKnownClaim(
      { endpointUrl: ENDPOINT, token, method: 'well_known' },
      'removal',
      {
        prisma: db,
        fetchImpl: async () => new Response(`paidbybots-claim: ${token}`, { status: 200 }),
      }
    );
    expect(result.status).toBe(200);
    expect(result.body.removed).toBe(true);
    expect(db.state.deleted).toBe(true);
    expect(db.state.history[0]).toBe('removal_well_known_file');
  });

  it('does not delete when DNS proof fails', async () => {
    const db = memoryDb();
    const issued = await createClaimToken(ENDPOINT, db);
    const token = String(issued.body.token);
    const result = await performDnsClaim(
      { endpointUrl: ENDPOINT, token },
      'removal',
      { prisma: db, resolveTxt: async () => [[]] }
    );
    expect(result.status).toBe(403);
    expect(db.state.deleted).toBe(false);
  });

  it('deletes after an EIP-191 removal signature from payTo', async () => {
    const owner = privateKeyToAccount(generatePrivateKey());
    const db = memoryDb(owner.address.toLowerCase());
    const issued = await createClaimToken(ENDPOINT, db);
    const token = String(issued.body.token);
    const signature = await owner.signMessage({
      message: claimMessage(ENDPOINT, token, 'removal'),
    });
    const result = await performSignatureClaim(
      { endpointUrl: ENDPOINT, token, signature },
      'removal',
      { prisma: db }
    );
    expect(result.status).toBe(200);
    expect(result.body.removed).toBe(true);
    expect(db.state.deleted).toBe(true);
  });
});

describe('claim token lifecycle', () => {
  it('rejects an expired token and an unknown endpoint', async () => {
    const missing = await createClaimToken('https://missing.example/x', memoryDb());
    expect(missing.status).toBe(404);

    const db = memoryDb();
    await db.claimToken.create({
      data: {
        listingId: 'listing-1',
        token: TOKEN,
        method: 'pending',
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    const expired = await performDnsClaim(
      { endpointUrl: ENDPOINT, token: TOKEN },
      'claim',
      { prisma: db, resolveTxt: async () => [[`paidbybots-claim=${TOKEN}`]] }
    );
    expect(expired.status).toBe(400);
    expect(expired.body.error).toBe('Token expired');
  });
});
