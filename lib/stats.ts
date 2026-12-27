import { hashPepper } from '@/lib/ip-hash';

export const QUERY_CHANNELS = ['rest', 'mcp', 'openapi', 'sdk'] as const;
export const FEATURED_QUERY_IP_THRESHOLD = 200;
const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

type LogRow = { periodHash: string; mcpTool: string | null; channel?: string };

export type StatsDb = {
  listing: {
    count: (args?: { where?: Record<string, unknown> }) => Promise<number>;
  };
  accessLog: {
    findMany: (args: {
      where: Record<string, unknown>;
      distinct?: string[];
      select: Record<string, boolean>;
    }) => Promise<LogRow[]>;
  };
  fastTrackTally?: {
    findUnique: (args: { where: { id: string } }) => Promise<{ paid: number; listed: number; rejected: number } | null>;
  };
};

export async function getKillRuleMetrics(db: StatsDb, now = new Date()) {
  const since = new Date(now.getTime() - WINDOW_MS);
  const queryRows = await db.accessLog.findMany({
    where: { timestamp: { gte: since }, channel: { in: [...QUERY_CHANNELS] } },
    distinct: ['periodHash'],
    select: { periodHash: true },
  });
  const checkRows = await db.accessLog.findMany({
    where: { timestamp: { gte: since }, mcpTool: 'check_before_pay' },
    distinct: ['periodHash'],
    select: { periodHash: true },
  });
  const toolRows = await db.accessLog.findMany({
    where: { timestamp: { gte: since }, channel: 'mcp' },
    select: { mcpTool: true },
  });
  const mcpToolCounts: Record<string, number> = {};
  for (const row of toolRows) {
    if (!row.mcpTool) continue;
    mcpToolCounts[row.mcpTool] = (mcpToolCounts[row.mcpTool] ?? 0) + 1;
  }
  const claimedListings = await db.listing.count({ where: { claimed: true } });
  const distinctQueryIps = new Set(queryRows.map((row) => row.periodHash)).size;
  return {
    windowDays: 30,
    distinctQueryIps,
    claimedListings,
    checkBeforePayUsers: new Set(checkRows.map((row) => row.periodHash)).size,
    mcpToolCounts,
    featuredQueryIpThreshold: FEATURED_QUERY_IP_THRESHOLD,
    featuredAllowedByTraffic: distinctQueryIps >= FEATURED_QUERY_IP_THRESHOLD,
  };
}

export async function getPublicStats(db: StatsDb, now = new Date()) {
  const [total, firstParty, thirdParty, verified, liveFree, sipitenoVerifiedTools, killRules, tally] = await Promise.all([
    db.listing.count(),
    db.listing.count({ where: { operatorType: 'first_party' } }),
    db.listing.count({ where: { operatorType: 'third_party' } }),
    db.listing.count({ where: { verified402: true } }),
    db.listing.count({ where: { listingKind: { in: ['mcp_free', 'api_free'] }, checkStatus: 'live_free' } }),
    // Exactly the Sipiteno catalog tools: excludes the /api/x402 alias row,
    // the service root, and first-party rows on other hosts.
    db.listing.count({
      where: {
        operatorType: 'first_party',
        verified402: true,
        OR: [
          { endpointUrl: { startsWith: 'https://sipiteno.com/api/x402/' } },
          { endpointUrl: 'https://sipiteno.com/api/x402-store-check' },
        ],
      },
    }),
    getKillRuleMetrics(db, now),
    db.fastTrackTally ? db.fastTrackTally.findUnique({ where: { id: 'aggregate' } }) : Promise.resolve(null),
  ]);
  const hashing = hashPepper();
  return {
    generatedAt: now.toISOString(),
    listings: {
      total,
      verified402: verified,
      liveFree,
      // Strictly verified only: live free rows are tracked, never public.
      publicListings: verified,
      firstParty,
      sipitenoVerifiedTools,
      thirdParty,
      firstPartyShare: total === 0 ? 0 : Number(((firstParty / total) * 100).toFixed(1)),
    },
    fastTrack: {
      paid: tally?.paid ?? 0,
      listed: tally?.listed ?? 0,
      rejected: tally?.rejected ?? 0,
    },
    killRules,
    hashing: {
      dailySalt: true,
      periodSaltDays: 30,
      devFallback: hashing.devFallback,
    },
  };
}
