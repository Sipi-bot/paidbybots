import MockAdapter from 'axios-mock-adapter';
import axios from 'axios';
import { findPublishedUnpaidProbe, probeX402Endpoint, verifyFeaturedPayment } from '../lib/x402-probe';

describe('x402 Probe', () => {
  let mock: MockAdapter;

  beforeEach(() => {
    mock = new MockAdapter(axios);
  });

  afterEach(() => {
    mock.restore();
  });

  describe('x402 v1 (JSON body)', () => {
    it('should successfully parse valid x402 v1 response', async () => {
      const mockResponse = {
        x402Version: '1.0',
        accepts: [
          {
            network: 'base',
            asset: 'USDC',
            maxAmountRequired: '1000',  // 0.001 USDC (6 decimals)
            payTo: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0',
            scheme: 'erc20',
          },
        ],
      };

      mock.onGet('https://test-endpoint.com/api').reply(402, mockResponse);

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(true);
      expect(result.status).toBe('valid');
      expect(result.x402Version).toBe('v1');
      expect(result.paymentRequirements).toEqual({
        price: '0.001',
        priceAtomic: '1000',
        asset: 'USDC',
        network: 'base',
        payTo: '0x742d35cc6634c0532925a3b844bc9e7595f0beb0',
      });
    });

    it('should handle amount field (not maxAmountRequired)', async () => {
      const mockResponse = {
        x402Version: '1.0',
        accepts: [
          {
            network: 'base',
            asset: 'USDC',
            amount: '5000000',  // 5 USDC
            payTo: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0',
          },
        ],
      };

      mock.onGet('https://test-endpoint.com/api').reply(402, mockResponse);

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(true);
      expect(result.paymentRequirements?.price).toBe('5');
    });

    it('should convert ETH amounts correctly (18 decimals)', async () => {
      const mockResponse = {
        x402Version: '1.0',
        accepts: [
          {
            network: 'base',
            asset: 'ETH',
            maxAmountRequired: '1000000000000000',  // 0.001 ETH
            payTo: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0',
          },
        ],
      };

      mock.onGet('https://test-endpoint.com/api').reply(402, mockResponse);

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(true);
      expect(result.paymentRequirements?.price).toBe('0.001');
      expect(result.paymentRequirements?.asset).toBe('ETH');
    });
  });

  describe('x402 v2 (PAYMENT-REQUIRED header)', () => {
    it('should successfully parse valid x402 v2 response', async () => {
      const paymentData = {
        x402Version: '2.0',
        accepts: [
          {
            network: 'base',
            asset: 'USDC',
            maxAmountRequired: '2500',
            payTo: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0',
          },
        ],
      };

      const base64Data = Buffer.from(JSON.stringify(paymentData)).toString('base64');

      mock.onGet('https://test-endpoint.com/api').reply(402, 'Payment Required', {
        'payment-required': base64Data,
      });

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(true);
      expect(result.status).toBe('valid');
      expect(result.x402Version).toBe('v2');
      expect(result.paymentRequirements?.price).toBe('0.0025');
    });
  });

  describe('GET and POST methods', () => {
    it('should try POST if GET fails', async () => {
      const mockResponse = {
        x402Version: '1.0',
        accepts: [
          {
            network: 'base',
            asset: 'USDC',
            maxAmountRequired: '1000',
            payTo: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0',
          },
        ],
      };

      mock.onGet('https://test-endpoint.com/api').reply(200, 'OK');
      mock.onPost('https://test-endpoint.com/api').reply(402, mockResponse);

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(true);
      expect(result.message).toContain('POST');
    });
  });

  describe('Published unpaid probe examples', () => {
    it('uses the exact seller-published body when an empty POST returns 400', async () => {
      const endpoint = 'https://agents.example.com/_api/x402/evidence-single';
      const body = {
        input: { claims: [{ claim: 'Synthetic claim' }] },
        buyer: { company: 'Example GmbH', country: 'DE' },
      };
      const paymentData = {
        x402Version: 2,
        accepts: [
          {
            network: 'eip155:8453',
            asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
            amount: '300000',
            payTo: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0',
          },
        ],
      };
      mock.onGet('https://agents.example.com/.well-known/x402.json').reply(200, {
        instructions:
          'For an unpaid synthetic availability check use https://agents.example.com/_api/v1/x402-input-contracts',
      });
      mock.onGet('https://agents.example.com/_api/v1/x402-input-contracts').reply(200, {
        services: [
          {
            path: '/_api/x402/evidence-single',
            unpaid_probe: {
              method: 'POST',
              url: endpoint,
              headers: {
                'Content-Type': 'application/json',
                'X-AUN-Test': '1',
                Authorization: 'Bearer must-not-send',
                'PAYMENT-SIGNATURE': 'must-not-send',
              },
              body,
              expected_status: 402,
              authorizes_payment: false,
              automatic_purchase: false,
            },
          },
        ],
      });
      mock.onGet(endpoint).reply(405, { error: 'POST only' });
      let postCount = 0;
      mock.onPost(endpoint).reply((config) => {
        postCount += 1;
        if (postCount === 1) return [400, { error: 'input and buyer required' }];
        expect(JSON.parse(config.data)).toEqual(body);
        expect(config.headers?.['x-aun-test']).toBe('1');
        expect(config.headers?.Authorization).toBeUndefined();
        expect(config.headers?.['PAYMENT-SIGNATURE']).toBeUndefined();
        return [
          402,
          paymentData,
          { 'payment-required': Buffer.from(JSON.stringify(paymentData)).toString('base64') },
        ];
      });

      const result = await probeX402Endpoint(endpoint);

      expect(result.success).toBe(true);
      expect(result.status).toBe('valid');
      expect(result.x402Version).toBe('v2');
      expect(result.paymentRequirements?.price).toBe('0.3');
      expect(postCount).toBe(2);
    });

    it('rejects cross-origin and payment-authorizing published probes', () => {
      const endpoint = 'https://agents.example.com/_api/x402/evidence-single';
      expect(
        findPublishedUnpaidProbe(
          {
            services: [
              {
                path: '/_api/x402/evidence-single',
                unpaid_probe: {
                  method: 'POST',
                  url: 'https://other.example.com/_api/x402/evidence-single',
                  body: { input: {} },
                  expected_status: 402,
                },
              },
            ],
          },
          endpoint
        )
      ).toBeNull();
      expect(
        findPublishedUnpaidProbe(
          {
            services: [
              {
                path: '/_api/x402/evidence-single',
                unpaid_probe: {
                  method: 'POST',
                  url: endpoint,
                  body: { input: {} },
                  expected_status: 402,
                  authorizes_payment: true,
                },
              },
            ],
          },
          endpoint
        )
      ).toBeNull();
    });
  });

  describe('Invalid responses', () => {
    it('should reject non-402 status', async () => {
      mock.onGet('https://test-endpoint.com/api').reply(200, { data: 'OK' });
      mock.onPost('https://test-endpoint.com/api').reply(200, { data: 'OK' });

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(false);
      expect(result.status).toBe('invalid');
      expect(result.message).toContain('Expected HTTP 402');
    });

    it('should reject 402 without valid x402 format', async () => {
      mock.onGet('https://test-endpoint.com/api').reply(402, { error: 'Payment required' });

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(false);
      expect(result.status).toBe('invalid');
      expect(result.message).toContain('no valid x402 v1/v2 payment requirements');
    });

    it('should use a later Base USDC accept when the first entry is not EVM', async () => {
      const payTo = '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0';
      mock.onGet('https://test-endpoint.com/api').reply(402, {
        x402Version: '1.0',
        accepts: [
          {
            network: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
            asset: 'USDC',
            maxAmountRequired: '1',
            payTo: 'So11111111111111111111111111111111111111112',
          },
          {
            network: 'eip155:84532',
            asset: 'USDC',
            maxAmountRequired: '1000',
            payTo,
          },
          {
            network: 'eip155:8453',
            asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
            amount: '2000',
            payTo,
          },
        ],
      });

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(true);
      expect(result.paymentRequirements).toMatchObject({
        price: '0.002',
        priceAtomic: '2000',
        asset: 'USDC',
        network: 'eip155:8453',
        payTo: payTo.toLowerCase(),
      });
    });

    it('should not verify a response whose only EVM terms are on a testnet', async () => {
      mock.onGet('https://test-endpoint.com/api').reply(402, {
        x402Version: '1.0',
        accepts: [
          {
            network: 'eip155:84532',
            asset: 'USDC',
            maxAmountRequired: '1000',
            payTo: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0',
          },
        ],
      });

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(false);
      expect(result.status).toBe('testnet');
      expect(result.paymentRequirements?.network).toBe('eip155:84532');
    });

    it('recognizes a Solana-only 402 without listing it as an EVM directory success', async () => {
      mock.onGet('https://test-endpoint.com/api').reply(402, {
        x402Version: 1,
        accepts: [
          {
            network: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
            asset: 'USDC',
            maxAmountRequired: '2000',
            payTo: 'So11111111111111111111111111111111111111112',
          },
        ],
      });

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(false);
      expect(result.status).toBe('solana');
      expect(result.failureClass).toBe('solana_only');
      expect(result.options?.[0]).toMatchObject({ family: 'solana', verifies: true, price: '0.002' });
    });

    it('does not treat a Vercel deployment-disabled 402 as x402', async () => {
      mock.onGet('https://test-endpoint.com/api').reply(402, { error: 'DEPLOYMENT_DISABLED' });

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(false);
      expect(result.failureClass).toBe('deployment_disabled');
    });

    it('accepts the KasGate x402 v2 Kaspa mainnet challenge', async () => {
      const payTo = 'kaspa:pzef8e0msgwqg9ez225j3mrk33zwvmqs2gndugwhqwmk9p465je8ggjzpj9u5';
      const paymentData = {
        x402Version: 2,
        accepts: [
          {
            scheme: 'exact',
            network: 'kaspa:mainnet',
            amount: '60000000',
            asset: 'KAS',
            payTo,
            maxTimeoutSeconds: 120,
          },
          {
            scheme: 'kaspa-exact-v1',
            network: 'kaspa:mainnet',
            amount: '60000000',
            asset: 'KAS',
            payTo,
          },
        ],
      };
      mock.onGet('https://gw.kasgate.app/p/kas-price').reply(402, { error: 'payment_required' }, {
        'payment-required': Buffer.from(JSON.stringify(paymentData)).toString('base64'),
      });

      const result = await probeX402Endpoint('https://gw.kasgate.app/p/kas-price');

      expect(result.success).toBe(true);
      expect(result.status).toBe('valid');
      expect(result.x402Version).toBe('v2');
      expect(result.paymentRequirements).toEqual({
        price: '0.6',
        priceAtomic: '60000000',
        asset: 'KAS',
        network: 'kaspa:mainnet',
        payTo,
      });
      expect(result.options?.[0]).toMatchObject({
        family: 'kaspa',
        price: '0.6',
        asset: 'KAS',
        network: 'kaspa:mainnet',
        verifies: true,
      });
    });

    it('rejects a Kaspa payTo advertised on a non-Kaspa network', async () => {
      mock.onGet('https://test-endpoint.com/api').reply(402, {
        x402Version: 2,
        accepts: [
          {
            network: 'eip155:8453',
            asset: 'KAS',
            amount: '60000000',
            payTo: 'kaspa:pzef8e0msgwqg9ez225j3mrk33zwvmqs2gndugwhqwmk9p465je8ggjzpj9u5',
          },
        ],
      });

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(false);
      expect(result.message).toContain('Invalid payTo address format');
    });

    it('rejects a Kaspa payTo whose checksum does not match', async () => {
      mock.onGet('https://test-endpoint.com/api').reply(402, {
        x402Version: 2,
        accepts: [
          {
            network: 'kaspa:mainnet',
            asset: 'KAS',
            amount: '60000000',
            payTo: 'kaspa:pzef8e0msgwqg9ez225j3mrk33zwvmqs2gndugwhqwmk9p465je8ggjzpj9u6',
          },
        ],
      });

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(false);
      expect(result.message).toContain('Invalid payTo address format');
    });

    it('treats kaspa:testnet-10 terms as testnet and keeps them out of the directory', async () => {
      mock.onGet('https://test-endpoint.com/api').reply(402, {
        x402Version: 2,
        accepts: [
          {
            network: 'kaspa:testnet-10',
            asset: 'KAS',
            amount: '25000000',
            payTo: 'kaspatest:qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqhqrxplya',
          },
        ],
      });

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(false);
      expect(result.status).toBe('testnet');
      expect(result.paymentRequirements).toMatchObject({
        price: '0.25',
        asset: 'KAS',
        network: 'kaspa:testnet-10',
      });
    });

    it('should reject invalid payTo address', async () => {
      const mockResponse = {
        x402Version: '1.0',
        accepts: [
          {
            network: 'base',
            asset: 'USDC',
            maxAmountRequired: '1000',
            payTo: 'invalid-address',
          },
        ],
      };

      mock.onGet('https://test-endpoint.com/api').reply(402, mockResponse);

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(false);
      expect(result.message).toContain('Invalid payTo address format');
    });

    it('should reject missing required fields', async () => {
      const mockResponse = {
        x402Version: '1.0',
        accepts: [
          {
            network: 'base',
            // missing asset, maxAmountRequired, payTo
          },
        ],
      };

      mock.onGet('https://test-endpoint.com/api').reply(402, mockResponse);

      const result = await probeX402Endpoint('https://test-endpoint.com/api');

      expect(result.success).toBe(false);
      expect(result.status).toBe('invalid');
    });
  });

  describe('SSRF Protection', () => {
    it('should block localhost', async () => {
      const result = await probeX402Endpoint('http://localhost:3000/api');
      expect(result.success).toBe(false);
      expect(result.message).toContain('private or local network');
    });

    it('should block 127.0.0.1', async () => {
      const result = await probeX402Endpoint('http://127.0.0.1:3000/api');
      expect(result.success).toBe(false);
      expect(result.message).toContain('private or local network');
    });

    it('should block private IP ranges (10.x.x.x)', async () => {
      const result = await probeX402Endpoint('http://10.0.0.1/api');
      expect(result.success).toBe(false);
      expect(result.message).toContain('private or local network');
    });

    it('should block private IP ranges (192.168.x.x)', async () => {
      const result = await probeX402Endpoint('http://192.168.1.1/api');
      expect(result.success).toBe(false);
      expect(result.message).toContain('private or local network');
    });

    it('should block private IP ranges (172.16-31.x.x)', async () => {
      const result = await probeX402Endpoint('http://172.16.0.1/api');
      expect(result.success).toBe(false);
      expect(result.message).toContain('private or local network');
    });

    it('should block link-local (169.254.x.x)', async () => {
      const result = await probeX402Endpoint('http://169.254.1.1/api');
      expect(result.success).toBe(false);
      expect(result.message).toContain('private or local network');
    });

    it('should block .local domains', async () => {
      const result = await probeX402Endpoint('http://myserver.local/api');
      expect(result.success).toBe(false);
      expect(result.message).toContain('private or local network');
    });

    it('should block non-HTTP protocols', async () => {
      const result = await probeX402Endpoint('file:///etc/passwd');
      expect(result.success).toBe(false);
      expect(result.message).toContain('private or local network');
    });
  });

  describe('Error handling', () => {
    it('should handle connection timeout', async () => {
      mock.onGet('https://slow-endpoint.com/api').timeout();
      mock.onPost('https://slow-endpoint.com/api').timeout();

      const result = await probeX402Endpoint('https://slow-endpoint.com/api');

      expect(result.success).toBe(false);
      expect(result.status).toBe('error');
      expect(result.message).toContain('timeout');
    });

    it('should handle network errors', async () => {
      mock.onGet('https://error-endpoint.com/api').networkError();
      mock.onPost('https://error-endpoint.com/api').networkError();

      const result = await probeX402Endpoint('https://error-endpoint.com/api');

      expect(result.success).toBe(false);
      expect(result.status).toBe('error');
    });
  });
});

describe('Featured Payment Verification', () => {
  it('should reject invalid transaction hash format', async () => {
    const result = await verifyFeaturedPayment(
      'invalid-tx',
      '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0',
      '0.25'
    );

    expect(result.valid).toBe(false);
    expect(result.message).toContain('Invalid transaction hash format');
  });

  it('should reject short transaction hash', async () => {
    const result = await verifyFeaturedPayment(
      '0x1234',
      '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0',
      '0.25'
    );

    expect(result.valid).toBe(false);
    expect(result.message).toContain('Invalid transaction hash format');
  });

  it('should accept valid transaction hash format', async () => {
    // This will fail on-chain verification since it's not a real tx
    // But it should pass format validation
    const validTxHash = '0x' + '1'.repeat(64);
    const result = await verifyFeaturedPayment(
      validTxHash,
      '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0',
      '0.25'
    );

    // Should not reject on format alone
    expect(result.message).not.toContain('Invalid transaction hash format');
  });
});
