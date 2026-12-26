import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import { generatePartnerStatement } from '../lib/revshare/generate';
import { statementToCsv } from '../lib/revshare/statement';
import { previousCalendarMonth } from '../lib/revshare/window';

function arg(name: string): string | null {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function main() {
  const partnerSlug = arg('partner') || 'nexus';
  const defaults = previousCalendarMonth(new Date());
  const fromDay = arg('from') || defaults.from;
  const toDay = arg('to') || defaults.to;
  const format = arg('format') || 'json';
  const out = arg('out');
  const persist = flag('persist');

  const prisma = new PrismaClient();
  try {
    const partner = await prisma.revsharePartner.findFirst({
      where: { slug: partnerSlug, enabled: true },
    });
    if (!partner) {
      throw new Error(`Unknown partner ${partnerSlug}. Run npm run db:seed-revshare first.`);
    }
    const statement = await generatePartnerStatement({
      partner,
      fromDay,
      toDay,
      persist,
    });
    const body = format === 'csv' ? statementToCsv(statement) : JSON.stringify(statement, null, 2);
    if (out) fs.writeFileSync(out, body);
    else process.stdout.write(body.endsWith('\n') ? body : `${body}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
