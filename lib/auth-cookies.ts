// Web Crypto keeps this usable in both Node tests and Cloudflare Workers.
export const sessionCookieName='role-mvp-session';
export const flowCookieName='role-mvp-oauth';
export const sessionSeconds=60*60*24*7;
export const flowSeconds=60*10;
const encoder=new TextEncoder(),decoder=new TextDecoder();
function encode(bytes:Uint8Array){return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');}
function decode(value:string){
 if(!/^[A-Za-z0-9_-]+$/.test(value))throw Error('Invalid encoding');
 return Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
}
async function key(secret:string){
 if(secret.length<43)throw Error('AUTH_SECRET must contain at least 32 random bytes encoded as base64url.');
 const bytes=decode(secret);
 if(bytes.length!==32)throw Error('AUTH_SECRET must be a 32-byte base64url value.');
 return crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,['encrypt','decrypt']);
}
export async function sealCookie(value:unknown,secret:string,purpose:'session'|'oauth'){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(purpose)},await key(secret),encoder.encode(JSON.stringify(value)));
 return `${encode(iv)}.${encode(new Uint8Array(encrypted))}`;
}
export async function openCookie(value:string|undefined,secret:string,purpose:'session'|'oauth'):Promise<unknown|null>{
 try{
  if(!value||value.length>3800)return null;
  const parts=value.split('.');if(parts.length!==2)return null;
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(parts[0]),additionalData:encoder.encode(purpose)},await key(secret),decode(parts[1]));
  return JSON.parse(decoder.decode(plain));
 }catch{return null;}
}
export function readCookie(request:Request,name:string){
 return request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1);
}
export function cookie(name:string,value:string,maxAge:number,origin:string){
 return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${origin.startsWith('https:')?'; Secure':''}`;
}
export function safeReturnTo(value:string|null){
 if(!value||!value.startsWith('/')||value.startsWith('//')||/[\\\r\n]/.test(value))return '/';
 const url=new URL(value,'https://app.local');
 if(url.origin!=='https://app.local'||url.pathname.startsWith('/api/auth')||url.pathname==='/login')return '/';
 return url.pathname+url.search+url.hash;
}
