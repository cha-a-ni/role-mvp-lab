import {riotKey} from '../../../lib/runtime-env';
export const dynamic='force-dynamic';
const routes:Record<string,{regional:string;platform:string}>={KR:{regional:'asia',platform:'kr'},JP:{regional:'asia',platform:'jp1'},NA:{regional:'americas',platform:'na1'},EUW:{regional:'europe',platform:'euw1'}};
export async function GET(request:Request){
 const url=new URL(request.url),id=(url.searchParams.get('riotId')??'').trim(),region=url.searchParams.get('region')??'KR';
 const rawStart=url.searchParams.get('start')??'0',start=Number(rawStart),count=5;
 if(!/^\d+$/.test(rawStart)||!Number.isSafeInteger(start)||start<0||start>10000)return Response.json({error:'경기 조회 위치가 올바르지 않습니다.'},{status:400});
 if(!routes[region])return Response.json({error:'지원하지 않는 서버입니다.'},{status:400});
 const split=id.lastIndexOf('#');if(split<1 || split===id.length-1 || id.length>100)return Response.json({error:'닉네임#태그 형식으로 입력해 주세요.'},{status:400});
 const key=riotKey();
 if(!key)return Response.json({error:'Riot API 키가 아직 설정되지 않았습니다. 서버 환경변수 RIOT_API_KEY를 설정하면 실제 검색을 사용할 수 있습니다.'},{status:503});
 const {regional}=routes[region];
 async function riot<T=unknown>(path:string):Promise<T>{const res=await fetch('https://'+regional+'.api.riotgames.com'+path,{headers:{'X-Riot-Token':key!},signal:AbortSignal.timeout(12000)});if(!res.ok){const e=new Error(String(res.status)) as Error&{retryAfter?:string};const retry=res.headers.get('Retry-After');if(retry&&/^\d+$/.test(retry))e.retryAfter=retry;throw e;}return await res.json() as T;}
 try {
 const account=await riot<{puuid:string;gameName:string;tagLine:string}>('/riot/account/v1/accounts/by-riot-id/'+encodeURIComponent(id.slice(0,split))+'/'+encodeURIComponent(id.slice(split+1)));
 const ids=await riot<string[]>('/lol/match/v5/matches/by-puuid/'+encodeURIComponent(account.puuid)+`/ids?queue=420&count=${count}&start=${start}`);
 const matches=[];for(const matchId of ids){if(region==='KR' && !matchId.startsWith('KR_'))continue;if(region==='JP' && !matchId.startsWith('JP1_'))continue;if(region==='NA' && !matchId.startsWith('NA1_'))continue;if(region==='EUW' && !matchId.startsWith('EUW1_'))continue;matches.push(await riot('/lol/match/v5/matches/'+encodeURIComponent(matchId)));}
 return Response.json({account:{gameName:account.gameName,tagLine:account.tagLine},matches,pagination:{start,count,nextStart:start+ids.length,hasMore:ids.length===count}},{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){const code=e instanceof Error?e.message:'';const status=code==='404'?404:code==='429'?429:502;const headers:Record<string,string>={'Cache-Control':'private, no-store'};if(status===429)headers['Retry-After']=(e as Error&{retryAfter?:string})?.retryAfter??'60';return Response.json({error:code==='404'?'해당 계정이나 경기 기록을 찾지 못했습니다. 서버와 태그를 확인해 주세요.':code==='403'||code==='401'?'Riot API 키가 만료되었거나 권한이 없습니다.':code==='429'?'Riot 요청 한도에 도달했습니다. 잠시 후 다시 검색해 주세요.':'경기 데이터를 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.'},{status,headers});}
}
