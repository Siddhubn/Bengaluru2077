import type { NextConfig } from 'next';
const config: NextConfig = {
  poweredByHeader: false,
  outputFileTracingIncludes: {'/api/ride-street-detail':['./data/ride-street-detail/manifest.json','./data/ride-street-detail/street-*.bin'],'/api/ride-city':['./data/ride-city/manifest.json','./data/ride-city/streets-*.bin'],'/api/buildings':['./data/city-buildings/manifest.json','./data/city-buildings/footprints-*.bin']},
  async redirects() {
    return [{
      source: '/:path*',
      has: [{type:'host',value:'bengaluru2077.vercel.app'}],
      destination: 'https://namooru-rcb.vercel.app/:path*',
      permanent: true,
    }];
  },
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
