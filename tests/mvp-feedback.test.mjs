import test from 'node:test';import assert from 'node:assert/strict';
import {makeDemo} from './demo.mjs';import {predictMvp,activeMvpModel} from './mvp-prediction.mjs';
import {makePreference,parsePreferenceStore,upsertPreference,exportPreferences,feedbackKind} from './preferences.mjs';
import roleArtifact from './role-model-data.mjs';import oldArtifact from './active-model-data.mjs';
import {parseRoleBaselineModel,rankRoleBaseline} from './role-baseline-model.mjs';
import {rankPreference} from './preference-model.mjs';
const match=makeDemo(42,'KR_FEEDBACK');
test('deployed model ranks ten candidates without reference upload or user labels',()=>{const result=predictMvp(match);assert.equal(result.ranking.length,10);assert.equal(new Set(result.ranking.map(r=>r.participantId)).size,10);assert.ok(result.ranking.every(r=>Number.isFinite(r.score)));assert.equal(result.recommendation.participantId,result.ranking[0].participantId);assert.equal(result.recommendation.modelVersion,activeMvpModel.version);assert.equal(activeMvpModel.trainingMatches,55);assert.equal(activeMvpModel.version,'lolps-role-shared-55-v1');});
test('correction stores AI choice, model version and independent personal target after reload',()=>{const {recommendation}=predictMvp(match),chosen=match.info.participants.find(p=>p.participantId!==recommendation.participantId).participantId;const r=makePreference(match,chosen,'교전 기여를 높게 평가',false,recommendation);const reloaded=parsePreferenceStore(JSON.stringify({schemaVersion:1,records:[r]})).records[0];assert.equal(reloaded.recommendation.kind,'learned-ranking');assert.equal(reloaded.recommendation.modelVersion,activeMvpModel.version);assert.equal(reloaded.recommendation.participantId,recommendation.participantId);assert.equal(reloaded.selectedParticipantId,chosen);assert.equal(feedbackKind(reloaded),'correction');assert.deepEqual(predictMvp(match).recommendation,recommendation);});
test('reverting to AI choice replaces the same game and ceases to be a correction',()=>{const {recommendation}=predictMvp(match),first=makePreference(match,match.info.participants.find(p=>p.participantId!==recommendation.participantId).participantId,'',false,recommendation,undefined,'2026-11-02T05:00:00Z');const second=makePreference(match,recommendation.participantId,'다시 확인',false,recommendation,first,'2026-11-02T06:00:00Z');const all=upsertPreference([first],second);assert.equal(all.length,1);assert.equal(feedbackKind(all[0]),'agreement');assert.equal(all[0].createdAt,first.createdAt);assert.notEqual(all[0].updatedAt,first.updatedAt);});
test('legacy baseline and manual records still parse without reclassifying as model feedback',()=>{for(const rec of [null,{kind:'statistical-baseline',participantId:1,score:70}]){const old=makePreference(match,2,'기존 기록',false,rec);const reloaded=parsePreferenceStore(JSON.stringify({schemaVersion:1,records:[old]})).records[0];assert.equal(feedbackKind(reloaded),'manual');assert.equal(reloaded.reason,'기존 기록');}});
test('invalid model provenance or unknown predicted player is rejected without replacing records',()=>{const {recommendation}=predictMvp(match);for(const bad of [{...recommendation,modelVersion:''},{...recommendation,participantId:999},{...recommendation,score:Infinity},{...recommendation,kind:'unknown'}]){assert.throws(()=>makePreference(match,1,'',false,bad));const corrupt={...makePreference(match,1,'',false,recommendation),recommendation:bad};assert.throws(()=>parsePreferenceStore(JSON.stringify({schemaVersion:1,records:[corrupt]})));}});
test('practice corrections are excluded from exports and stored snapshots contain no credentials',()=>{const {recommendation}=predictMvp(match),raw=structuredClone(match);raw.info.participants[0].puuid='private';raw.info.participants[0].apiKey='secret';const r=makePreference(raw,1,'',true,recommendation);assert.equal(exportPreferences([r]).records.length,0);assert.ok(!JSON.stringify(r).includes('private'));assert.ok(!JSON.stringify(r).includes('secret'));});

test('same raw vision score has the expected historical percentile for each role',()=>{
 const model=parseRoleBaselineModel(structuredClone(roleArtifact)),game=structuredClone(match);
 game.info.gameDuration=600;
 model.weights.fill(0);model.weights[4]=1;
 for(const role of Object.keys(model.reference))model.reference[role][4]=role==='UTILITY'?[10,20,30,40]:[0,5,10,15];
 const support=game.info.participants.find(p=>p.teamPosition==='UTILITY'),carry=game.info.participants.find(p=>p.teamPosition==='BOTTOM');
 support.visionScore=200;carry.visionScore=200;
 const ranked=rankRoleBaseline(model,game);
 assert.equal(ranked.find(r=>r.participantId===support.participantId).score,.375);
 assert.equal(ranked.find(r=>r.participantId===carry.participantId).score,1);
});

test('another player changing vision does not change the fixed-reference score of this player',()=>{
 const before=predictMvp(match),changed=structuredClone(match);
 changed.info.participants[1].visionScore+=100000;
 const ownId=match.info.participants[0].participantId;
 assert.equal(predictMvp(changed).ranking.find(p=>p.participantId===ownId).score,before.ranking.find(p=>p.participantId===ownId).score);
});

test('rollback reproduces the old model and prior feedback retains its original model version',()=>{
 const legacy=predictMvp(match,'lolps-base-15-v1');
 assert.deepEqual(legacy.ranking,rankPreference(oldArtifact,match));
 const saved=makePreference(match,1,'기존 선택',false,legacy.recommendation);
 const reloaded=parsePreferenceStore(JSON.stringify({schemaVersion:1,records:[saved]})).records[0];
 predictMvp(match);
 assert.equal(reloaded.recommendation.modelVersion,'lolps-base-15-v1');
 assert.equal(saved.recommendation.modelVersion,'lolps-base-15-v1');
 assert.throws(()=>predictMvp(match,'unknown-version'));
});

test('a mismatched reference version, missing role or non-finite model is rejected',()=>{
 for(const mutate of [
  m=>m.referenceVersion='wrong-reference',
  m=>delete m.reference.UTILITY,
  m=>m.weights[0]=Infinity,
  m=>m.reference.TOP[0][0]=NaN,
 ]){const model=structuredClone(roleArtifact);mutate(model);assert.throws(()=>parseRoleBaselineModel(model));}
});
