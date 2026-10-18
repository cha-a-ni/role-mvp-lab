import {AsyncLocalStorage} from 'node:async_hooks';
const runtime=new AsyncLocalStorage<{RIOT_API_KEY?:string}>();
export function withRuntime<T>(env:{RIOT_API_KEY?:string},run:()=>T):T{return runtime.run(env,run);}
export function riotKey(){return runtime.getStore()?.RIOT_API_KEY || process.env.RIOT_API_KEY;}
