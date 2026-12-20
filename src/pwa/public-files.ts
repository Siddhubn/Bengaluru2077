// These are standalone install metadata/artwork and a network-only worker.
// Game assets and APIs remain behind the private-access proxy.
const publicInstallFiles=new Set([
 '/manifest.webmanifest','/pwa-sw.js','/pwa/icon-192.png','/pwa/icon-512.png','/pwa/maskable-512.png','/pwa/apple-touch-icon.png',
]);
export function isPublicInstallFile(path:string,method:string){
 return (method==='GET'||method==='HEAD')&&publicInstallFiles.has(path);
}
