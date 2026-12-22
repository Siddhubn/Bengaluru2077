/** Image availability follows completed rendered frames, not button clicks or
 * a context-restored event. Invalidation cancels an outstanding encode. */
export function createAtlasExport(notify){
 let phase='loading',message='Preparing the first rendered image…',busy=false,revision=0;
 const update=()=>notify({disabled:phase!=='ready'||busy,phase,message});
 const invalidate=(next,reason)=>{
  if(phase===next&&message===reason&&!busy)return;
  revision++;busy=false;phase=next;message=reason;update();
 };
 update();
 return {
  get hasFrame(){return phase==='ready';},
  loading(reason='Waiting for a rendered image…'){invalidate('loading',reason);},
  unavailable(reason='Image export is unavailable until the map renders.'){invalidate('unavailable',reason);},
  rendered(){if(phase!=='ready'){phase='ready';message='Image export ready.';update();}},
  async save(capture,download){
    if(phase!=='ready'||busy)return false;
    const current=++revision;busy=true;message='Preparing your attributed PNG…';update();
    try{
      const blob=await capture();
      if(current!==revision)return false;
      if(!blob||!blob.size)throw Error('Empty image');
      download(blob);
      message='Attributed PNG download requested.';return true;
    }catch{
      if(current!==revision)return false;
      message='Could not export the image. Try again after the map renders.';return false;
    }finally{
      if(current===revision){busy=false;update();}
    }
  },
 };
}

export function encodeAtlasPng(canvas,timeout=30000){
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Image encoding timed out')),timeout);
  const finish=blob=>{clearTimeout(timer);if(blob?.size)resolve(blob);else reject(Error('Image unavailable'));};
  try{canvas.toBlob(finish,'image/png');}
  catch(error){clearTimeout(timer);reject(error);}
 });
}

/** Capture synchronously before the WebGL drawing buffer may be discarded.
 * Export rendering suppresses conceptual scenario geometry and always restores
 * its original visibility, even if rendering fails. Attribution remains drawn
 * into the PNG rather than relying on surrounding HTML. */
export async function createAttributedAtlasPng({render,source,scenarioMesh,mode,signal,location,elevation,createCanvas}){
 const visible=scenarioMesh?.visible;
 try{if(scenarioMesh)scenarioMesh.visible=false;render();}
 finally{if(scenarioMesh)scenarioMesh.visible=visible;}
 if(!source.width||!source.height)throw Error('Render surface unavailable');
 const canvas=createCanvas();canvas.width=source.width;canvas.height=source.height;
 const a=canvas.getContext('2d');if(!a)throw Error('Image canvas unavailable');
 a.drawImage(source,0,0);
 const panelHeight=Math.max(elevation?110:64,Math.floor(canvas.height/9)),x=Math.max(12,canvas.width/38);
 a.fillStyle='#09141e';a.fillRect(0,canvas.height-panelHeight,canvas.width,panelHeight);
 a.fillStyle='#8ef2ea';a.font='bold '+Math.min(28,Math.floor(canvas.width/24))+'px monospace';
 a.fillText('namooru-RCB  /  '+(signal?'CITY SIGNAL':mode.toUpperCase()),x,canvas.height-panelHeight*.62,Math.max(1,canvas.width-2*x));
 a.fillStyle='#f6ebd5';a.font=Math.min(17,Math.max(10,Math.floor(canvas.width/45)))+'px sans-serif';
 a.fillText(location.lat.toFixed(4)+'° N, '+location.lon.toFixed(4)+'° E  ·  © OpenStreetMap contributors',x,canvas.height-panelHeight*.36,Math.max(1,canvas.width-2*x));
 if(elevation){
   a.font='10px sans-serif';const parts=elevation.attribution.split(' ');let line='',base=canvas.height-panelHeight*.22;
   for(const word of parts){if(a.measureText(line+' '+word).width>canvas.width-2*x){a.fillText(line,x,base);line=word;base+=11;}else line+=(line?' ':'')+word;}
   a.fillText(line,x,base);
 }
 return encodeAtlasPng(canvas);
}
