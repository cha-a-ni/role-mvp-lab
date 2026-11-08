import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDemo} from './demo.mjs';
import {fitRoleReference,rolePreferenceVectors,splitRoleExperiment,compareRoleModels} from './role-preference-experiment.mjs';

function sample(id,time){
 const match=makeDemo(42,id);
 match.info.gameStartTimestamp=time;
 return {matchId:id,match,selectedParticipantId:1,synthetic:false};
}

test('same-role references ignore other positions and omit the entire target match',()=>{
 const {match:ref}=sample('KR_ref',1),{match:target}=sample('KR_target',2);
 ref.info.participants.forEach(p=>{p.visionScore=p.teamPosition==='UTILITY'?10:100;});
 const support=target.info.participants.findIndex(p=>p.teamPosition==='UTILITY');
 target.info.participants[support].visionScore=20;
 const withoutTarget=fitRoleReference([ref,target],target.metadata.matchId);
 assert.deepEqual(withoutTarget,fitRoleReference([ref]));
 assert.equal(rolePreferenceVectors(target,withoutTarget)[support][4],1);
 assert.equal(rolePreferenceVectors(target,fitRoleReference([]))[support][4],.5);
 target.info.participants[support].teamPosition='';
 assert.ok(rolePreferenceVectors(target,withoutTarget)[support].every(v=>v===.5));
});

test('holdout contains only additional games and is stable when input order changes',()=>{
 const records=[sample('KR_original',4),sample('KR_new1',3),sample('KR_new2',2),sample('KR_new3',1)];
 const split=splitRoleExperiment(records,['KR_original'],2);
 assert.deepEqual(split.holdout.map(r=>r.matchId),['KR_new1','KR_new2']);
 assert.deepEqual(split.training.map(r=>r.matchId),['KR_original','KR_new3']);
 assert.deepEqual(split.holdout,splitRoleExperiment([...records].reverse(),['KR_original'],2).holdout);
});

test('holdout records do not affect fitted weights or reference distributions',()=>{
 const training=[sample('KR_train1',1),sample('KR_train2',2)],held=sample('KR_held',3);
 const first=compareRoleModels(training,[held]);
 const changed=structuredClone(held);
 changed.selectedParticipantId=10;
 changed.match.info.participants[0].goldEarned+=100000;
 const second=compareRoleModels(training,[changed]);
 assert.deepEqual(first.withinModel,second.withinModel);
 assert.deepEqual(first.roleModel,second.roleModel);
 assert.deepEqual(first.reference,second.reference);
 assert.throws(()=>compareRoleModels(training,[training[0]]),/중복/);
});
