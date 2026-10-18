import {riotKey} from '../../../lib/runtime-env';
import {summarizeTimeline} from '../../../lib/timeline';
export const dynamic='force-dynamic';
const regional:Record<string,string>={KR:'asia',JP1:'asia',NA1:'americas',EUW1:'europe'};
export async function GET(request:Request){
 const id=new URL(request.url).searchParams.get('matchId')??'';
 const parsed=/^(KR|JP1|NA1|EUW1)_\d{1,20}$/.exec(id);
 if(!parsed)return Response.json({error:'지원하는 서버의 올바른 경기 ID가 필요합니다.'},{status:400});
 const key=riotKey();
 if(!key)return Response.json({error:'Riot API 키를 설정해 주세요.'},{status:503});
 try{
  const response=await fetch(`https://${regional[parsed[1]]}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(id)}/timeline`,{headers:{'X-Riot-Token':key},signal:AbortSignal.timeout(15000)});
  if(!response.ok)return Response.json({error:response.status===429?'조회 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.':response.status===404?'이 경기의 타임라인을 찾지 못했습니다.':response.status===401||response.status===403?'Riot API 키가 만료되었거나 권한이 없습니다.':'성장 기록을 가져오지 못했습니다.'},{status:response.status===429?429:response.status===404?404:502});
  const data=await response.json() as {metadata?:{matchId?:string}};
  if(data.metadata?.matchId!==id)throw Error('Timeline match mismatch');
  return Response.json({matchId:id,...summarizeTimeline(data)},{headers:{'Cache-Control':'private, no-store'}});
 }catch{return Response.json({error:'성장 기록을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.'},{status:502});}
}
