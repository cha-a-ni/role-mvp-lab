import {fitPreferenceWeights,rankPreferenceVectors,validateTrainingRecords} from './preference-model';
import type {RankingExample} from './preference-model';
import {fitRoleReference,rolePreferenceVectors} from './role-preference-experiment';

type Override={matchId:string;baseParticipantId:number;selectedParticipantId:number};

export function preparePersonalExperiment(records:RankingExample[],originalIds:string[],previousHoldoutIds:string[],exposedIds:string[],overrides:Override[],holdoutSize=10){
 validateTrainingRecords(records);
 const byId=new Map(records.map(r=>[r.matchId,r]));
 const original=new Set(originalIds),previous=new Set(previousHoldoutIds),exposed=new Set(exposedIds);
 if([...original,...previous,...exposed].some(id=>!byId.has(id)))throw Error('분할에 알 수 없는 경기 ID가 있습니다.');
 const corrections=new Map<string,number>();
 for(const o of overrides){
  const r=byId.get(o.matchId);
  if(!r||!original.has(o.matchId)||previous.has(o.matchId)||corrections.has(o.matchId)||r.selectedParticipantId!==o.baseParticipantId||o.baseParticipantId===o.selectedParticipantId||!r.match.info.participants.some(p=>p.participantId===o.selectedParticipantId))throw Error('개인 수정 라벨을 원본 경기와 연결하지 못했습니다.');
  corrections.set(o.matchId,o.selectedParticipantId);
 }
 if(!corrections.size)throw Error('확정된 개인 수정 기록이 필요합니다.');
 const candidates=records.filter(r=>!original.has(r.matchId)&&!previous.has(r.matchId)&&!exposed.has(r.matchId));
 if(!Number.isSafeInteger(holdoutSize)||holdoutSize<1||candidates.length<holdoutSize)throw Error('블라인드 검증에 사용할 경기가 부족합니다.');
 const holdout=[...candidates].sort((a,b)=>(b.match.info.gameStartTimestamp??0)-(a.match.info.gameStartTimestamp??0)||a.matchId.localeCompare(b.matchId)).slice(0,holdoutSize);
 const held=new Set(holdout.map(r=>r.matchId));
 const base=records.filter(r=>!held.has(r.matchId)&&!previous.has(r.matchId));
 const personal=base.map(r=>({...r,selectedParticipantId:corrections.get(r.matchId)??r.selectedParticipantId}));
 return {base,personal,holdout};
}

export function fitPersonalExperiment(base:RankingExample[],personal:RankingExample[],holdout:RankingExample[]){
 validateTrainingRecords([...base,...holdout]);
 validateTrainingRecords(personal);
 if(base.length!==personal.length||base.some((r,i)=>r.matchId!==personal[i].matchId||r.match!==personal[i].match))throw Error('두 모델의 학습 경기는 동일해야 합니다.');
 const matches=base.map(r=>r.match),reference=fitRoleReference(matches);
 const trainingVectors=new Map(matches.map(match=>[match.metadata.matchId,rolePreferenceVectors(match,fitRoleReference(matches,match.metadata.matchId))]));
 const vectorize=(match:RankingExample['match'])=>trainingVectors.get(match.metadata.matchId)!;
 const baseline=fitPreferenceWeights(base,vectorize);
 const personalized=fitPreferenceWeights(personal,vectorize);
 const predictions=holdout.map((r,index)=>{
  const vectors=rolePreferenceVectors(r.match,reference);
  return {game:index+1,matchId:r.matchId,
   baseline:rankPreferenceVectors(baseline.weights,r.match,vectors).map(x=>x.participantId),
   personalized:rankPreferenceVectors(personalized.weights,r.match,vectors).map(x=>x.participantId)};
 });
 return {baseline,personalized,predictions};
}
