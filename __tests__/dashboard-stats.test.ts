import { buildDashboardRows, normalizeHost, priceDrift } from '@/lib/dashboard-stats';
const listing:any={id:'a',endpointUrl:'https://api.example.com/x',method:'POST',name:'X',category:null,priceUsd:'0.05',verified402:true,checkStatus:'valid',lastCheckedAt:new Date(),priceMatchesListing:true,hasLlmsTxt:true,hasWellKnownX402:true,hasOpenapi:false,claimed:true};
test('normalize host',()=>{expect(normalizeHost('https://API.Example.com/x')).toBe('api.example.com')});
test('drift on price change',()=>{expect(priceDrift(listing,[{listingId:'a',checkedAt:new Date(),status:'valid',verified402:true,priceUsd:'0.01'},{listingId:'a',checkedAt:new Date(),status:'valid',verified402:true,priceUsd:'0.05'}])).toBe(true)});
test('paid calls honest zero',()=>{const rows=buildDashboardRows([listing],[],[{listingId:'a',channel:'discovery_search',count:3}],new Map());expect(rows[0].discovery30d).toBe(3);expect(rows[0].verifiedPaidCalls).toBe(0)});
