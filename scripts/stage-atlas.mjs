import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';
const output = new URL('../public/atlas/', import.meta.url);
const root = new URL('../atlas/', import.meta.url);
const repository = new URL('../', import.meta.url);
const files = (await readdir(root)).filter(name => name === 'index.html' || name === 'three.module.js' || name === 'THREE-LICENSE.txt' || /^(?:[a-zA-Z0-9-]+\.(?:js|css|json|json\.gz|jpg|mp4))$/.test(name) && !['package.json','package-lock.json'].includes(name));
if (!files.includes('main.js') || !files.includes('three.module.js') || !files.includes('atlas-layout.json')) throw new Error('Canonical atlas assets missing');
await rm(output, {recursive:true,force:true});
await mkdir(output,{recursive:true});
await Promise.all([
  ...files.map(name=>copyFile(new URL(name,root),new URL(name,output))),
  // Preserve the original staged inventory across the path-only move.
  ...['tsconfig.json','vercel.json'].map(name=>copyFile(new URL(name,repository),new URL(name,output))),
]);
