import {get,put,BlobPreconditionFailedError} from '@vercel/blob';
import type {State} from './policy';
import {updateRegistry} from './registry-cas';
import {d1Config} from './d1-client';
const path='game-notifications/subscriptions-v1.json';
export function pushConfig(){
 const {GAME_PUSH_PUBLIC_KEY:publicKey,GAME_PUSH_PRIVATE_KEY:privateKey,GAME_PUSH_SUBJECT:subject,CRON_SECRET:cronSecret}=process.env;
 if(!publicKey||!privateKey||!subject||!cronSecret||cronSecret.length<32)return null;
 const storage=process.env.GAME_PUSH_STORAGE??'blob';
 if(storage==='d1'){if(process.env.GAME_PUSH_D1_READY!=='verified-v1'||!d1Config())return null;}
 else if(storage!=='blob'||(!process.env.BLOB_STORE_ID&&!process.env.BLOB_READ_WRITE_TOKEN))return null;
 return {publicKey,privateKey,subject,cronSecret,storage};
}
async function read(){
 const result=await get(path,{access:'private',useCache:false});
 if(!result)return {state:{} as State,etag:null};
 if(result.statusCode!==200||!result.blob.etag)throw Error('Private storage unavailable');
 const state=JSON.parse(await new Response(result.stream).text()) as State;
 if(!state||Array.isArray(state)||typeof state!=='object')throw Error('Invalid store');
 return {state,etag:result.blob.etag};
}
// Compare-and-swap keeps preference updates and cron delivery claims atomic.
// Fail closed on a missing ETag: never replace an unrelated newer payload.
export async function updateStore<T>(update:(state:State)=>{changed:boolean;value:T}):Promise<T>{
 return updateRegistry(read,async(state,etag)=>{
  await put(path,JSON.stringify(state),{access:'private',contentType:'application/json',addRandomSuffix:false,
   allowOverwrite:etag!==null,...(etag?{ifMatch:etag}:{})});
 },(error,etag)=>error instanceof BlobPreconditionFailedError||etag===null,update);
}
