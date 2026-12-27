import { NextResponse } from 'next/server';
import { discoveryAttribution } from '@/lib/attribution-spec';

export async function GET() {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://paidbybots.com';
  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'PaidByBots';
  
  return NextResponse.json({
    name: siteName,
    description: 'Get paid by bots: the honest directory of agent-payable APIs',
    version: '1.0.0',
    capabilities: {
      tools: [
        'search_services',
        'get_service',
        'call_service',
        'check_before_pay',
        'list_changes',
        'seller_health_report',
      ],
    },
    transports: [
      {
        type: 'http',
        url: `${siteUrl}/mcp`,
      },
    ],
    attribution: discoveryAttribution(siteUrl),
    contact: {
      email: process.env.NEXT_PUBLIC_CONTACT_EMAIL || '',
      url: `${siteUrl}/about`,
    },
  });
}
