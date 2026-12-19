import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';
const output = new URL('../public/atlas/', import.meta.url);
const root = new URL('../', import.meta.url);
const files = (await readdir(root)).filter(name => name === 'index.html' || name === 'THREE-LICENSE.txt' || /^(?:[a-zA-Z0-9-]+\.(?:js|css|json|json\.gz|jpg|mp4))$/.test(name) && name !== 'package.json');
if (!files.includes('main.js') || !files.includes('atlas-layout.json')) throw new Error('Canonical atlas assets missing');
await rm(output, {recursive:true,force:true});
await mkdir(output,{recursive:true});
await Promise.all(files.map(name=>copyFile(new URL(name,root),new URL(name,output))));
