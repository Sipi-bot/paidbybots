import { prisma as defaultPrisma } from '@/lib/db';
import { hashClientIp } from '@/lib/ip-hash';

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
let lastPurgeAt = 0;

export type AccessDb = {
  accessLog: {
    create: (args: { data: Record<string, unknown> }) => Promise<unknown>;
    deleteMany: (args: { where: { timestamp: { lt: Date } } }) => Promise<unknown>;
  };
};

export function clientIpFromHeaders(headers: { get(name: string): string | null }): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return headers.get('x-real-ip')?.trim() || 'unknown';
}

export async function purgeOldAccessLogs(db: AccessDb, now = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - RETENTION_MS);
  await db.accessLog.deleteMany({ where: { timestamp: { lt: cutoff } } });
}

export async function recordAccess(
  db: AccessDb,
  input: {
    ip: string;
    path: string;
    channel: string;
    mcpTool?: string | null;
    userAgent?: string | null;
    now?: Date;
  }
): Promise<void> {
  const now = input.now ?? new Date();
  const hashed = hashClientIp(input.ip, now);
  await db.accessLog.create({
    data: {
      hashedIp: hashed.hashedIp,
      periodHash: hashed.periodHash,
      userAgent: input.userAgent?.slice(0, 300) ?? null,
      path: input.path.slice(0, 300),
      channel: input.channel,
      mcpTool: input.mcpTool ?? null,
      timestamp: now,
    },
  });
  if (now.getTime() - lastPurgeAt > 60 * 60 * 1000) {
    lastPurgeAt = now.getTime();
    await purgeOldAccessLogs(db, now);
  }
}

export async function logRequest(
  request: { headers: { get(name: string): string | null } },
  fields: { path: string; channel: string; mcpTool?: string | null },
  db: AccessDb = defaultPrisma as unknown as AccessDb
): Promise<void> {
  try {
    await recordAccess(db, {
      ip: clientIpFromHeaders(request.headers),
      userAgent: request.headers.get('user-agent'),
      ...fields,
    });
  } catch (error) {
    console.error('Access log failed:', error instanceof Error ? error.message : error);
  }
}
