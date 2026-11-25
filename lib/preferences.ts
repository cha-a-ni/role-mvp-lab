import {validMatch} from './evaluation';
import type {Match,Player} from './evaluation';

export const preferenceStorageKey='role-mvp-preferences-v1';
export type BaselineRecommendation={kind:'statistical-baseline';participantId:number;score:number}|null;
export type MvpRecommendation=BaselineRecommendation|{kind:'learned-ranking';participantId:number;score:number;modelVersion:string};
export type PreferenceRecord={schemaVersion:1;target:'role-performance-mvp';matchId:string;synthetic:boolean;selectedParticipantId:number;reason:string;createdAt:string;updatedAt:string;recommendation:MvpRecommendation;match:Match;userId?:string};
export type PreferenceStore={schemaVersion:1;records:PreferenceRecord[]};

function validRecommendation(value:unknown,match:Match):value is MvpRecommendation{
 if(value===null||value===undefined)return true; // Legacy exports may omit it.
 const r=value as Exclude<MvpRecommendation,null>;
 return (r.kind==='statistical-baseline'||r.kind==='learned-ranking'&&typeof r.modelVersion==='string'&&r.modelVersion.length>0&&r.modelVersion.length<=100)&&Number.isFinite(r.score)&&match.info.participants.some(p=>p.participantId===r.participantId);
}
export function feedbackKind(record:PreferenceRecord){
 return record.recommendation?.kind==='learned-ranking'?(record.selectedParticipantId===record.recommendation.participantId?'agreement':'correction'):'manual';
}

function participantSnapshot(p:Player):Player{
 // Keep only modeling/display fields. Do not persist the raw API response,
 // account PUUIDs, or any server credentials in the browser dataset.
 return {participantId:p.participantId,teamId:p.teamId,teamPosition:p.teamPosition,championName:p.championName,riotIdGameName:p.riotIdGameName,riotIdTagline:p.riotIdTagline,kills:p.kills,deaths:p.deaths,assists:p.assists,goldEarned:p.goldEarned,totalDamageDealtToChampions:p.totalDamageDealtToChampions,totalDamageTaken:p.totalDamageTaken,damageSelfMitigated:p.damageSelfMitigated,timeCCingOthers:p.timeCCingOthers,totalHealsOnTeammates:p.totalHealsOnTeammates,totalDamageShieldedOnTeammates:p.totalDamageShieldedOnTeammates,totalTimeSpentDead:p.totalTimeSpentDead,visionScore:p.visionScore,wardsPlaced:p.wardsPlaced,wardsKilled:p.wardsKilled,totalMinionsKilled:p.totalMinionsKilled,neutralMinionsKilled:p.neutralMinionsKilled,damageDealtToObjectives:p.damageDealtToObjectives,damageDealtToTurrets:p.damageDealtToTurrets,champLevel:p.champLevel,win:p.win,objectivesStolen:p.objectivesStolen,challenges:p.challenges?{dragonTakedowns:p.challenges.dragonTakedowns,baronTakedowns:p.challenges.baronTakedowns}:undefined};
}
export function makePreference(match:Match,selectedParticipantId:number,reason:string,synthetic:boolean,recommendation:MvpRecommendation,previous?:PreferenceRecord,now=new Date().toISOString(),userId?:string):PreferenceRecord{
 if(!validMatch(match))throw Error('저장할 경기 기록이 올바르지 않습니다.');
 if(!match.info.participants.some(p=>p.participantId===selectedParticipantId))throw Error('이 경기의 MVP를 한 명 선택해 주세요.');
 if(reason.length>1000)throw Error('선택 이유는 1,000자 이하로 입력해 주세요.');
 if(!validRecommendation(recommendation,match))throw Error('모델의 MVP 선정 기록이 올바르지 않습니다.');
 const snapshot:Match={metadata:{matchId:match.metadata.matchId},info:{gameDuration:match.info.gameDuration,gameVersion:match.info.gameVersion,queueId:match.info.queueId,gameStartTimestamp:match.info.gameStartTimestamp,participants:match.info.participants.map(participantSnapshot)}};
 const same=previous?.matchId===match.metadata.matchId&&previous.synthetic===synthetic;
 const cleanRecommendation:MvpRecommendation=recommendation?recommendation.kind==='learned-ranking'?{kind:'learned-ranking',participantId:recommendation.participantId,score:recommendation.score,modelVersion:recommendation.modelVersion}:{kind:'statistical-baseline',participantId:recommendation.participantId,score:recommendation.score}:null;
 const owner=userId??(same?previous.userId:undefined);
 if(owner!==undefined&&(typeof owner!=='string'||!owner.length||owner.length>100))throw Error('사용자 ID가 올바르지 않습니다.');
 return {schemaVersion:1,target:'role-performance-mvp',matchId:match.metadata.matchId,synthetic,selectedParticipantId,reason:reason.trim(),createdAt:same?previous.createdAt:now,updatedAt:now,recommendation:cleanRecommendation,match:snapshot,...(owner?{userId:owner}:{})};
}
export function upsertPreference(records:PreferenceRecord[],record:PreferenceRecord){
 return [...records.filter(r=>!(r.matchId===record.matchId&&r.synthetic===record.synthetic&&(!r.userId||r.userId===record.userId))),record].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
}
export function parsePreferenceStore(raw:string|null):PreferenceStore{
 if(raw===null)return {schemaVersion:1,records:[]};
 const data=JSON.parse(raw) as PreferenceStore;
 if(data?.schemaVersion!==1||!Array.isArray(data.records)||!data.records.every(r=>r?.schemaVersion===1&&r.target==='role-performance-mvp'&&typeof r.matchId==='string'&&typeof r.synthetic==='boolean'&&typeof r.reason==='string'&&r.reason.length<=1000&&typeof r.createdAt==='string'&&Number.isFinite(Date.parse(r.createdAt))&&typeof r.updatedAt==='string'&&Number.isFinite(Date.parse(r.updatedAt))&&validMatch(r.match)&&r.match.metadata.matchId===r.matchId&&r.match.info.participants.some(p=>p.participantId===r.selectedParticipantId)&&validRecommendation(r.recommendation,r.match)))throw Error('저장된 선택 기록을 읽지 못했습니다. 기존 기록은 덮어쓰지 않았습니다.');
 if(data.records.some(r=>r.userId!==undefined&&(typeof r.userId!=='string'||!r.userId.length||r.userId.length>100)))throw Error('선택 기록의 사용자 ID가 올바르지 않습니다.');
 return data;
}
export function exportPreferences(records:PreferenceRecord[]){
 return {schemaVersion:1,target:'role-performance-mvp',exportedAt:new Date().toISOString(),featureSchema:'match-summary-v1',records:records.filter(r=>!r.synthetic)};
}
