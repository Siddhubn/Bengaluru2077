import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createHash} from 'node:crypto';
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
  assert.equal(redirect(base),undefined);
  assert.equal(redirect(base+'#what'),undefined);
  assert.equal(redirect(base+'?utm_source=portfolio#run'),undefined);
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


test('showcase uses the shared template files unchanged and exactly the three requested destinations',()=>{
  const expected={
    'style.css':'942b97713d07b3fba5e9355480d5515f58be8fe2',
    'script.js':'a0a102b7f6aedeb9205f24cb8e9dbda2e92dbf85',
    'favicon.svg':'dc03eaac9579f459d6d9e7bfa739bd2be381b8d9',
    'docs/TEMPLATE.md':'b95375ee1c4ef70f116090df0f79072e305b714d',
  };
  for(const [name,sha] of Object.entries(expected)){
    const bytes=read('./'+name);
    const hash=createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    assert.equal(hash,sha,name);
  }
  assert.equal(read('./.nojekyll').length,0);
  const actions=rootHtml.match(/<div class="hero-actions">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(actions);
  assert.deepEqual([...actions.matchAll(/<a class="btn [^"]+" href="([^"]+)">([^<]+)<\/a>/g)].map(m=>[m[2],m[1]]),[
    ['View on Github','https://github.com/Siddhubn/namooru-RCB'],
    ['Live Preview','atlas/'],
    ['Play Game','https://namooru-rcb.vercel.app/play'],
  ]);
  assert.doesNotMatch(rootHtml,/PARKit|Django|parkit/i);
  for(const id of ['what','used','run','stack','future']) assert.match(rootHtml,new RegExp(`id="${id}"`));
});
