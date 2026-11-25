import type {Match} from './evaluation';
import type {RoleBaselineModel} from './role-baseline-model';
import type {PreferenceRecord} from './preferences';
import {parsePreferenceStore} from './preferences';
import {preferenceFeatures,validateTrainingRecords} from './preference-model';
import {rolePreferenceVectors} from './role-preference-experiment';

export type TrainingSource={matchId:string;selectedParticipantId:number;updatedAt:string};
export type BrowserPersonalModel={
 schemaVersion:1;kind:'personal-pairwise-offset-v1';version:string;userId:string;
 baseModelVersion:string;referenceVersion:string;trainedAt:string;
 offsets:number[];trainingMatches:number;trainingPairs:number;epochs:number;learningRate:number;l2:number;
 sources:TrainingSource[];
};
export function ownedPreferences(records:PreferenceRecord[],userId:string){
 // Unowned v1 records belong to this browser's existing workspace. Do not
 // rewrite them on read; new saves and backups include the workspace ID.
 return records.filter(r=>!r.userId||r.userId===userId).map(r=>({...r,userId}));
}
export function personalTrainingRecords(records:PreferenceRecord[],userId:string){
 const validated=parsePreferenceStore(JSON.stringify({schemaVersion:1,records})).records;
 const own=ownedPreferences(validated,userId).filter(r=>!r.synthetic);
 const unique=new Map<string,PreferenceRecord>();
 for(const r of own){
  const old=unique.get(r.matchId);
  if(!old||r.updatedAt>old.updatedAt||r.updatedAt===old.updatedAt)unique.set(r.matchId,r);
 }
 return [...unique.values()].sort((a,b)=>a.matchId.localeCompare(b.matchId));
}
export function personalModelCompatible(model:BrowserPersonalModel,base:RoleBaselineModel){
 return model.baseModelVersion===base.version&&model.referenceVersion===base.referenceVersion;
}
export function personalWeights(model:BrowserPersonalModel,base:RoleBaselineModel){
 if(!personalModelCompatible(model,base))throw Error('기본 모델이 바뀌었습니다. 내 선택을 다시 반영해 주세요.');
 return base.weights.map((w,i)=>w+model.offsets[i]);
}
export function recordWasTrained(record:PreferenceRecord,model:BrowserPersonalModel|null){
 return !record.synthetic&&!!model&&(!record.userId||record.userId===model.userId)&&model.sources.some(s=>s.matchId===record.matchId&&s.selectedParticipantId===record.selectedParticipantId&&s.updatedAt===record.updatedAt);
}
export function parseBrowserPersonalModel(input:unknown):BrowserPersonalModel{
 const m=input as BrowserPersonalModel;
 const fail=()=>{throw Error('저장한 개인 모델을 읽지 못했습니다. 기존 모델은 덮어쓰지 않았습니다.');};
 if(!m||m.schemaVersion!==1||m.kind!=='personal-pairwise-offset-v1')return fail();
 for(const s of [m.version,m.userId,m.baseModelVersion,m.referenceVersion])if(typeof s!=='string'||!s.length||s.length>100)return fail();
 if(!Number.isFinite(Date.parse(m.trainedAt))||!Array.isArray(m.offsets)||m.offsets.length!==preferenceFeatures.length||!m.offsets.every(Number.isFinite))return fail();
 if(!Array.isArray(m.sources)||!m.sources.length||m.sources.some(s=>!s||typeof s.matchId!=='string')||new Set(m.sources.map(s=>s.matchId)).size!==m.sources.length||m.trainingMatches!==m.sources.length||m.trainingPairs!==m.trainingMatches*9)return fail();
 if(m.sources.some(s=>!s||typeof s.matchId!=='string'||!s.matchId||!Number.isInteger(s.selectedParticipantId)||s.selectedParticipantId<1||s.selectedParticipantId>10||!Number.isFinite(Date.parse(s.updatedAt))))return fail();
 if(!Number.isInteger(m.epochs)||m.epochs<1||m.epochs>10000||!Number.isFinite(m.learningRate)||m.learningRate<=0||m.learningRate>1||!Number.isFinite(m.l2)||m.l2<=0)return fail();
 return m;
}

export function trainBrowserPersonalModel(base:RoleBaselineModel,records:PreferenceRecord[],userId:string,version:string,now=new Date().toISOString()):BrowserPersonalModel{
 const selected=personalTrainingRecords(records,userId);
 validateTrainingRecords(selected);
 const differences:number[][]=[];
 for(const r of selected){
  const vectors=rolePreferenceVectors(r.match,base.reference);
  const winner=r.match.info.participants.findIndex(p=>p.participantId===r.selectedParticipantId);
  vectors.forEach((v,i)=>{if(i!==winner)differences.push(vectors[winner].map((x,j)=>x-v[j]));});
 }
 // Refit offsets from zero against a fixed base, not from the previous personal
 // model. Editing/retraining a record must never count it a second time.
 const offsets=base.weights.map(()=>0),epochs=400,learningRate=.2,l2=.2;
 for(let epoch=0;epoch<epochs;epoch++){
  const gradient=offsets.map(d=>l2*d);
  for(const d of differences){
   const z=d.reduce((sum,x,i)=>sum+x*(base.weights[i]+offsets[i]),0);
   const error=1/(1+Math.exp(Math.max(-50,Math.min(50,z))));
   d.forEach((x,i)=>gradient[i]-=error*x/differences.length);
  }
  offsets.forEach((_,i)=>offsets[i]-=learningRate*gradient[i]);
 }
 return parseBrowserPersonalModel({
  schemaVersion:1,kind:'personal-pairwise-offset-v1',version,userId,
  baseModelVersion:base.version,referenceVersion:base.referenceVersion,trainedAt:now,
  offsets,trainingMatches:selected.length,trainingPairs:differences.length,epochs,learningRate,l2,
  sources:selected.map(r=>({matchId:r.matchId,selectedParticipantId:r.selectedParticipantId,updatedAt:r.updatedAt})),
 });
}
