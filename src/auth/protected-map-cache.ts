/** Map bytes are tied to the authenticated HTTP session. Keep only app-managed, bounded decoded in-memory reuse. */
export const protectedMapHeaders={
 'Cache-Control':'private, no-store, max-age=0',
 'CDN-Cache-Control':'no-store',
 'Vercel-CDN-Cache-Control':'no-store',
 'Pragma':'no-cache',
 'X-Robots-Tag':'noindex, nofollow, noarchive',
} as const;
