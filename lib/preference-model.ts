import type {Match,Player} from './evaluation';
import {validMatch} from './evaluation';
import type {PreferenceRecord} from './preferences';
export type RankingExample=Pick<PreferenceRecord,'matchId'|'synthetic'|'selectedParticipantId'|'match'>;

export const preferenceFeatures=['goldPerMinute','championDamagePerMinute','survival','killParticipation','visionPerMinute','csPerMinute','mitigationPerMinute','allyHealShieldPerMinute','ccPerMinute','objectiveDamagePerMinute'] as const;
export type PreferenceModel={schemaVersion:1;kind:'pairwise-logistic-v1';featureTransform:'within-match-percentile-v1';features:typeof preferenceFeatures;weights:number[];trainingMatches:number;epochs:number;learningRate:number;l2:number;limitations:string[]};
const optional=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)&&x>=0?x:null;
export function rawFeatures(p:Player,m:Match):(number|null)[]{
 const minutes=m.info.gameDuration/60,teamKills=m.info.participants.filter(q=>q.teamId===p.teamId).reduce((s,q)=>s+q.kills,0);
 const heal=optional(p.totalHealsOnTeammates),shield=optional(p.totalDamageShieldedOnTeammates);
 return [p.goldEarned/minutes,p.totalDamageDealtToChampions/minutes,-p.deaths/minutes,teamKills?(p.kills+p.assists)/teamKills:null,p.visionScore/minutes,(p.totalMinionsKilled+p.neutralMinionsKilled)/minutes,optional(p.damageSelfMitigated)===null?null:p.damageSelfMitigated!/minutes,heal!==null&&shield!==null?(heal+shield)/minutes:null,optional(p.timeCCingOthers)===null?null:p.timeCCingOthers!/minutes,p.damageDealtToObjectives/minutes];
}
export function preferenceVectors(match:Match){
 if(!validMatch(match))throw Error('올바른 10인 경기 기록이 필요합니다.');
 const raw=match.info.participants.map(p=>rawFeatures(p,match));
 // Match-local percentiles need no fitted scaler and use no target labels.
 // Unavailable features remain neutral instead of being invented as zero.
 return raw.map(row=>row.map((value,i)=>{
  if(value===null)return .5;
  const observed=raw.map(r=>r[i]).filter((x):x is number=>x!==null);
  return (observed.filter(x=>x<value).length+.5*observed.filter(x=>x===value).length)/observed.length;
 }));
}
export function validateTrainingRecords(records:RankingExample[]){
 if(!records.length)throw Error('실제 경기 선택이 최소 한 개 필요합니다.');
 const ids=new Set<string>();
 for(const r of records){
  if(r.synthetic)throw Error('예시 경기 선택은 학습에 사용할 수 없습니다.');
  if(ids.has(r.matchId))throw Error('같은 경기의 선택이 중복되어 있습니다.');ids.add(r.matchId);
  if(!validMatch(r.match)||r.matchId!==r.match.metadata.matchId||new Set(r.match.info.participants.map(p=>p.participantId)).size!==10||!r.match.info.participants.some(p=>p.participantId===r.selectedParticipantId))throw Error('학습 경기 또는 MVP 선택이 올바르지 않습니다.');
 }
}
const dot=(a:number[],b:number[])=>a.reduce((s,x,i)=>s+x*b[i],0);
type TrainingOptions={epochs?:number;learningRate?:number;l2?:number};
export function fitPreferenceWeights(records:RankingExample[],vectorize:(match:Match)=>number[][],options:TrainingOptions={}){
 const {l2=.02}=options;
 return {...fitLinearPairwise(records,vectorize,preferenceFeatures.map(()=>l2),options),l2};
}
export function fitLinearPairwise(records:RankingExample[],vectorize:(match:Match)=>number[][],penalties:number[],options:Omit<TrainingOptions,'l2'>={}){
 validateTrainingRecords(records);
 const {epochs=800,learningRate=.2}=options;
 if(!Number.isInteger(epochs)||epochs<1||epochs>100000||!Number.isFinite(learningRate)||learningRate<=0||learningRate>10||!penalties.length||penalties.some(x=>!Number.isFinite(x)||x<0))throw Error('학습 설정이 올바르지 않습니다.');
 const differences:number[][]=[];
 for(const r of records){const vectors=vectorize(r.match),winner=r.match.info.participants.findIndex(p=>p.participantId===r.selectedParticipantId);validateVectors(vectors,r.match,penalties.length);vectors.forEach((v,i)=>{if(i!==winner)differences.push(vectors[winner].map((x,j)=>x-v[j]));});}
 const weights=penalties.map(()=>0);
 for(let epoch=0;epoch<epochs;epoch++){
  const gradient=weights.map((w,i)=>penalties[i]*w);
  for(const d of differences){const z=dot(weights,d),error=1/(1+Math.exp(Math.max(-50,Math.min(50,z))));d.forEach((x,j)=>gradient[j]-=error*x/differences.length);}
  weights.forEach((_,j)=>weights[j]-=learningRate*gradient[j]);
 }
 return {weights,trainingMatches:records.length,epochs,learningRate};
}
export function trainPreferenceModel(records:RankingExample[],options:TrainingOptions={}):PreferenceModel{
 return {schemaVersion:1,kind:'pairwise-logistic-v1',featureTransform:'within-match-percentile-v1',features:preferenceFeatures,...fitPreferenceWeights(records,preferenceVectors,options),limitations:['소량의 개인 선택으로 학습한 실험 모델','포지션별 가중치를 아직 별도로 학습하지 않음','기록에 없는 플레이 맥락과 선택 이유 텍스트는 사용하지 않음','점수는 후보 간 상대 순위용이며 확률이나 실력 점수가 아님']};
}
function validateVectors(vectors:number[][],match:Match,width:number=preferenceFeatures.length){
 if(vectors.length!==match.info.participants.length||vectors.some(row=>row.length!==width||row.some(v=>!Number.isFinite(v))))throw Error('선수 지표 벡터가 올바르지 않습니다.');
}
export function rankPreferenceVectors(weights:number[],match:Match,vectors:number[][]){
 validateVectors(vectors,match);
 if(weights.length!==preferenceFeatures.length||!weights.every(Number.isFinite))throw Error('지원하지 않는 모델 가중치입니다.');
 return match.info.participants.map((p,i)=>({participantId:p.participantId,score:dot(weights,vectors[i])})).sort((a,b)=>b.score-a.score||a.participantId-b.participantId);
}
export function rankPreference(model:PreferenceModel,match:Match){
 if(model.kind!=='pairwise-logistic-v1'||model.featureTransform!=='within-match-percentile-v1'||JSON.stringify(model.features)!==JSON.stringify(preferenceFeatures)||model.weights.length!==preferenceFeatures.length||!model.weights.every(Number.isFinite))throw Error('지원하지 않는 모델입니다.');
 return rankPreferenceVectors(model.weights,match,preferenceVectors(match));
}
export function evaluateLeaveOneMatchOut(records:RankingExample[]){
 validateTrainingRecords(records);
 if(records.length<2)return {folds:[],matches:records.length,top1:null,meanSelectedRank:null};
 const folds=records.map((held,index)=>{
  const training=records.filter((_,i)=>i!==index),model=trainPreferenceModel(training),ranking=rankPreference(model,held.match),selectedRank=ranking.findIndex(p=>p.participantId===held.selectedParticipantId)+1;
  return {matchId:held.matchId,trainingMatchIds:training.map(r=>r.matchId),selectedParticipantId:held.selectedParticipantId,predictedParticipantId:ranking[0].participantId,selectedRank,correct:selectedRank===1};
 });
 return {folds,matches:records.length,top1:folds.filter(f=>f.correct).length/records.length,meanSelectedRank:folds.reduce((s,f)=>s+f.selectedRank,0)/folds.length};
}
