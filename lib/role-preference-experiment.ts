import {roles,validMatch} from './evaluation';
import type {Match,Role} from './evaluation';
import {fitPreferenceWeights,preferenceFeatures,preferenceVectors,rankPreferenceVectors,rawFeatures,validateTrainingRecords} from './preference-model';
import type {RankingExample} from './preference-model';

const isRole=(role:string):role is Role=>roles.some(r=>r===role);
type RoleReference=Record<Role,number[][]>;

export function fitRoleReference(matches:Match[],excludedId?:string):RoleReference{
 const reference=Object.fromEntries(roles.map(role=>[role,preferenceFeatures.map(()=>[] as number[])])) as RoleReference;
 for(const match of matches){
  if(match.metadata.matchId===excludedId)continue;
  if(!validMatch(match))throw Error('역할별 기준에 올바른 10인 경기 기록이 필요합니다.');
  for(const player of match.info.participants){
   const role=player.teamPosition;
   if(!isRole(role))continue;
   rawFeatures(player,match).forEach((value,i)=>{if(value!==null)reference[role][i].push(value);});
  }
 }
 return reference;
}

export function rolePreferenceVectors(match:Match,reference:RoleReference){
 if(!validMatch(match))throw Error('올바른 10인 경기 기록이 필요합니다.');
 return match.info.participants.map(player=>{
  const role=player.teamPosition;
  if(!isRole(role))return preferenceFeatures.map(()=>.5);
  return rawFeatures(player,match).map((value,i)=>{
   const observed=reference[role][i];
   if(value===null||!observed.length)return .5;
   return observed.reduce((count,v)=>count+(v<value ? 1 : v===value ? .5 : 0),0)/observed.length;
  });
 });
}

export function splitRoleExperiment(records:RankingExample[],originalIds:string[],holdoutSize=10){
 validateTrainingRecords(records);
 const original=new Set(originalIds),all=new Set(records.map(r=>r.matchId));
 if(original.size!==originalIds.length||originalIds.some(id=>!all.has(id)))throw Error('기존 모델 학습 경기 ID를 확인할 수 없습니다.');
 const additional=records.filter(r=>!original.has(r.matchId));
 if(!Number.isInteger(holdoutSize)||holdoutSize<1||additional.length<=holdoutSize)throw Error('학습과 검증을 분리할 추가 경기가 부족합니다.');
 // Choose the most recent additional matches without reading their labels.
 const holdout=[...additional].sort((a,b)=>(b.match.info.gameStartTimestamp??0)-(a.match.info.gameStartTimestamp??0)||a.matchId.localeCompare(b.matchId)).slice(0,holdoutSize);
 const heldIds=new Set(holdout.map(r=>r.matchId));
 return {training:records.filter(r=>!heldIds.has(r.matchId)),holdout};
}

export function compareRoleModels(training:RankingExample[],holdout:RankingExample[]){
 validateTrainingRecords([...training,...holdout]); // Reject any overlap by match ID.
 if(!holdout.length)throw Error('검증 경기 기록이 필요합니다.');
 const trainingMatches=training.map(r=>r.match);
 const reference=fitRoleReference(trainingMatches);
 const withinModel=fitPreferenceWeights(training,preferenceVectors);
 const roleModel=fitPreferenceWeights(training,match=>rolePreferenceVectors(match,fitRoleReference(trainingMatches,match.metadata.matchId)));
 const rows=holdout.map(({matchId,match,selectedParticipantId})=>{
  const withinVectors=preferenceVectors(match),roleVectors=rolePreferenceVectors(match,reference);
  const within=rankPreferenceVectors(withinModel.weights,match,withinVectors);
  const role=rankPreferenceVectors(roleModel.weights,match,roleVectors);
  const withinWinner=within[0].participantId,roleWinner=role[0].participantId;
  const a=match.info.participants.findIndex(p=>p.participantId===withinWinner);
  const b=match.info.participants.findIndex(p=>p.participantId===roleWinner);
  const contributions=(vectors:number[][],weights:number[])=>preferenceFeatures.map((feature,i)=>({
   feature,previousWinnerPercentile:vectors[a][i],newWinnerPercentile:vectors[b][i],
   weight:weights[i],scoreDifference:(vectors[b][i]-vectors[a][i])*weights[i],
  })).sort((x,y)=>Math.abs(y.scoreDifference)-Math.abs(x.scoreDifference));
  return {matchId,selectedParticipantId,withinWinner,roleWinner,within,role,
   withinLabelRank:within.findIndex(r=>r.participantId===selectedParticipantId)+1,
   roleLabelRank:role.findIndex(r=>r.participantId===selectedParticipantId)+1,
   changed:withinWinner!==roleWinner,
   withinContributions:contributions(withinVectors,withinModel.weights),
   roleContributions:contributions(roleVectors,roleModel.weights),
  };
 });
 const stats=(ranks:number[])=>({top1:ranks.filter(n=>n===1).length,top3:ranks.filter(n=>n<=3).length,meanLabelRank:ranks.reduce((a,b)=>a+b,0)/ranks.length});
 return {withinModel,roleModel,reference,rows,withinStats:stats(rows.map(r=>r.withinLabelRank)),roleStats:stats(rows.map(r=>r.roleLabelRank))};
}
