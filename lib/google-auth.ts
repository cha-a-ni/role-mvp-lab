import * as oauth from 'oauth4webapi';
import {runtimeValue} from './runtime-env';
import type {RuntimeEnv} from './runtime-env';
import type {AuthUser} from './auth-types';
import {cookie,flowCookieName,flowSeconds,openCookie,readCookie,safeReturnTo,sealCookie,sessionCookieName,sessionSeconds} from './auth-cookies';

const google:oauth.AuthorizationServer={
 issuer:'https://accounts.google.com',
 authorization_endpoint:'https://accounts.google.com/o/oauth2/v2/auth',
 token_endpoint:'https://oauth2.googleapis.com/token',
 jwks_uri:'https://www.googleapis.com/oauth2/v3/certs',
 id_token_signing_alg_values_supported:['RS256'],
};
type Config={clientId:string;clientSecret:string;secret:string;origin:string};
type Flow={state:string;nonce:string;verifier:string;returnTo:string;expiresAt:number};
type Session={user:AuthUser;issuedAt:number;expiresAt:number};
export function authConfig(env:RuntimeEnv):Config|null{
 const {GOOGLE_CLIENT_ID:clientId,GOOGLE_CLIENT_SECRET:clientSecret,AUTH_SECRET:secret,AUTH_ORIGIN:origin}=env;
 if(!clientId||!clientSecret||!secret||!/^[\w-]{43}$/.test(secret)||!origin)return null;
 try{
  const url=new URL(origin);
  if(url.origin!==origin||url.username||url.password||url.search||url.hash)return null;
  if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))return null;
  return {clientId,clientSecret,secret,origin};
 }catch{return null;}
}
function runtimeEnv():RuntimeEnv{
 return {GOOGLE_CLIENT_ID:runtimeValue('GOOGLE_CLIENT_ID'),GOOGLE_CLIENT_SECRET:runtimeValue('GOOGLE_CLIENT_SECRET'),AUTH_SECRET:runtimeValue('AUTH_SECRET'),AUTH_ORIGIN:runtimeValue('AUTH_ORIGIN')};
}
export async function authenticatedUser(request:Request){
 const config=authConfig(runtimeEnv());
 return config?sessionUser(request,config):null;
}
function headers(){return new Headers({'Cache-Control':'private, no-store','Pragma':'no-cache','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});}
function json(body:unknown,status=200){const h=headers();h.set('Content-Type','application/json');return new Response(JSON.stringify(body),{status,headers:h});}
function redirect(location:string,cookies:string[]=[]){const h=headers();h.set('Location',location);cookies.forEach(c=>h.append('Set-Cookie',c));return new Response(null,{status:303,headers:h});}
function validUser(value:unknown):value is AuthUser{
 const u=value as AuthUser;
 return !!u&&typeof u.id==='string'&&/^google:[\w-]{43}$/.test(u.id)&&typeof u.name==='string'&&u.name.length>0&&u.name.length<=80;
}
export async function sessionUser(request:Request,config:Config,now=Date.now()):Promise<AuthUser|null>{
 const session=await openCookie(readCookie(request,sessionCookieName),config.secret,'session') as Session|null;
 if(!session||!validUser(session.user)||!Number.isFinite(session.issuedAt)||!Number.isFinite(session.expiresAt)||session.issuedAt>now||session.expiresAt<=now||session.expiresAt-session.issuedAt>sessionSeconds*1000)return null;
 return session.user;
}
async function googleUser(claims:oauth.IDToken):Promise<AuthUser>{
 // Google sub is stable; emails and display names can change. Hashing keeps
 // the provider ID bounded for existing preference/model owner validation.
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(claims.sub)));
 const id='google:'+btoa(String.fromCharCode(...digest)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
 return {id,name:typeof claims.name==='string'&&claims.name.trim()?claims.name.trim().slice(0,80):'Google 사용자'};
}
export async function handleAuth(request:Request,action:'google'|'callback'|'session'|'logout',env:RuntimeEnv=runtimeEnv(),fetcher:typeof fetch=fetch):Promise<Response>{
 const config=authConfig(env),url=new URL(request.url);
 if(action==='session'){
  if(request.method!=='GET')return json({error:'허용되지 않는 요청입니다.'},405);
  return json({configured:!!config,user:config?await sessionUser(request,config):null});
 }
 if(!config)return action==='logout'?json({error:'로그인 설정이 필요합니다.'},503):redirect('/login?error=not_configured');
 if(url.origin!==config.origin)return json({error:'설정된 사이트 주소에서 다시 시도해 주세요.'},403);
 const clearFlow=cookie(flowCookieName,'',0,config.origin);
 if(action==='logout'){
  if(request.method!=='POST')return json({error:'로그아웃은 POST 요청이 필요합니다.'},405);
  if(request.headers.get('origin')!==config.origin)return json({error:'잘못된 요청입니다.'},403);
  return redirect('/',[cookie(sessionCookieName,'',0,config.origin),clearFlow]);
 }
 if(request.method!=='GET')return json({error:'허용되지 않는 요청입니다.'},405);
 const client:oauth.Client={client_id:config.clientId,id_token_signed_response_alg:'RS256'};
 if(action==='google'){
  const flow:Flow={state:oauth.generateRandomState(),nonce:oauth.generateRandomNonce(),verifier:oauth.generateRandomCodeVerifier(),returnTo:safeReturnTo(url.searchParams.get('returnTo')),expiresAt:Date.now()+flowSeconds*1000};
  const authorize=new URL(google.authorization_endpoint!);
  authorize.search=new URLSearchParams({client_id:config.clientId,redirect_uri:config.origin+'/api/auth/callback/google',response_type:'code',scope:'openid profile',state:flow.state,nonce:flow.nonce,code_challenge:await oauth.calculatePKCECodeChallenge(flow.verifier),code_challenge_method:'S256',prompt:'select_account'}).toString();
  return redirect(authorize.href,[cookie(flowCookieName,await sealCookie(flow,config.secret,'oauth'),flowSeconds,config.origin)]);
 }
 try{
  const flow=await openCookie(readCookie(request,flowCookieName),config.secret,'oauth') as Flow|null;
  if(!flow||typeof flow.state!=='string'||typeof flow.nonce!=='string'||typeof flow.verifier!=='string'||!Number.isFinite(flow.expiresAt)||flow.expiresAt<=Date.now()||flow.expiresAt>Date.now()+flowSeconds*1000)throw Error('Invalid flow');
  const params=oauth.validateAuthResponse(google,client,url.searchParams,flow.state);
  const options={[oauth.customFetch]:fetcher,signal:AbortSignal.timeout(15_000)};
  const response=await oauth.authorizationCodeGrantRequest(google,client,oauth.ClientSecretPost(config.clientSecret),params,config.origin+'/api/auth/callback/google',flow.verifier,options);
  const tokens=await oauth.processAuthorizationCodeResponse(google,client,response,{expectedNonce:flow.nonce,requireIdToken:true});
  // The token endpoint uses TLS; additionally verify the JWT signature against
  // Google's JWKS before creating our independent, token-free app session.
  await oauth.validateApplicationLevelSignature(google,response,options);
  const claims=oauth.getValidatedIdTokenClaims(tokens);
  if(!claims)throw Error('Missing identity');
  const now=Date.now(),session:Session={user:await googleUser(claims),issuedAt:now,expiresAt:now+sessionSeconds*1000};
  return redirect(safeReturnTo(flow.returnTo),[clearFlow,cookie(sessionCookieName,await sealCookie(session,config.secret,'session'),sessionSeconds,config.origin)]);
 }catch{
  // Never log authorization codes, provider tokens, secrets, or callback URLs.
  return redirect('/login?error=authentication_failed',[clearFlow]);
 }
}
