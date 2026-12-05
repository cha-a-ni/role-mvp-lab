import {AsyncLocalStorage} from 'node:async_hooks';
export type RuntimeEnv={RIOT_API_KEY?:string;GOOGLE_CLIENT_ID?:string;GOOGLE_CLIENT_SECRET?:string;AUTH_SECRET?:string;AUTH_ORIGIN?:string;DB?:D1Database};
const runtime=new AsyncLocalStorage<RuntimeEnv>();
export function withRuntime<T>(env:RuntimeEnv,run:()=>T):T{return runtime.run(env,run);}
export function riotKey(){return runtime.getStore()?.RIOT_API_KEY || process.env.RIOT_API_KEY;}
export function runtimeValue(key:Exclude<keyof RuntimeEnv,'DB'>){return runtime.getStore()?.[key] || process.env[key];}
export function runtimeDatabase(){return runtime.getStore()?.DB;}
