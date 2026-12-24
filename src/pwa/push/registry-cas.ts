import type {State} from './policy';
export type RegistrySnapshot={state:State;etag:string|null};
/** Pure injectable compare-and-swap loop. Recompute a mutation on the latest
 * snapshot after conflict; no stale enable or cron claim can be persisted. */
export async function updateRegistry<T>(
 read:()=>Promise<RegistrySnapshot>,write:(state:State,etag:string|null)=>Promise<void>,
 shouldRetry:(error:unknown,etag:string|null)=>boolean,update:(state:State)=>{changed:boolean;value:T},
):Promise<T>{
 for(let attempt=0;attempt<5;attempt++){
  const {state,etag}=await read(),result=update(state);
  if(!result.changed)return result.value;
  try{await write(state,etag);return result.value;}
  catch(error){if(!shouldRetry(error,etag))throw error;}
 }
 throw Error('Store contention');
}
