export const roles = ['TOP','JUNGLE','MIDDLE','BOTTOM','UTILITY'] as const;
export type Role = typeof roles[number];
export const roleNames: Record<Role,string> = { TOP:'탑', JUNGLE:'정글', MIDDLE:'미드', BOTTOM:'원딜', UTILITY:'서포터' };
export const categories = ['성장','전투','생존','시야','오브젝트'] as const;
export type Weights = Record<Role,number[]>;
export const defaults: Weights = {TOP:[30,25,15,5,25],JUNGLE:[15,20,15,15,35],MIDDLE:[25,30,15,10,20],BOTTOM:[30,35,25,5,5],UTILITY:[5,25,15,35,20]};
export type Player = {challenges?: {dragonTakedowns?:number;baronTakedowns?:number};objectivesStolen?:number;participantId:number; teamId:number; teamPosition:string; championName:string; riotIdGameName?:string; riotIdTagline?:string; kills:number; deaths:number; assists:number; goldEarned:number; totalDamageDealtToChampions:number; totalDamageTaken?:number; damageSelfMitigated?:number; timeCCingOthers?:number; totalHealsOnTeammates?:number; totalDamageShieldedOnTeammates?:number; totalTimeSpentDead?:number; visionScore:number; wardsPlaced?:number; wardsKilled?:number; totalMinionsKilled:number; neutralMinionsKilled:number; damageDealtToObjectives:number; damageDealtToTurrets?:number; champLevel?:number; win:boolean};
export type Match = {metadata:{matchId:string}; info:{gameDuration:number;gameVersion:string;queueId:number;gameStartTimestamp?:number;participants:Player[]}};
const numericFields=['kills','deaths','assists','goldEarned','totalDamageDealtToChampions','visionScore','totalMinionsKilled','neutralMinionsKilled','damageDealtToObjectives'];
export function validMatch(m:unknown):m is Match {
 const a=m as Match;
 return !!a?.metadata?.matchId && typeof a.metadata.matchId==='string' && typeof a.info?.gameVersion==='string' && Number.isFinite(a.info.queueId) && Number.isFinite(a.info.gameDuration) && a.info.gameDuration>=300 && a.info.gameDuration<=14400 && Array.isArray(a.info.participants) && a.info.participants.length===10 && a.info.participants.every(p=>typeof p.championName==='string' && Number.isFinite(p.participantId) && Number.isFinite(p.teamId) && typeof p.teamPosition==='string' && numericFields.every(k=>Number.isFinite((p as any)[k]) && (p as any)[k]>=0));
}
export function features(p:Player,m:Match):number[] {
 const minutes=m.info.gameDuration/60;
 // Category definitions are intentionally explicit and editable, not learned weights.
 const combat=p.teamPosition==='UTILITY' ? ((p.kills+p.assists)*180+(p.timeCCingOthers??0)*45+(p.totalHealsOnTeammates??0)+(p.totalDamageShieldedOnTeammates??0))/minutes : p.teamPosition==='TOP' ? (p.totalDamageDealtToChampions+(p.damageSelfMitigated??0)*.25+(p.timeCCingOthers??0)*45)/minutes : p.totalDamageDealtToChampions/minutes;
 return [p.goldEarned/minutes,combat,-p.deaths/minutes,p.visionScore/minutes,p.damageDealtToObjectives/minutes];
}
export const formulas=['획득 골드 ÷ 경기 분','기본: 챔피언 피해 ÷ 경기 분. 탑: 피해 경감×0.25 + CC초×45 추가. 서포터: (킬+어시스트)×180 + CC초×45 + 아군 회복·보호막을 경기 분으로 나눔','−데스 ÷ 경기 분 (높을수록 좋음)','시야 점수 ÷ 경기 분','오브젝트 피해 ÷ 경기 분. 처치 관여 전체를 뜻하지 않음'];
export function evaluate(p:Player,m:Match,reference:Match[],weights:Weights){
 const patch=m.info.gameVersion.split('.').slice(0,2).join('.');
 const candidates=reference.filter(r=>r.metadata.matchId!==m.metadata.matchId && r.info.queueId===m.info.queueId && r.info.gameVersion.split('.').slice(0,2).join('.')===patch && Math.abs(r.info.gameDuration-m.info.gameDuration)<=480).flatMap(r=>r.info.participants.filter(q=>q.teamPosition===p.teamPosition).map(q=>({p:q,m:r})));
 const exact=candidates.filter(x=>x.p.championName===p.championName);
 const group=exact.length>=20?exact:candidates.length>=30?candidates:[];
 const values=features(p,m);
 const scores=values.map((v,i)=>{if(!group.length)return null;const all=group.map(x=>features(x.p,x.m)[i]);if(all.every(x=>x===all[0]))return 50;return Math.round(100*(all.filter(x=>x<v).length+.5*all.filter(x=>x===v).length)/all.length);});
 const w=weights[p.teamPosition as Role];const total=w?.reduce((a,b)=>a+b,0)??0;
 return {scores,values,count:group.length,comparison:exact.length>=20?'동일 챔피언':'동일 포지션',total:total && scores.every(x=>x!==null)?Math.round(scores.reduce((s,x,i)=>s+(x??0)*w[i],0)/total*10)/10:null};
}
