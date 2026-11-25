import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDemo} from './demo.mjs';
import {preparePersonalExperiment,fitPersonalExperiment} from './personal-preference-experiment.mjs';

const example=(matchId,start)=>{const match=makeDemo(42,matchId);match.info.gameStartTimestamp=start;return {matchId,match,selectedParticipantId:1,synthetic:false};};
const override={matchId:'KR_pilot',baseParticipantId:1,selectedParticipantId:10};
function fixture(){
 const rows=[example('KR_pilot',5),example('KR_prior',4),example('KR_exposed',3),example('KR_new',2),example('KR_train',1)];
 return {rows,...preparePersonalExperiment(rows,['KR_pilot'],['KR_prior'],['KR_exposed'],[override],1)};
}

test('blind games omit prior reviews, while corrections replace only the selected training label',()=>{
 const {rows,base,personal,holdout}=fixture();
 assert.deepEqual(holdout.map(r=>r.matchId),['KR_new']);
 assert.deepEqual(base.map(r=>r.matchId),['KR_pilot','KR_exposed','KR_train']);
 assert.deepEqual(base.map(r=>r.selectedParticipantId),[1,1,1]);
 assert.deepEqual(personal.map(r=>r.selectedParticipantId),[10,1,1]);
 assert.throws(()=>preparePersonalExperiment(rows,['KR_pilot'],[],[],[{...override,baseParticipantId:2}],1),/연결/);
});

test('held-out labels are unnecessary for prediction, and held-out features cannot alter either fit',()=>{
 const {base,personal,holdout}=fixture();
 const first=fitPersonalExperiment(base,personal,holdout);
 assert.notDeepEqual(first.baseline.weights,first.personalized.weights);
 const changed=structuredClone(holdout);
 changed[0].selectedParticipantId=9;
 assert.deepEqual(fitPersonalExperiment(base,personal,changed).predictions,first.predictions);
 changed[0].match.info.participants[0].visionScore+=1000;
 const second=fitPersonalExperiment(base,personal,changed);
 assert.deepEqual(second.baseline,first.baseline);
 assert.deepEqual(second.personalized,first.personalized);
 assert.throws(()=>fitPersonalExperiment(base,personal,[base[0]]),/중복/);
});
