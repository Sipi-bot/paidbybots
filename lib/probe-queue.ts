/** Matches the production cron in vercel.json: path /api/recheck, schedule every 15 minutes. */
export const PROBE_CRON_INTERVAL_MINUTES = 15;

export type QueueWait = {
  ahead: number;
  position: number;
  batchSize: number;
  intervalMinutes: number;
  runs: number;
  withinMinutes: number;
};

/** Rows the recheck cron probes as new submissions, oldest observedAt first. */
export function newProbeQueueWhere(): Record<string, unknown> {
  return {
    // First-party manifest rows use the same unpaid probe gate as everyone else.
    // Excluding them here left new Sipiteno tools permanently not_probed.
    checkStatus: 'not_probed',
    OR: [
      { listingKind: { in: ['mcp_free', 'api_free'] } },
      { listingKind: 'x402' },
    ],
  };
}

/**
 * Seller submissions and first-party manifest rows jump ahead of imported
 * unprobed rows. A seller who just submitted or requeued after a fix, and a
 * newly synced Sipiteno tool, should not wait behind a bulk import. Both use
 * the same unpaid probe gate; priority only changes order, never the verdict.
 */
export function sellerSubmissionProbeQueueWhere(): Record<string, unknown> {
  return {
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
  };
}

/**
 * Wait for a submission that joins the end of the current queue.
 * `ahead` is the number of queue rows already waiting. The cron is not delayed.
 */
export function queueWait(ahead: number, batchSize: number, intervalMinutes = PROBE_CRON_INTERVAL_MINUTES): QueueWait {
  const safeAhead = Number.isFinite(ahead) && ahead > 0 ? Math.floor(ahead) : 0;
  const safeBatch = Number.isFinite(batchSize) && batchSize > 0 ? Math.floor(batchSize) : 1;
  const position = safeAhead + 1;
  const runs = Math.ceil(position / safeBatch);
  return {
    ahead: safeAhead,
    position,
    batchSize: safeBatch,
    intervalMinutes,
    runs,
    withinMinutes: runs * intervalMinutes,
  };
}

export function queueEstimateSentence(wait: QueueWait): string {
  const aheadText =
    wait.ahead === 0
      ? 'Nothing is ahead in the probe queue.'
      : wait.ahead === 1
        ? '1 endpoint is ahead in the probe queue.'
        : `${wait.ahead} endpoints are ahead in the probe queue.`;
  return `${aheadText} The cron runs every ${wait.intervalMinutes} minutes and probes up to ${wait.batchSize} new endpoints each run, so this submission is reached within ${wait.withinMinutes} minutes.`;
}
