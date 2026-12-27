import { readFileSync } from 'fs';
import path from 'path';
import { createFreeSubmitHandler, queuedListingData } from '@/lib/free-submit';
import { newProbeQueueWhere, PROBE_CRON_INTERVAL_MINUTES, queueEstimateSentence, queueWait, sellerSubmissionProbeQueueWhere } from '@/lib/probe-queue';

describe('probe queue estimate', () => {
  it('uses the same 15 minute interval as the recheck cron', () => {
    const vercel = JSON.parse(readFileSync(path.join(__dirname, '../vercel.json'), 'utf8')) as {
      crons: Array<{ path: string; schedule: string }>;
    };
    const cron = vercel.crons.find((entry) => entry.path === '/api/recheck');
    expect(cron?.schedule).toBe('*/15 * * * *');
    expect(PROBE_CRON_INTERVAL_MINUTES).toBe(15);
  });

  it('reaches an empty queue on the next run and does not add delay', () => {
    const wait = queueWait(0, 25);
    expect(wait).toMatchObject({ ahead: 0, position: 1, runs: 1, withinMinutes: 15 });
    expect(queueEstimateSentence(wait)).toMatch(/Nothing is ahead/);
    expect(queueEstimateSentence(wait)).toMatch(/within 15 minutes/);
  });

  it('counts this submission after the rows already waiting', () => {
    const wait = queueWait(25, 25);
    expect(wait).toMatchObject({ ahead: 25, position: 26, runs: 2, withinMinutes: 30 });
    expect(queueEstimateSentence(wait)).toBe(
      '25 endpoints are ahead in the probe queue. The cron runs every 15 minutes and probes up to 25 new endpoints each run, so this submission is reached within 30 minutes.'
    );
  });
});

describe('new probe queue', () => {
  it('includes free MCP, free API, and x402 rows including MCP catalog urls', () => {
    expect(newProbeQueueWhere()).toMatchObject({
      checkStatus: 'not_probed',
    });
    expect(newProbeQueueWhere()).not.toHaveProperty('operatorType');
    expect(sellerSubmissionProbeQueueWhere()).toMatchObject({
      checkStatus: 'not_probed',
      AND: [
        {
          OR: [
            { listingKind: { in: ['mcp_free', 'api_free'] } },
            { listingKind: 'x402' },
          ],
        },
        {
          OR: [
            { operatorType: 'third_party', source: 'seller_submission' },
            { operatorType: 'first_party' },
          ],
        },
      ],
    });
    const where = newProbeQueueWhere() as { OR: Array<Record<string, unknown>> };
    expect(where.OR).toEqual(
      expect.arrayContaining([
        { listingKind: { in: ['mcp_free', 'api_free'] } },
        { listingKind: 'x402' },
      ])
    );
  });
});

describe('free submission', () => {
  it('stores an unprobed queue row and reports the wait counted before insert', async () => {
    const created: unknown[] = [];
    let counted = 0;
    const handler = createFreeSubmitHandler({
      countAhead: async () => {
        counted += 1;
        return 25;
      },
      findListing: async () => null,
      requeueListing: async () => {
        throw new Error('should not requeue a new URL');
      },
      createListing: async (data) => {
        created.push(data);
        expect(counted).toBe(1);
        return { id: 'q1', endpointUrl: data.endpointUrl, verified402: false, sponsored: data.sponsored };
      },
      batchSize: 25,
      featuredEnabled: false,
    });
    const response = await handler(
      new Request('https://paidbybots.com/api/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ endpointUrl: 'https://api.example.com/data', name: 'Weather' }),
      })
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      success: true,
      queued: true,
      listed: false,
      listing: { id: 'q1', verified402: false },
      queue: { ahead: 25, position: 26, withinMinutes: 30 },
    });
    expect(body.queue.sentence).toMatch(/within 30 minutes/);
    expect(created[0]).toMatchObject({
      checkStatus: 'not_probed',
      verified402: false,
      lastCheckedAt: null,
      checkMessage: null,
      operatorType: 'third_party',
      source: 'seller_submission',
    });
    expect(created[0]).not.toHaveProperty('observedAt');
  });

  it('does not enqueue a URL that is already listed or already waiting', async () => {
    const created: unknown[] = [];
    const listed = createFreeSubmitHandler({
      countAhead: async () => 0,
      findListing: async () => ({ id: 'live', verified402: true, checkStatus: 'valid' }),
      requeueListing: async () => {
        throw new Error('should not requeue a public listing');
      },
      createListing: async (data) => {
        created.push(data);
        return { id: 'x', endpointUrl: data.endpointUrl, verified402: false, sponsored: false };
      },
      batchSize: 25,
      featuredEnabled: false,
    });
    const listedResponse = await listed(
      new Request('https://paidbybots.com/api/submit', {
        method: 'POST',
        body: JSON.stringify({ endpointUrl: 'https://api.example.com/data' }),
      })
    );
    expect(listedResponse.status).toBe(400);
    expect(await listedResponse.json()).toMatchObject({ error: 'This endpoint is already listed' });

    const waiting = createFreeSubmitHandler({
      countAhead: async () => 0,
      findListing: async () => ({ id: 'wait', verified402: false, checkStatus: 'not_probed' }),
      requeueListing: async () => {
        throw new Error('should not requeue a row already waiting');
      },
      createListing: async (data) => {
        created.push(data);
        return { id: 'x', endpointUrl: data.endpointUrl, verified402: false, sponsored: false };
      },
      batchSize: 25,
      featuredEnabled: false,
    });
    const waitingResponse = await waiting(
      new Request('https://paidbybots.com/api/submit', {
        method: 'POST',
        body: JSON.stringify({ endpointUrl: 'https://api.example.com/data' }),
      })
    );
    expect(waitingResponse.status).toBe(400);
    expect(await waitingResponse.json()).toMatchObject({ error: 'This endpoint is already in the probe queue' });
    expect(created).toEqual([]);
  });

  it('requeues a hidden unverified row instead of rejecting it as already submitted', async () => {
    const requeued: Array<{ id: string; data: Record<string, unknown> }> = [];
    const handler = createFreeSubmitHandler({
      countAhead: async () => 4,
      findListing: async () => ({ id: 'hidden', verified402: false, checkStatus: 'valid', listingKind: 'x402' }),
      createListing: async () => {
        throw new Error('should not create a second row for an existing URL');
      },
      requeueListing: async (id, data) => {
        requeued.push({ id, data });
        return { id, endpointUrl: 'https://api.example.com/hidden', verified402: false, sponsored: false };
      },
      batchSize: 25,
      featuredEnabled: false,
    });
    const response = await handler(
      new Request('https://paidbybots.com/api/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          endpointUrl: 'https://api.example.com/hidden',
          name: 'defcron — hidden-check',
        }),
      })
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      success: true,
      queued: true,
      listed: false,
      listing: { id: 'hidden', verified402: false },
      queue: { ahead: 4, position: 5 },
    });
    expect(requeued).toEqual([
      {
        id: 'hidden',
        data: {
          checkStatus: 'not_probed',
          verified402: false,
          lastCheckedAt: null,
          checkMessage: null,
          source: 'seller_submission',
          name: 'defcron — hidden-check',
        },
      },
    ]);
  });

  it('requeues an invalid hidden row so the probe cron can publish it after a successful check', async () => {
    const handler = createFreeSubmitHandler({
      countAhead: async () => 0,
      findListing: async () => ({ id: 'stale', verified402: false, checkStatus: 'invalid', listingKind: 'x402' }),
      createListing: async () => {
        throw new Error('should not create a second row');
      },
      requeueListing: async (id) => ({
        id,
        endpointUrl: 'https://api.example.com/stale',
        verified402: false,
        sponsored: false,
      }),
      batchSize: 25,
      featuredEnabled: false,
    });
    const response = await handler(
      new Request('https://paidbybots.com/api/submit', {
        method: 'POST',
        body: JSON.stringify({ endpointUrl: 'https://api.example.com/stale' }),
      })
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ queued: true, listing: { id: 'stale' } });
  });

  it('builds a row the new-probe cron will pick up', () => {
    const row = queuedListingData({
      endpointUrl: ' https://api.example.com/data ',
      name: 'Weather',
      description: null,
      category: null,
      sellerContact: null,
      sellerWebsite: null,
      sponsored: false,
      featuredPaidTx: null,
    });
    expect(row.endpointUrl).toBe('https://api.example.com/data');
    expect(row.operatorType).toBe('third_party');
    expect(row.checkStatus).toBe('not_probed');
    expect(row.category).toBeNull();
  });
});
