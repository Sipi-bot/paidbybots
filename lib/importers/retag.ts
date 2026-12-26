import { isTestnetNetwork } from '@/lib/x402-probe';

export function bareServiceUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.pathname === '/' || parsed.pathname === '';
  } catch {
    return false;
  }
}

type RetagDb = {
  listing: {
    findMany: (args: {
      where: { source: string; NOT: { checkStatus: string } };
      select: { id: true; endpointUrl: true };
    }) => Promise<Array<{ id: string; endpointUrl: string }>>;
    updateMany: (args: {
      where: { id: { in: string[] } };
      data: { verified402: boolean; checkStatus: string; checkMessage: string };
    }) => Promise<{ count: number }>;
  };
};

export async function retagX402ListServiceRoots(db: RetagDb): Promise<number> {
  const rows = await db.listing.findMany({
    where: { source: 'x402_list', NOT: { checkStatus: 'service_level' } },
    select: { id: true, endpointUrl: true },
  });
  const ids = rows.filter((row) => bareServiceUrl(row.endpointUrl)).map((row) => row.id);
  if (ids.length === 0) return 0;
  const result = await db.listing.updateMany({
    where: { id: { in: ids } },
    data: {
      verified402: false,
      checkStatus: 'service_level',
      checkMessage: 'x402 List service base URL. Excluded from the verified directory.',
    },
  });
  return result.count;
}

type TestnetDb = {
  listing: {
    findMany: (args: {
      where: { verified402: true };
      select: { id: true; network: true };
    }) => Promise<Array<{ id: string; network: string | null }>>;
    updateMany: (args: {
      where: { id: { in: string[] } };
      data: { verified402: boolean; checkStatus: string; checkMessage: string };
    }) => Promise<{ count: number }>;
  };
};

export async function unverifyTestnetListings(db: TestnetDb): Promise<number> {
  const rows = await db.listing.findMany({
    where: { verified402: true },
    select: { id: true, network: true },
  });
  const ids = rows.filter((row) => row.network && isTestnetNetwork(row.network)).map((row) => row.id);
  if (ids.length === 0) return 0;
  const result = await db.listing.updateMany({
    where: { id: { in: ids } },
    data: {
      verified402: false,
      checkStatus: 'testnet',
      checkMessage: 'Accepted network is a testnet. Excluded from the main directory.',
    },
  });
  return result.count;
}
