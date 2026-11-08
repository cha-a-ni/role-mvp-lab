import {roles} from './evaluation';
import type {Match,Role} from './evaluation';
import {fitLinearPairwise,preferenceFeatures} from './preference-model';
import type {RankingExample} from './preference-model';
import {compareRoleModels,fitRoleReference,rolePreferenceVectors} from './role-preference-experiment';

type RoleReference=ReturnType<typeof fitRoleReference>;
const width=preferenceFeatures.length;
// Fixed before looking at results: penalize each role's departure more strongly.
export const sharedL2=.02, adjustmentL2=.2;

function jointVectors(match:Match,reference:RoleReference){
 return rolePreferenceVectors(match,reference).map((row,i)=>{
  const centered=row.map(v=>v-.5),role=match.info.participants[i].teamPosition;
  return [...centered,...roles.flatMap(r=>r===role?centered:Array<number>(width).fill(0))];
 });
}

export function trainRoleOffsetModel(training:RankingExample[]){
 const matches=training.map(r=>r.match);
 const fit=fitLinearPairwise(training,match=>jointVectors(match,fitRoleReference(matches,match.metadata.matchId)),[
  ...Array<number>(width).fill(sharedL2),...Array<number>(width*roles.length).fill(adjustmentL2),
 ]);
 const {weights,...config}=fit;
 const adjustments=Object.fromEntries(roles.map((r,i)=>[r,weights.slice(width*(i+1),width*(i+2))])) as Record<Role,number[]>;
 return {kind:'pairwise-shared-role-offsets-v1' as const,features:preferenceFeatures,...config,sharedL2,adjustmentL2,shared:weights.slice(0,width),adjustments};
}

export function rankRoleOffset(model:ReturnType<typeof trainRoleOffsetModel>,match:Match,reference:RoleReference){
 const vectors=rolePreferenceVectors(match,reference);
 return match.info.participants.map((p,i)=>{
  const role=roles.find(r=>r===p.teamPosition);
  const delta=role?model.adjustments[role]:undefined;
  const score=vectors[i].reduce((sum,v,j)=>sum+(model.shared[j]+(delta?.[j]??0))*(v-.5),0);
  return {participantId:p.participantId,score};
 }).sort((a,b)=>b.score-a.score||a.participantId-b.participantId);
}

export function compareRoleWeights(training:RankingExample[],holdout:RankingExample[]){
 const base=compareRoleModels(training,holdout);
 const offsetModel=trainRoleOffsetModel(training);
 const rows=holdout.map((r,i)=>{
  const offset=rankRoleOffset(offsetModel,r.match,base.reference);
  const previous=base.rows[i];
  const roleOf=(id:number)=>r.match.info.participants.find(p=>p.participantId===id)!.teamPosition;
  return {matchId:r.matchId,label:r.selectedParticipantId,within:previous.withinWinner,role:previous.roleWinner,offset:offset[0].participantId,
   labelRole:roleOf(r.selectedParticipantId),withinRole:roleOf(previous.withinWinner),sharedRole:roleOf(previous.roleWinner),offsetRole:roleOf(offset[0].participantId),
   withinRank:previous.withinLabelRank,roleRank:previous.roleLabelRank,offsetRank:offset.findIndex(p=>p.participantId===r.selectedParticipantId)+1};
 });
 return {offsetModel,rows};
}
