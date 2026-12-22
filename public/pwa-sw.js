// Do not precache or save protected game, maps, credentials, or responses.
// Only top-level navigations fall back to a generic message when offline.
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request,{cache:'no-store'}).catch(() => new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>Offline | namooru-RCB</title><style>body{margin:10vh auto;max-width:34rem;padding:1.5rem;font:1.05rem system-ui;background:#101818;color:#f0f5ed}a{color:#bef398}</style><h1>You’re offline</h1><p>namooru-RCB needs a connection to sign in, load Bengaluru’s map and get live conditions.</p><p><a href="/play">Try again</a></p></html>',
    {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"}}
  )));
});

// Only display tiny, non-sensitive reminders. No protected data is cached.
// Notification destinations are always the same-origin authenticated game.
function rideLink(value){
  try{
    const url=new URL(value,self.location.origin);
    if(url.origin===self.location.origin&&url.pathname==='/play'&&
       !url.hash&&(!url.search||/^\?start=[a-z0-9-]{1,80}$/.test(url.search)))return url.pathname+url.search;
  }catch{}
  return '/play';
}
self.addEventListener('push',event=>{
  let data={};try{data=event.data?.json()||{}}catch{}
  const title=typeof data.title==='string'?data.title.slice(0,70):'namooru-RCB · Your next ride';
  const body=typeof data.body==='string'?data.body.slice(0,160):'Bengaluru is waiting. Take a ride when you have time.';
  event.waitUntil(self.registration.showNotification(title,{body,icon:'/pwa/icon-192.png',badge:'/pwa/icon-192.png',
    tag:'namooru-ride-reminder',renotify:false,data:{url:rideLink(data.url)}}));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const url=new URL(rideLink(event.notification.data?.url),self.location.origin).href;
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=windows.find(client=>new URL(client.url).origin===self.location.origin&&new URL(client.url).pathname==='/play');
    if(existing){
      // Keep an actively ridden game intact; a background window can open
      // the recommended start when the player explicitly taps a reminder.
      if(existing.visibilityState==='hidden'&&existing.navigate){await existing.navigate(url).catch(()=>{});}
      await existing.focus();return;
    }
    await self.clients.openWindow(url);
  })());
});
