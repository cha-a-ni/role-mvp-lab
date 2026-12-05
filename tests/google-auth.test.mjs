import test from 'node:test';
import assert from 'node:assert/strict';
import {handleAuth,sessionUser,authConfig} from './google-auth.mjs';
import {sealCookie,openCookie,safeReturnTo,sessionCookieName,flowCookieName} from './auth-cookies.mjs';
import {createAccountStorage} from './account-storage.mjs';
import {loadWorkspace,workspaceKey} from './browser-workspace.mjs';
import {preferenceStorageKey} from './preferences.mjs';

const origin='http://127.0.0.1:5173';
const env={GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret',AUTH_SECRET:Buffer.alloc(32,7).toString('base64url'),AUTH_ORIGIN:origin};
const req=(path,headers={})=>new Request(origin+path,{headers});
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'auth-test',alg:'RS256',use:'sig'};
async function jwt(claims){
 const data=encode({alg:'RS256',kid:jwk.kid})+'.'+encode(claims);
 return data+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(data))).toString('base64url');
}
async function begin(){
 const response=await handleAuth(req('/api/auth/google?returnTo=%2F%3FriotId%3Dexample'),'google',env);
 const authorize=new URL(response.headers.get('location'));
 const flowCookie=response.headers.getSetCookie()[0].split(';')[0];
 const flow=await openCookie(flowCookie.slice(flowCookieName.length+1),env.AUTH_SECRET,'oauth');
 return {response,authorize,flowCookie,flow};
}
function provider(flow,claims={},mutateToken=x=>x){
 return async (input,init)=>{
  const url=String(input);
  if(url.includes('/certs'))return Response.json({keys:[jwk]});
  assert.equal(url,'https://oauth2.googleapis.com/token');
  const body=new URLSearchParams(init.body);
  assert.equal(body.get('client_secret'),env.GOOGLE_CLIENT_SECRET);
  assert.equal(body.get('code_verifier'),flow.verifier);
  assert.equal(body.get('redirect_uri'),origin+'/api/auth/callback/google');
  const now=Math.floor(Date.now()/1000);
  const id=await jwt({iss:'https://accounts.google.com',sub:'123456789012345678901',aud:env.GOOGLE_CLIENT_ID,iat:now,exp:now+3600,nonce:flow.nonce,name:'테스트 사용자',...claims});
  return Response.json({token_type:'Bearer',access_token:'test-access-token',id_token:mutateToken(id),expires_in:3600});
 };
}
test('unconfigured auth is explicit and never creates a login session',async()=>{
 const r=await handleAuth(req('/api/auth/session'),'session',{});
 assert.deepEqual(await r.json(),{configured:false,user:null});
 const start=await handleAuth(req('/api/auth/google'),'google',{});
 assert.equal(start.headers.get('location'),'/login?error=not_configured');
 assert.equal(start.headers.get('set-cookie'),null);
 assert.equal(authConfig({...env,AUTH_ORIGIN:'http://public.example'}),null);
 assert.equal(authConfig({...env,AUTH_SECRET:'short'}),null);
});
test('authorization uses state, nonce, PKCE and only openid/profile scopes',async()=>{
 const {response,authorize,flow}=await begin();
 assert.equal(authorize.origin,'https://accounts.google.com');
 assert.equal(authorize.searchParams.get('scope'),'openid profile');
 assert.equal(authorize.searchParams.get('code_challenge_method'),'S256');
 assert.equal(authorize.searchParams.get('state'),flow.state);
 assert.equal(authorize.searchParams.get('nonce'),flow.nonce);
 assert.ok(response.headers.get('set-cookie').includes('HttpOnly; SameSite=Lax'));
 assert.equal(response.headers.get('cache-control'),'private, no-store');
 const secure=await handleAuth(new Request('https://mvp.example/api/auth/google'),'google',{...env,AUTH_ORIGIN:'https://mvp.example'});
 assert.match(secure.headers.get('set-cookie'),/; Secure$/);
});
test('callback verifies identity and creates token-free session; reload reads same user',async()=>{
 const {flow,flowCookie}=await begin();
 const result=await handleAuth(req('/api/auth/callback/google?code=test-code&state='+flow.state,{cookie:flowCookie}),'callback',env,provider(flow));
 assert.equal(result.headers.get('location'),'/?riotId=example');
 const sessionCookie=result.headers.getSetCookie().find(v=>v.startsWith(sessionCookieName+'=')).split(';')[0];
 const session=await handleAuth(req('/api/auth/session',{cookie:sessionCookie}),'session',env);
 const data=await session.json();
 assert.equal(data.user.name,'테스트 사용자');
 assert.match(data.user.id,/^google:[\w-]{43}$/);
 assert.equal(data.configured,true);
 const payload=await openCookie(sessionCookie.slice(sessionCookieName.length+1),env.AUTH_SECRET,'session');
 assert.equal(JSON.stringify(payload).includes('test-access-token'),false);
 assert.equal(await sessionUser(req('/',{cookie:sessionCookie}),authConfig(env),payload.expiresAt+1),null);
 const tampered=sessionCookie.slice(0,-10)+'AAAAAAAAAA';
 assert.equal(await sessionUser(req('/',{cookie:tampered}),authConfig(env)),null);
});
test('missing, expired or mismatched flow fails before any token request',async()=>{
 const {flow,flowCookie}=await begin();let calls=0;
 const never=async()=>{calls++;throw Error('must not call');};
 for(const headers of [{},{cookie:flowCookie},{cookie:flowCookieName+'='+await sealCookie({...flow,expiresAt:Date.now()-1},env.AUTH_SECRET,'oauth')}]){
  const result=await handleAuth(req('/api/auth/callback/google?code=code&state=wrong',headers),'callback',env,never);
  assert.equal(result.headers.get('location'),'/login?error=authentication_failed');
  assert.ok(result.headers.get('set-cookie').includes('Max-Age=0'));
 }
 assert.equal(calls,0);
});
test('rejects invalid nonce, audience, issuer, expiration and JWT signature',async()=>{
 const {flow,flowCookie}=await begin();
 const variants=[{nonce:'other'},{aud:'another-client'},{iss:'https://attacker.example'},{exp:1}];
 for(const claims of variants){
  const result=await handleAuth(req('/api/auth/callback/google?code=test&state='+flow.state,{cookie:flowCookie}),'callback',env,provider(flow,claims));
  assert.equal(result.headers.get('location'),'/login?error=authentication_failed');
  assert.ok(!result.headers.getSetCookie().some(v=>v.startsWith(sessionCookieName+'=')));
 }
 const result=await handleAuth(req('/api/auth/callback/google?code=test&state='+flow.state,{cookie:flowCookie}),'callback',env,provider(flow,{},value=>value.slice(0,-20)+'A'.repeat(20)));
 assert.equal(result.headers.get('location'),'/login?error=authentication_failed');
});
test('cookies cannot be substituted across purposes and redirects stay local',async()=>{
 const value=await sealCookie({user:'value'},env.AUTH_SECRET,'oauth');
 assert.equal(await openCookie(value,env.AUTH_SECRET,'session'),null);
 for(const path of ['https://evil.example','//evil.example','/\\evil.example','/api/auth/google','/login','/\r\nevil'])assert.equal(safeReturnTo(path),'/');
 assert.equal(safeReturnTo('/lab?x=1'),'/lab?x=1');
});
test('logout requires same-origin POST and clears both cookies',async()=>{
 assert.equal((await handleAuth(req('/api/auth/logout'),'logout',env)).status,405);
 for(const o of [undefined,'https://evil.example']){
  const r=await handleAuth(new Request(origin+'/api/auth/logout',{method:'POST',headers:o?{origin:o}:{}}),'logout',env);
  assert.equal(r.status,403);assert.equal(r.headers.get('set-cookie'),null);
 }
 const r=await handleAuth(new Request(origin+'/api/auth/logout',{method:'POST',headers:{origin}}),'logout',env);
 assert.equal(r.status,303);assert.equal(r.headers.getSetCookie().length,2);
 assert.ok(r.headers.getSetCookie().every(v=>v.includes('Max-Age=0')));
});
test('guest, account A and account B retain separate workspace and preference keys',()=>{
 const items=new Map(),raw={getItem:k=>items.get(k)??null,setItem:(k,v)=>items.set(k,v)};
 const guest=createAccountStorage(raw,null),a=createAccountStorage(raw,'google:A'),b=createAccountStorage(raw,'google:B');
 const old=loadWorkspace(guest,()=> 'local-existing');
 guest.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:[]}));
 assert.equal(loadWorkspace(a,()=> 'google:A').userId,'google:A');
 assert.equal(loadWorkspace(b,()=> 'google:B').userId,'google:B');
 a.setItem(preferenceStorageKey,'account A only');
 assert.equal(b.getItem(preferenceStorageKey),null);
 assert.deepEqual(JSON.parse(raw.getItem(workspaceKey)),old);
 assert.equal(createAccountStorage(raw,'google:A').getItem(preferenceStorageKey),'account A only');
 assert.equal(guest.getItem(preferenceStorageKey),'{"schemaVersion":1,"records":[]}');
});
