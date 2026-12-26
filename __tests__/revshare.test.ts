import { applyPayoutThreshold } from '@/lib/revshare/payout';
import { buildRevshareStatement, statementToCsv, type ChainTransfer } from '@/lib/revshare/statement';
import { payerFromPaymentHeader, shareAtomic, usdToAtomic } from '@/lib/revshare/wallets';
import {
  clipPeriodToStart,
  inAttributionWindow,
  previousCalendarMonth,
} from '@/lib/revshare/window';
import { adminAuthorized } from '@/lib/revshare/admin-auth';
import { KRISTO_PARTNER, NEXUS_PARTNER, REVSHARE_PARTNERS, SOORA_PARTNER } from '@/lib/revshare/constants';
import { listingMatchesPartner } from '@/lib/revshare/partners';

const PAY_TO = NEXUS_PARTNER.payTo;
const BUYER = '0x1111111111111111111111111111111111111111';
const OTHER = '0x2222222222222222222222222222222222222222';
const SELLER = PAY_TO;
const OPERATOR = '0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85';

function paymentHeader(from: string): string {
  return Buffer.from(
    JSON.stringify({
      x402Version: 2,
      payload: {
        signature: '0xabc',
        authorization: {
          from,
          to: PAY_TO,
          value: '10000',
        },
      },
    }),
    'utf8'
  ).toString('base64');
}

function transfer(partial: Partial<ChainTransfer> & Pick<ChainTransfer, 'from' | 'blockTime' | 'txHash'>): ChainTransfer {
  return {
    logIndex: 0,
    blockNumber: 1,
    to: PAY_TO,
    amountAtomic: BigInt(10_000),
    ...partial,
  };
}

function statement(overrides: Partial<Parameters<typeof buildRevshareStatement>[0]> = {}) {
  return buildRevshareStatement({
    partnerSlug: 'nexus',
    partnerName: 'NEXUS Conductor',
    payTo: PAY_TO,
    rate: '0.15',
    startDate: new Date('2026-12-26T00:00:00.000Z'),
    windowDays: 30,
    thresholdUsd: '10',
    periodStart: new Date('2026-12-26T00:00:00.000Z'),
    periodEnd: new Date('2026-12-31T23:59:59.999Z'),
    rolloverInUsd: '0',
    attributions: [
      {
        wallet: BUYER,
        firstReferralAt: new Date('2026-12-26T12:00:00.000Z'),
        firstChannel: 'mcp',
      },
    ],
    transfers: [],
    excludedWallets: new Set([SELLER, OPERATOR]),
    ...overrides,
  });
}

describe('revshare payment header', () => {
  it('reads the EIP-3009 from address and ignores a missing header', () => {
    expect(payerFromPaymentHeader(paymentHeader(BUYER))).toBe(BUYER);
    expect(payerFromPaymentHeader(null)).toBeNull();
    expect(payerFromPaymentHeader('not-a-payment')).toBeNull();
  });
});

describe('attribution window', () => {
  const first = new Date('2026-12-26T12:00:00.000Z');

  it('includes the first referred paid call and the instant 30 days later', () => {
    expect(inAttributionWindow(first, first, 30)).toBe(true);
    expect(inAttributionWindow(new Date('2027-01-25T12:00:00.000Z'), first, 30)).toBe(true);
  });

  it('excludes a transfer before first referral and after the 30-day window', () => {
    expect(inAttributionWindow(new Date('2026-12-26T11:59:59.999Z'), first, 30)).toBe(false);
    expect(inAttributionWindow(new Date('2027-01-25T12:00:00.001Z'), first, 30)).toBe(false);
  });

  it('clips the first NEXUS statement to the 26 Dec start date', () => {
    expect(clipPeriodToStart('2026-12-01', new Date('2026-12-26T00:00:00.000Z'))).toBe('2026-12-26');
    expect(previousCalendarMonth(new Date('2027-01-05T00:00:00.000Z'))).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });
});

describe('statement matching and exclusions', () => {
  it('counts an attributed in-window transfer and drops unmatched, early, late, and excluded wallets', () => {
    const result = statement({
      transfers: [
        transfer({
          txHash: '0xaaa',
          from: BUYER,
          blockTime: new Date('2026-12-27T00:00:00.000Z'),
        }),
        transfer({
          txHash: '0xbbb',
          from: OTHER,
          blockTime: new Date('2026-12-27T00:00:00.000Z'),
        }),
        transfer({
          txHash: '0xccc',
          from: BUYER,
          blockTime: new Date('2026-12-26T11:00:00.000Z'),
        }),
        transfer({
          txHash: '0xddd',
          from: SELLER,
          blockTime: new Date('2026-12-28T00:00:00.000Z'),
        }),
        transfer({
          txHash: '0xeee',
          from: OPERATOR,
          blockTime: new Date('2026-12-28T00:00:00.000Z'),
        }),
        transfer({
          txHash: '0xfff',
          from: BUYER,
          blockTime: new Date('2027-01-26T12:00:00.001Z'),
        }),
      ],
    });

    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatchObject({
      txHash: '0xaaa',
      payer: BUYER,
      amountUsd: '0.01',
      firstReferralDate: '2026-12-26T12:00:00.000Z',
    });
    expect(result.grossUsd).toBe('0.01');
    expect(result.shareUsd).toBe('0.0015');
    expect(result.excludedTransferCount).toBe(2);
    expect(result.unmatchedTransferCount).toBe(2);
  });

  it('drops a wallet the seller disputed', () => {
    const result = statement({
      excludedWallets: new Set([SELLER, BUYER]),
      transfers: [
        transfer({
          txHash: '0xaaa',
          from: BUYER,
          blockTime: new Date('2026-12-27T00:00:00.000Z'),
        }),
      ],
    });
    expect(result.lines).toHaveLength(0);
    expect(result.excludedTransferCount).toBe(1);
  });
});

describe('payout threshold rollover', () => {
  it('rolls amounts under $10 into the next statement and pays once the total reaches $10', () => {
    expect(applyPayoutThreshold('9.99', '0', '10')).toEqual({
      totalUsd: '9.99',
      payoutUsd: '0',
      rolloverOutUsd: '9.99',
      meetsThreshold: false,
    });
    expect(applyPayoutThreshold('0.02', '9.99', '10')).toEqual({
      totalUsd: '10.01',
      payoutUsd: '10.01',
      rolloverOutUsd: '0',
      meetsThreshold: true,
    });
    expect(applyPayoutThreshold('10', '0', '10').payoutUsd).toBe('10');
  });

  it('uses rolled-in share when building the next statement', () => {
    const first = statement({
      transfers: Array.from({ length: 6666 }, (_, index) =>
        transfer({
          txHash: `0x${index.toString(16).padStart(64, '0')}`,
          from: BUYER,
          blockTime: new Date('2026-12-27T00:00:00.000Z'),
          amountAtomic: BigInt(10_000),
        })
      ),
    });
    // 6666 * 0.01 = 66.66 gross, 15% = 9.999, which rounds in atomic math to 9.999
    expect(usdToAtomic(first.shareUsd) < usdToAtomic('10')).toBe(true);
    expect(first.payoutUsd).toBe('0');
    expect(first.rolloverOutUsd).toBe(first.shareUsd);

    const second = statement({
      periodStart: new Date('2027-01-01T00:00:00.000Z'),
      periodEnd: new Date('2027-01-31T23:59:59.999Z'),
      rolloverInUsd: first.rolloverOutUsd,
      attributions: [
        {
          wallet: BUYER,
          firstReferralAt: new Date('2026-12-26T12:00:00.000Z'),
          firstChannel: 'mcp',
        },
      ],
      transfers: [
        transfer({
          txHash: '0xjan',
          from: BUYER,
          blockTime: new Date('2027-01-10T00:00:00.000Z'),
          amountAtomic: BigInt(10_000),
        }),
      ],
    });
    expect(second.lines).toHaveLength(1);
    expect(usdToAtomic(second.shareUsd) + usdToAtomic(first.rolloverOutUsd) >= usdToAtomic('10')).toBe(true);
    expect(second.payoutUsd).not.toBe('0');
    expect(second.rolloverOutUsd).toBe('0');
  });
});

describe('csv and admin auth', () => {
  it('emits Basescan-ready hashes and totals', () => {
    const csv = statementToCsv(
      statement({
        transfers: [
          transfer({
            txHash: '0xabc',
            from: BUYER,
            blockTime: new Date('2026-12-27T00:00:00.000Z'),
          }),
        ],
      })
    );
    expect(csv).toContain('tx_hash,block_time,payer,amount_usdc,first_referral_date,first_channel');
    expect(csv).toContain('0xabc');
    expect(csv).toContain(BUYER);
    expect(csv).toContain('share_usdc,0.0015');
  });

  it('refuses admin access when no secret is configured', () => {
    const previousAdmin = process.env.ADMIN_SECRET;
    const previousCron = process.env.CRON_SECRET;
    delete process.env.ADMIN_SECRET;
    delete process.env.CRON_SECRET;
    expect(adminAuthorized({ get: () => 'Bearer anything' })).toBe(false);
    process.env.ADMIN_SECRET = 'test-admin-secret';
    expect(adminAuthorized({ get: () => 'Bearer test-admin-secret' })).toBe(true);
    expect(adminAuthorized({ get: () => 'Bearer wrong' })).toBe(false);
    process.env.ADMIN_SECRET = previousAdmin;
    process.env.CRON_SECRET = previousCron;
  });

  it('computes 15% in atomic USDC', () => {
    expect(shareAtomic(BigInt(10_000), '0.15')).toBe(BigInt(1_500));
  });
});

describe('partner seeds', () => {
  it('marks NEXUS and Kristo at 15% from 26 Dec 2026 with stored payTo wallets', () => {
    expect(REVSHARE_PARTNERS.map((partner) => partner.slug)).toEqual(['nexus', 'kristo', 'soora']);
    expect(NEXUS_PARTNER.payTo).toBe('0x0e7e764ed71f805160de471a3449cfab3c7923c8');
    expect(KRISTO_PARTNER.listingId).toBe('hv0e67a0a2bc8bb39f46927a3');
    expect(KRISTO_PARTNER.endpointUrl).toBe(
      'https://kristo-intelligence-api.onrender.com/api/v1/verify-seller'
    );
    expect(KRISTO_PARTNER.payTo).toBe('0xb4fcf8ef52b5dc275924aed2bae94fe6cb7fc844');
    expect(KRISTO_PARTNER.rate).toBe('0.15');
    expect(KRISTO_PARTNER.startDate).toBe('2026-12-26T00:00:00.000Z');
  });

  it('covers every Soora host listing, not only the hero bundle', () => {
    expect(SOORA_PARTNER.listingId).toBe('cmy42f6ao00391u3jo9q3fl4z');
    expect(SOORA_PARTNER.payTo).toBe('0xb3d682ca2c3e7b7e69a74071e00f680f7c3c4b1f');
    expect(SOORA_PARTNER.rate).toBe('0.15');
    expect(SOORA_PARTNER.startDate).toBe('2026-12-26T00:00:00.000Z');
    expect(SOORA_PARTNER.attributionScope).toBe('host');
    expect(
      listingMatchesPartner(
        {
          id: 'cmy42f6ao00391u3jo9q3fl4z',
          endpointUrl: SOORA_PARTNER.endpointUrl,
        },
        SOORA_PARTNER
      )
    ).toBe(true);
    expect(
      listingMatchesPartner(
        {
          id: 'cmy42i2iz003f1u3j0kalirx8',
          endpointUrl: 'https://fragrance.xn--soora-pta.com/api/v1/perfumes/dior-sauvage',
        },
        SOORA_PARTNER
      )
    ).toBe(true);
    expect(
      listingMatchesPartner(
        {
          id: NEXUS_PARTNER.listingId,
          endpointUrl: NEXUS_PARTNER.endpointUrl,
        },
        SOORA_PARTNER
      )
    ).toBe(false);
    expect(
      listingMatchesPartner(
        {
          id: 'other-nexus-host-listing',
          endpointUrl: 'https://gas-pulse.nexusconductor.com/v1/base/other',
        },
        NEXUS_PARTNER
      )
    ).toBe(false);
  });
});
