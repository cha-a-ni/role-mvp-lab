import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDemo} from './demo.mjs';
import {fitRoleReference} from './role-preference-experiment.mjs';
import {compareRoleWeights,rankRoleOffset,trainRoleOffsetModel} from './role-weight-experiment.mjs';

function sample(id){
 const match=makeDemo(42,id);
 return {matchId:id,match,selectedParticipantId:1,synthetic:false};
}

test('a role absent from training keeps its adjustment at zero',()=>{
 const training=[sample('KR_1'),sample('KR_2')];
 for(const r of training)for(const p of r.match.info.participants)p.teamPosition='TOP';
 const model=trainRoleOffsetModel(training);
 assert.ok(model.adjustments.TOP.some(v=>Math.abs(v)>1e-6));
 for(const role of ['JUNGLE','MIDDLE','BOTTOM','UTILITY'])assert.ok(model.adjustments[role].every(v=>v===0));
});

test('a role adjustment only affects players in that role and only above or below the role median',()=>{
 const {match:reference}=sample('KR_ref'),{match}=sample('KR_eval');
 reference.info.participants.forEach(p=>{p.visionScore=10;});
 match.info.participants.forEach(p=>{p.visionScore=p.teamPosition==='UTILITY'?20:10;});
 const model=trainRoleOffsetModel([sample('KR_1')]);
 model.shared.fill(0);
 for(const delta of Object.values(model.adjustments))delta.fill(0);
 model.adjustments.UTILITY[4]=2;
 model.adjustments.BOTTOM[4]=4;
 const ranking=rankRoleOffset(model,match,fitRoleReference([reference]));
 for(const r of ranking)assert.equal(r.score,match.info.participants.find(p=>p.participantId===r.participantId).teamPosition==='UTILITY'?1:0);
});

test('changing held-out features and labels cannot change learned role adjustments',()=>{
 const training=[sample('KR_1'),sample('KR_2')],holdout=sample('KR_3');
 const before=compareRoleWeights(training,[holdout]).offsetModel;
 holdout.selectedParticipantId=10;
 holdout.match.info.participants[0].visionScore+=1000;
 assert.deepEqual(compareRoleWeights(training,[holdout]).offsetModel,before);
});
