import { recordAccess } from '@/lib/access-log';
import { dailySalt, hashClientIp, hashWithSalt, periodSalt } from '@/lib/ip-hash';
import { getPublicStats } from '@/lib/stats';

describe('IP hashing', () => {
  const previous = process.env.IP_HASH_PEPPER;

  beforeEach(() => {
    process.env.IP_HASH_PEPPER = 'test-pepper-at-least-16';
  });

  afterAll(() => {
    process.env.IP_HASH_PEPPER = previous;
  });

  it('uses a daily salt and a stable hash within that day', () => {
    const day = new Date('2026-12-10T12:00:00.000Z');
    const later = new Date('2026-12-10T23:00:00.000Z');
    const nextDay = new Date('2026-12-11T00:30:00.000Z');
    expect(dailySalt(day)).toBe(dailySalt(later));
    expect(dailySalt(day)).not.toBe(dailySalt(nextDay));
    const first = hashClientIp('203.0.113.8', day);
    const second = hashClientIp('203.0.113.8', later);
    const third = hashClientIp('203.0.113.8', nextDay);
    expect(first.hashedIp).toBe(second.hashedIp);
    expect(first.hashedIp).not.toBe(third.hashedIp);
    expect(first.hashedIp).toBe(hashWithSalt('203.0.113.8', dailySalt(day)));
    expect(first.hashedIp).not.toContain('203.0.113.8');
  });

  it('keeps the 30-day hash stable inside a period and changes after it', () => {
    const start = new Date('2026-06-01T00:00:00.000Z');
    const sameInstant = new Date(start.getTime() + 60 * 1000);
    expect(periodSalt(start)).toBe(periodSalt(sameInstant));
    const next = new Date(start.getTime());
    while (periodSalt(next) === periodSalt(start)) {
      next.setUTCDate(next.getUTCDate() + 1);
    }
    const elapsed = next.getTime() - start.getTime();
    expect(elapsed).toBeGreaterThanOrEqual(24 * 60 * 60 * 1000);
    expect(elapsed).toBeLessThanOrEqual(31 * 24 * 60 * 60 * 1000);
  });

  it('changes the hash when the pepper changes', () => {
    const day = new Date('2026-12-10T00:00:00.000Z');
    process.env.IP_HASH_PEPPER = 'pepper-one-16-chars';
    const first = hashClientIp('203.0.113.8', day).hashedIp;
    process.env.IP_HASH_PEPPER = 'pepper-two-16-chars';
    const second = hashClientIp('203.0.113.8', day).hashedIp;
    expect(first).not.toBe(second);
  });
});

describe('kill-rule metrics', () => {
  it('counts query IPs, claimed listings, check_before_pay users, and MCP tools', async () => {
    const now = new Date('2026-12-10T00:00:00.000Z');
    const logs = [
      { periodHash: 'a', channel: 'rest', mcpTool: null, timestamp: now },
      { periodHash: 'a', channel: 'mcp', mcpTool: 'search_services', timestamp: now },
      { periodHash: 'b', channel: 'mcp', mcpTool: 'check_before_pay', timestamp: now },
      { periodHash: 'b', channel: 'mcp', mcpTool: 'check_before_pay', timestamp: now },
      { periodHash: 'c', channel: 'meta', mcpTool: null, timestamp: now },
    ];
    const stats = await getPublicStats(
      {
        listing: {
          count: async (args) => {
            const where = args?.where ?? {};
            if (where.OR) return 2;
            if (where.claimed === true) return 4;
            if (where.operatorType === 'first_party') return 3;
            if (where.operatorType === 'third_party') return 7;
            if (where.verified402 === true) return 6;
            return 10;
          },
        },
        accessLog: {
          findMany: async ({ where, distinct }) => {
            const since = (where.timestamp as { gte: Date }).gte;
            return logs.filter((row) => {
              if (row.timestamp < since) return false;
              const channel = where.channel as { in?: string[] } | string | undefined;
              if (channel && typeof channel === 'object' && channel.in && !channel.in.includes(row.channel)) return false;
              if (typeof channel === 'string' && row.channel !== channel) return false;
              if (where.mcpTool && row.mcpTool !== where.mcpTool) return false;
              return true;
            }).filter((row, index, all) => {
              if (!distinct?.includes('periodHash')) return true;
              return all.findIndex((candidate) => candidate.periodHash === row.periodHash) === index;
            });
          },
        },
      },
      now
    );

    expect(stats.killRules.distinctQueryIps).toBe(2);
    expect(stats.killRules.claimedListings).toBe(4);
    expect(stats.killRules.checkBeforePayUsers).toBe(1);
    expect(stats.killRules.mcpToolCounts).toEqual({
      search_services: 1,
      check_before_pay: 2,
    });
    expect(stats.killRules.featuredAllowedByTraffic).toBe(false);
    expect(stats.listings.firstParty).toBe(3);
    expect(stats.listings.sipitenoVerifiedTools).toBe(2);
    expect(stats.listings.verified402).toBe(6);
    expect(stats.listings.publicListings).toBe(6);
    expect(JSON.stringify(stats)).not.toContain('203.0.113');
  });
});

describe('access log retention', () => {
  it('stores hashes and deletes rows older than 30 days', async () => {
    process.env.IP_HASH_PEPPER = 'test-pepper-at-least-16';
    const created: Record<string, unknown>[] = [];
    const purged: { cutoff: Date | null } = { cutoff: null };
    const now = new Date('2026-12-10T00:00:00.000Z');
    await recordAccess(
      {
        accessLog: {
          create: async ({ data }) => {
            created.push(data);
            return data;
          },
          deleteMany: async ({ where }) => {
            purged.cutoff = where.timestamp.lt;
            return { count: 0 };
          },
        },
      },
      { ip: '203.0.113.9', path: '/discovery/resources', channel: 'rest', now }
    );
    expect(created[0]?.hashedIp).toEqual(expect.any(String));
    expect(created[0]?.hashedIp).not.toContain('203.0.113.9');
    expect(created[0]?.periodHash).not.toBe(created[0]?.hashedIp);
    expect(purged.cutoff).toBeInstanceOf(Date);
    expect(now.getTime() - (purged.cutoff as Date).getTime()).toBe(30 * 24 * 60 * 60 * 1000);
  });
});
