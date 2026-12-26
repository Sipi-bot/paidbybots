import axios from 'axios';
import type { CheckDiscovery } from '@/lib/check-report';
import { isPrivateOrLocalUrl } from '@/lib/ssrf';

async function discoveryExists(url: string): Promise<boolean> {
  if (isPrivateOrLocalUrl(url)) return false;
  try {
    const response = await axios.get(url, {
      timeout: 4000,
      maxRedirects: 2,
      validateStatus: () => true,
      maxContentLength: 1024 * 1024,
      headers: {
        'User-Agent': 'PaidByBotsProbe/1.0 (+https://paidbybots.com/contact)',
        Accept: 'application/json, */*',
      },
    });
    return response.status >= 200 && response.status < 300;
  } catch {
    return false;
  }
}

export async function originDiscovery(origin: string): Promise<CheckDiscovery> {
  const [wellKnownX402, openapi, apiCatalog] = await Promise.all([
    discoveryExists(new URL('/.well-known/x402', origin).toString()),
    discoveryExists(new URL('/openapi.json', origin).toString()),
    discoveryExists(new URL('/.well-known/api-catalog', origin).toString()),
  ]);
  return { wellKnownX402, openapi, apiCatalog };
}
