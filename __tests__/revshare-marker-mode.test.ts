import { buildRevshareStatement } from '@/lib/revshare/statement';
import {
  buildMarkerMatchedStatement,
  parseIssuedMarker,
  parseSellerLogCsv,
} from '@/lib/revshare/marker-match';
import {
  NEW_PARTNER_DEFAULT_ATTRIBUTION_MODE,
  NEW_PARTNER_DEFAULT_BILLABLE,
  partnerAttributionMode,
} from '@/lib/revshare/partners';

const PAY_TO = '0x1111111111111111111111111111111111111111';
const WRONG_PAY_TO = '0x9999999999999999999999999999999999999999';
const PAYER_A = '0x2222222222222222222222222222222222222222';
const PAYER_B = '0x3333333333333333333333333333333333333333';
const EXCLUDED_WALLET = '0x4444444444444444444444444444444444444444';

const PERIOD_START = new Date('2027-01-01T00:00:00.000Z');
const PERIOD_END = new Date('2027-01-31T23:59:59.999Z');
const START_DATE = new Date('2027-01-01T00:00:00.000Z');
const TEST_PASSED_AT = new Date('2027-01-02T12:00:00.000Z');
const ISSUED_AT = new Date('2027-01-02T12:05:00.000Z');
const TX_TIME = new Date('2027-01-05T10:00:00.000Z');

const VALID_MARKER = 'pbb_vextorium_referral_0123456789abcdef01234567';
const TEST_MARKER = 'pbb_vextorium_test_fedcba9876543210fedcba98';
const FOREIGN_MARKER = 'pbb_otherseller_referral_0123456789abcdef01234567';

describe('revshare marker_log_match mode vs legacy wallet_window', () => {
  it('defaults new partners to marker_log_match and billable=false while legacy partners stay wallet_window', () => {
    expect(NEW_PARTNER_DEFAULT_ATTRIBUTION_MODE).toBe('marker_log_match');
    expect(NEW_PARTNER_DEFAULT_BILLABLE).toBe(false);
    expect(partnerAttributionMode({})).toBe('wallet_window');
    expect(partnerAttributionMode({ attributionMode: 'wallet_window' })).toBe('wallet_window');
    expect(partnerAttributionMode({ attributionMode: 'marker_log_match' })).toBe('marker_log_match');
  });

  it('direct payment without marker from a previously referred wallet: 0 in marker_log_match, counted in wallet_window', () => {
    const transfers = [
      {
        txHash: '0xaaa111',
        logIndex: 1,
        blockNumber: 100,
        blockTime: TX_TIME,
        from: PAYER_A,
        to: PAY_TO,
        amountAtomic: BigInt(5000), // $0.005
      },
      {
        txHash: '0xbbb222',
        logIndex: 2,
        blockNumber: 101,
        blockTime: new Date('2027-01-06T10:00:00.000Z'),
        from: PAYER_A,
        to: PAY_TO,
        amountAtomic: BigInt(5000), // later direct call without marker
      },
    ];

    // Legacy wallet_window counts both transfers inside 30-day window
    const legacy = buildRevshareStatement({
      partnerSlug: 'legacy-seller',
      partnerName: 'Legacy Seller',
      payTo: PAY_TO,
      rate: '0.15',
      startDate: START_DATE,
      windowDays: 30,
      thresholdUsd: '10',
      periodStart: PERIOD_START,
      periodEnd: PERIOD_END,
      rolloverInUsd: '0',
      attributions: [
        { wallet: PAYER_A, firstReferralAt: ISSUED_AT, firstChannel: 'referral' },
      ],
      transfers,
      excludedWallets: new Set(),
    });
    expect(legacy.attributedCallCount).toBe(2);
    expect(legacy.grossUsd).toBe('0.01');

    // New marker_log_match counts ONLY the tx matched to an issued marker -> $0 for unmatched direct call
    const markerMode = buildMarkerMatchedStatement({
      partnerSlug: 'vextorium',
      partnerName: 'Vextorium',
      payTo: PAY_TO,
      rate: '0.15',
      startDate: START_DATE,
      testPassedAt: TEST_PASSED_AT,
      thresholdUsd: '10',
      periodStart: PERIOD_START,
      periodEnd: PERIOD_END,
      rolloverInUsd: '0',
      issuedMarkers: [{ marker: VALID_MARKER, isTest: false, issuedAt: ISSUED_AT }],
      sellerLogs: [],
      transfers,
      excludedWallets: new Set(),
    });
    expect(markerMode.attributedCallCount).toBe(0);
    expect(markerMode.grossUsd).toBe('0');
    expect(markerMode.shareUsd).toBe('0');
    expect(markerMode.candidateTransferCount).toBe(2);
  });

  it('counts valid marker + matching settled tx once and ignores duplicates of marker or tx', () => {
    const marker2 = 'pbb_vextorium_mcp_aaaa1111bbbb2222cccc3333';
    const transfers = [
      {
        txHash: '0xtx1',
        logIndex: 0,
        blockNumber: 200,
        blockTime: TX_TIME,
        from: PAYER_A,
        to: PAY_TO,
        amountAtomic: BigInt(10000), // $0.01
      },
      {
        txHash: '0xtx2',
        logIndex: 0,
        blockNumber: 201,
        blockTime: TX_TIME,
        from: PAYER_B,
        to: PAY_TO,
        amountAtomic: BigInt(5000), // $0.005
      },
    ];
    const res = buildMarkerMatchedStatement({
      partnerSlug: 'vextorium',
      partnerName: 'Vextorium',
      payTo: PAY_TO,
      rate: '0.15',
      startDate: START_DATE,
      testPassedAt: TEST_PASSED_AT,
      thresholdUsd: '10',
      periodStart: PERIOD_START,
      periodEnd: PERIOD_END,
      rolloverInUsd: '0',
      issuedMarkers: [
        { marker: VALID_MARKER, isTest: false, issuedAt: ISSUED_AT },
        { marker: marker2, isTest: false, issuedAt: ISSUED_AT },
      ],
      sellerLogs: [
        { marker: VALID_MARKER, txHash: '0xtx1' },
        { marker: VALID_MARKER, txHash: '0xtx1' }, // duplicate marker + tx
        { marker: marker2, txHash: '0xtx1' },      // duplicate tx
        { marker: marker2, txHash: '0xtx2' },      // valid second call
      ],
      transfers,
      excludedWallets: new Set(),
    });
    expect(res.attributedCallCount).toBe(2);
    expect(res.grossUsd).toBe('0.015');
    expect(res.skipped.duplicate_marker).toBe(1);
    expect(res.skipped.duplicate_tx).toBe(1);
  });

  it('rejects foreign, forged, test markers, marker without tx, tx without marker, wrong payTo, wrong amount, excluded wallet, before test, after end', () => {
    const transfers = [
      {
        txHash: '0xgood',
        logIndex: 0,
        blockNumber: 300,
        blockTime: TX_TIME,
        from: PAYER_A,
        to: PAY_TO,
        amountAtomic: BigInt(5000),
      },
      {
        txHash: '0xwrongpayto',
        logIndex: 0,
        blockNumber: 301,
        blockTime: TX_TIME,
        from: PAYER_A,
        to: WRONG_PAY_TO,
        amountAtomic: BigInt(5000),
      },
      {
        txHash: '0xexcluded',
        logIndex: 0,
        blockNumber: 302,
        blockTime: TX_TIME,
        from: EXCLUDED_WALLET,
        to: PAY_TO,
        amountAtomic: BigInt(5000),
      },
      {
        txHash: '0xbeforetest',
        logIndex: 0,
        blockNumber: 303,
        blockTime: new Date('2027-01-02T11:00:00.000Z'),
        from: PAYER_A,
        to: PAY_TO,
        amountAtomic: BigInt(5000),
      },
      {
        txHash: '0xafterend',
        logIndex: 0,
        blockNumber: 304,
        blockTime: new Date('2027-02-02T00:00:00.000Z'),
        from: PAYER_A,
        to: PAY_TO,
        amountAtomic: BigInt(5000),
      },
    ];
    const res = buildMarkerMatchedStatement({
      partnerSlug: 'vextorium',
      partnerName: 'Vextorium',
      payTo: PAY_TO,
      rate: '0.15',
      startDate: START_DATE,
      endDate: new Date('2027-02-01T00:00:00.000Z'),
      testPassedAt: TEST_PASSED_AT,
      thresholdUsd: '10',
      periodStart: PERIOD_START,
      periodEnd: PERIOD_END,
      rolloverInUsd: '0',
      issuedMarkers: [
        { marker: VALID_MARKER, isTest: false, issuedAt: ISSUED_AT },
        { marker: TEST_MARKER, isTest: true, issuedAt: ISSUED_AT },
        { marker: 'pbb_vextorium_mcp_111111111111111111111111', isTest: false, issuedAt: ISSUED_AT },
        { marker: 'pbb_vextorium_mcp_222222222222222222222222', isTest: false, issuedAt: ISSUED_AT },
        { marker: 'pbb_vextorium_mcp_333333333333333333333333', isTest: false, issuedAt: ISSUED_AT },
        { marker: 'pbb_vextorium_mcp_444444444444444444444444', isTest: false, issuedAt: ISSUED_AT },
        { marker: 'pbb_vextorium_mcp_555555555555555555555555', isTest: false, issuedAt: ISSUED_AT },
      ],
      sellerLogs: [
        { marker: FOREIGN_MARKER, txHash: '0xgood' },
        { marker: 'forged_marker', txHash: '0xgood' },
        { marker: TEST_MARKER, txHash: '0xgood' },
        { marker: VALID_MARKER, txHash: '' }, // marker without tx
        { marker: 'pbb_vextorium_mcp_111111111111111111111111', txHash: '0xwrongpayto' },
        { marker: 'pbb_vextorium_mcp_222222222222222222222222', txHash: '0xgood', amountAtomic: '9999' },
        { marker: 'pbb_vextorium_mcp_333333333333333333333333', txHash: '0xexcluded' },
        { marker: 'pbb_vextorium_mcp_444444444444444444444444', txHash: '0xbeforetest' },
        { marker: 'pbb_vextorium_mcp_555555555555555555555555', txHash: '0xafterend' },
      ],
      transfers,
      excludedWallets: new Set([EXCLUDED_WALLET]),
    });
    expect(res.attributedCallCount).toBe(0);
    expect(res.grossUsd).toBe('0');
    expect(res.skipped.unknown_or_foreign_marker).toBe(2); // foreign + forged
    expect(res.skipped.test_marker).toBe(1);
    expect(res.skipped.missing_marker_or_tx).toBe(1);
    expect(res.skipped.tx_not_settled_on_chain).toBe(1); // wrong payTo not in eligible map
    expect(res.skipped.wrong_amount).toBe(1);
    expect(res.skipped.excluded_wallet).toBe(1);
    expect(res.skipped.before_start_or_test).toBe(1);
    expect(res.skipped.outside_period + res.skipped.after_end).toBe(1);
  });

  it('parses seller CSV logs and marker syntax', () => {
    const parsed = parseIssuedMarker(TEST_MARKER);
    expect(parsed?.isTest).toBe(true);
    expect(parsed?.sellerSlug).toBe('vextorium');

    const rows = parseSellerLogCsv(
      'marker,tx_hash,time,route,amount\n' +
        `${VALID_MARKER},0xtx1,2027-01-05T10:00:00Z,/v1/broken-links,5000\n`
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].marker).toBe(VALID_MARKER);
    expect(rows[0].txHash).toBe('0xtx1');
    expect(rows[0].route).toBe('/v1/broken-links');
    expect(rows[0].amountAtomic).toBe('5000');
  });
});
