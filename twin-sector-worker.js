import {summarizeTile} from './twin-analysis.js';
self.onmessage=({data:{payload,bbox}})=>{
  try {self.postMessage({result:summarizeTile(payload,{bbox})});}
  catch {self.postMessage({error:'The snapshot does not have valid sector geometry.'});}
};
