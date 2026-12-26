import { probeX402Endpoint } from '../lib/x402-probe';
import axios from 'axios';

interface CDPResource {
  resource: string;
  price: string;
  description?: string;
}

async function fetchCDPResources(): Promise<CDPResource[]> {
  try {
    const response = await axios.get(
      'https://api.cdp.coinbase.com/platform/v2/x402/discovery/resources',
      { timeout: 10000 }
    );
    return response.data.resources || [];
  } catch (error) {
    console.error('Failed to fetch CDP resources:', error);
    return [];
  }
}

async function testEndpoint(url: string, index: number) {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`Test ${index + 1}: ${url}`);
  console.log('='.repeat(80));
  
  const startTime = Date.now();
  const result = await probeX402Endpoint(url);
  const duration = Date.now() - startTime;
  
  console.log(`Status: ${result.status}`);
  console.log(`Success: ${result.success}`);
  console.log(`Message: ${result.message}`);
  console.log(`Duration: ${duration}ms`);
  
  if (result.x402Version) {
    console.log(`x402 Version: ${result.x402Version}`);
  }
  
  if (result.paymentRequirements) {
    console.log(`\nPayment Requirements:`);
    console.log(`  Price: ${result.paymentRequirements.price}`);
    console.log(`  Asset: ${result.paymentRequirements.asset}`);
    console.log(`  Network: ${result.paymentRequirements.network}`);
    console.log(`  PayTo: ${result.paymentRequirements.payTo}`);
  }
  
  return result;
}

async function main() {
  console.log('x402 Directory - Real Endpoint Testing');
  console.log('=' .repeat(80));
  console.log('\nFetching endpoints from CDP Bazaar...');
  
  const cdpResources = await fetchCDPResources();
  console.log(`Found ${cdpResources.length} resources in CDP Bazaar`);
  
  // Test a sample of CDP endpoints
  const testEndpoints = cdpResources
    .slice(0, 5)
    .map(r => r.resource);
  
  // Add some known x402 endpoints as backup
  const knownEndpoints = [
    'https://api.payai.network/v1/example',
    'https://x402.org/api/example',
  ];
  
  const endpointsToTest = [...testEndpoints, ...knownEndpoints].slice(0, 7);
  
  console.log(`\nTesting ${endpointsToTest.length} endpoints...\n`);
  
  const results = {
    total: 0,
    successful: 0,
    failed: 0,
    errors: 0,
    v1Count: 0,
    v2Count: 0,
    details: [] as any[],
  };
  
  for (let i = 0; i < endpointsToTest.length; i++) {
    const url = endpointsToTest[i];
    results.total++;
    
    try {
      const result = await testEndpoint(url, i);
      
      if (result.success) {
        results.successful++;
        if (result.x402Version === 'v1') results.v1Count++;
        if (result.x402Version === 'v2') results.v2Count++;
      } else if (result.status === 'error') {
        results.errors++;
      } else {
        results.failed++;
      }
      
      results.details.push({
        url,
        status: result.status,
        success: result.success,
        message: result.message,
        x402Version: result.x402Version,
        paymentRequirements: result.paymentRequirements,
      });
    } catch (error) {
      console.error(`\nUnexpected error testing ${url}:`, error);
      results.errors++;
      results.details.push({
        url,
        status: 'error',
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
    
    // Small delay between requests
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  
  console.log('\n' + '='.repeat(80));
  console.log('SUMMARY');
  console.log('='.repeat(80));
  console.log(`Total tested: ${results.total}`);
  console.log(`Successful: ${results.successful} (${((results.successful / results.total) * 100).toFixed(1)}%)`);
  console.log(`Failed validation: ${results.failed}`);
  console.log(`Connection errors: ${results.errors}`);
  console.log(`x402 v1: ${results.v1Count}`);
  console.log(`x402 v2: ${results.v2Count}`);
  
  console.log('\n' + '='.repeat(80));
  console.log('DETAILED RESULTS');
  console.log('='.repeat(80));
  
  results.details.forEach((detail, i) => {
    console.log(`\n${i + 1}. ${detail.url}`);
    console.log(`   Status: ${detail.status}`);
    console.log(`   Success: ${detail.success}`);
    if (detail.x402Version) {
      console.log(`   Version: ${detail.x402Version}`);
    }
    if (detail.paymentRequirements) {
      console.log(`   Price: ${detail.paymentRequirements.price} ${detail.paymentRequirements.asset}`);
      console.log(`   Network: ${detail.paymentRequirements.network}`);
    }
  });
  
  // Save results to file for use in fixtures
  const fs = await import('fs');
  const path = await import('path');
  const outputPath = path.join(process.cwd(), 'test-results.json');
  fs.writeFileSync(outputPath, JSON.stringify(results, null, 2));
  console.log(`\nResults saved to: ${outputPath}`);
  
  process.exit(results.successful >= 3 ? 0 : 1);
}

main().catch(console.error);
