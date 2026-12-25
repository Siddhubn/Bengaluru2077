import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {isPublicInstallFile} from '../../src/pwa/public-files.ts';

const file=path=>readFileSync(new URL(path,repositoryFixtureUrl));
test('manifest opens the protected ride and includes correctly sized install icons',()=>{
 const manifest=JSON.parse(file('./public/manifest.webmanifest'));
 assert.equal(manifest.name,'namooru-RCB');
 assert.equal(manifest.start_url,'/play');
 assert.equal(manifest.scope,'/');
 assert.equal(manifest.display,'standalone');
 assert.deepEqual(manifest.icons.map(i=>i.sizes),['192x192','512x512','512x512']);
 assert.equal(manifest.icons.at(-1).purpose,'maskable');
 for(const {src,sizes} of manifest.icons){
  const bytes=file('./public'+src);
  const n=Number(sizes.split('x')[0]);
  assert.equal(bytes.readUInt32BE(16),n);
  assert.equal(bytes.readUInt32BE(20),n);
  assert.equal(isPublicInstallFile(src,'GET'),true);
 }
});
test('installation metadata does not make pages, maps, other assets or POST public',()=>{
 for(const path of ['/manifest.webmanifest','/pwa-sw.js','/pwa/apple-touch-icon.png']){
  assert.equal(isPublicInstallFile(path,'GET'),true);
  assert.equal(isPublicInstallFile(path,'HEAD'),true);
  assert.equal(isPublicInstallFile(path,'POST'),false);
 }
 for(const path of ['/play','/api/ride-city','/ride/open-water.json','/atlas/index.html','/pwa/not-public','/pwa-sw.js/']){
  assert.equal(isPublicInstallFile(path,'GET'),false);
 }
});
test('worker passes origin navigation through and provides a generic offline screen, never caches a protected response',async()=>{
 const handlers={};
 let respond,cachePolicy,network=async()=>new Response(null,{status:307,headers:{Location:'/access?next=/play'}});
 const origin='https://namooru-rcb.example';
 vm.runInNewContext(file('./public/pwa-sw.js').toString(),{
  self:{location:{origin},addEventListener:(name,fn)=>handlers[name]=fn},
  fetch:(r,o)=>{cachePolicy=o?.cache;return network(r)},Response,URL,
 });
 const dispatch=(url,method='GET',mode='navigate')=>{
  respond=null;
  handlers.fetch({request:{url,method,mode},respondWith:p=>respond=p});
  return respond;
 };
 const protectedPage=await dispatch(origin+'/play');
 assert.equal(protectedPage.status,307);
 assert.equal(cachePolicy,'no-store');
 assert.match(protectedPage.headers.get('Location'),/^\/access/);
 assert.equal(dispatch(origin+'/access','POST'),null);
 assert.equal(dispatch(origin+'/api/ride-city','GET','same-origin'),null);
 assert.equal(dispatch('https://elsewhere.invalid/play'),null);
 network=async()=>{throw Error('offline');};
 const outage=await dispatch(origin+'/play');
 assert.equal(outage.status,503);
 assert.match(await outage.text(),/needs a connection/);
 assert.equal(outage.headers.get('Cache-Control'),'no-store');
});
