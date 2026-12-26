import type { ImportSource } from '@/lib/importers/types';

export type LicenceRecord = {
  id: 'open402' | 'allagents' | 'pay_skills' | 'awesome_x402';
  importSource: Extract<ImportSource, 'open402' | 'allagents' | 'pay_skills'> | null;
  name: string;
  licenceName: string;
  licenceUrl: string;
  sourceUrl: string;
  notice: string;
};

const MIT_LICENCE_URL = 'https://opensource.org/licenses/MIT';

export const THIRD_PARTY_LICENCES: LicenceRecord[] = [
  {
    id: 'open402',
    importSource: 'open402',
    name: 'Open 402 Directory',
    licenceName: 'MIT',
    licenceUrl: 'https://github.com/ArcedeDev/open-402/blob/main/LICENSE',
    sourceUrl: 'https://github.com/ArcedeDev/open-402',
    notice: `Copyright (c) 2026 Arcede. Licensed under the MIT License (${MIT_LICENCE_URL}). The copyright notice and the MIT permission notice apply to portions taken from this registry.`,
  },
  {
    id: 'allagents',
    importSource: 'allagents',
    name: 'ALLAGENTS export',
    licenceName: 'CC BY 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://allagents.app/export.jsonl.gz',
    notice: 'Source: ALLAGENTS, allagents.app',
  },
  {
    id: 'pay_skills',
    importSource: 'pay_skills',
    name: 'pay.sh provider catalog',
    licenceName: 'MIT',
    licenceUrl: 'https://github.com/solana-foundation/pay-skills/blob/main/LICENSE',
    sourceUrl: 'https://github.com/solana-foundation/pay-skills',
    notice: `Copyright (c) 2026 Solana Foundation and pay-skills contributors. Licensed under the MIT License (${MIT_LICENCE_URL}). The copyright notice and the MIT permission notice apply to portions taken from this catalog.`,
  },
  {
    id: 'awesome_x402',
    importSource: null,
    name: 'awesome-x402',
    licenceName: 'CC0 1.0',
    licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    sourceUrl: 'https://github.com/xpaysh/awesome-x402',
    notice: 'Dedicated to the public domain under CC0 1.0 Universal.',
  },
];

export function licencePlainLines(): string[] {
  return THIRD_PARTY_LICENCES.map(
    (licence) =>
      `- ${licence.name} (${licence.licenceName}) - ${licence.sourceUrl} - licence ${licence.licenceUrl} - ${licence.notice}`
  );
}
