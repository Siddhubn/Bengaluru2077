import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {repositoryFixtureUrl} from '../project-root.mjs';

const read=path=>readFileSync(new URL(path, repositoryFixtureUrl));
const rootHtml=read('./index.html').toString();
const redirectScript=rootHtml.match(/<script>([\s\S]*?)<\/script>/)?.[1];
function redirect(url){
  let destination;
  const location={...Object.fromEntries(['href','search','hash'].map(k=>[k,new URL(url)[k]])),replace(value){destination=value;}};
  runInNewContext(redirectScript,{location,URL,URLSearchParams});
  return destination;
}

test('legacy root Pages links preserve the full shared Atlas view and fragment',()=>{
  const base='https://siddhubn.github.io/namooru-RCB/';
  const query='?view=explore&lat=12.976&lon=77.59&mode=real&layers=buildings%2Croads&fov=46';
  assert.ok(redirectScript);
  assert.equal(redirect(base+query+'#viewport'),base+'atlas/'+query+'#viewport');
  assert.equal(redirect(base+'index.html'+query),base+'atlas/'+query);
  assert.equal(redirect(base+'?view=explore&next=https://example.com'),base+'atlas/?view=explore&next=https://example.com');
  assert.equal(redirect(base),base+'atlas/');
});

test('public Atlas retains relative modules, packed manifest and legacy public media URLs',()=>{
  const html=read('./atlas/index.html').toString();
  assert.match(html,/"three":"\.\/three\.module\.js"/);
  assert.match(html,/src="\.\/main\.js(?:\?[^"]+)?"/);
  const manifest=JSON.parse(read('./atlas/atlas-data.json'));
  for(const row of manifest.tiles){
    assert.ok(existsSync(new URL('./atlas/'+row.url,repositoryFixtureUrl)),row.url);
  }
  for(const path of ['digital-twin-demo.mp4','signal-clip.mp4','signal-vidhana-soudha.jpg']){
    assert.deepEqual(read('./'+path),read('./atlas/'+path),path);
  }
});
