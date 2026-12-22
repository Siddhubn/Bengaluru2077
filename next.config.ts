import type { NextConfig } from 'next';
const config: NextConfig = {
  poweredByHeader: false,
  // Keep the App Router flight headers visible to the access proxy so
  // authenticated client transitions are not mistaken for fresh documents.
  skipProxyUrlNormalize: true,
  outputFileTracingIncludes: {'/api/ride-street-detail':['./data/ride-street-detail/manifest.json','./data/ride-street-detail/street-*.bin'],'/api/ride-city':['./data/ride-city/manifest.json','./data/ride-city/streets-*.bin'],'/api/buildings':['./data/city-buildings/manifest.json','./data/city-buildings/footprints-*.bin']},
  async headers() {
    return [
      { source: '/:path*', headers: [
        {key:'X-Content-Type-Options',value:'nosniff'},
        {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
        {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'},
      ] },
    ];
  },
};
export default config;
