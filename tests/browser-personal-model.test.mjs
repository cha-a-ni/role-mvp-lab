import test from 'node:test';import assert from 'node:assert/strict';
import {makeDemo} from './demo.mjs';
import artifact from './role-model-data.mjs';
import {parseRoleBaselineModel,rankRoleBaseline} from './role-baseline-model.mjs';
import {makePreference,upsertPreference,preferenceStorageKey} from './preferences.mjs';
import {personalTrainingRecords,trainBrowserPersonalModel,personalWeights,recordWasTrained,parseBrowserPersonalModel} from './browser-personal-model.mjs';
import {loadWorkspace,saveWorkspace,parseWorkspace,exportWorkspace,workspaceKey} from './browser-workspace.mjs';
const owner='local-test-user',date='2026-11-25T10:00:00Z';
function fixture(){
 const base=parseRoleBaselineModel(structuredClone(artifact)),match=makeDemo(42,'KR_TRAIN_FIXTURE');
 base.weights.fill(0);match.info.gameDuration=600;
 for(const cols of Object.values(base.reference)){cols.forEach((_,i)=>cols[i]=[0,1000000]);cols[0]=[100,200,300];}
 for(const p of match.info.participants){p.goldEarned=p.participantId===2?10000:1000;p.kills=1;p.assists=1;p.deaths=1;p.visionScore=10;p.totalDamageDealtToChampions=1000;p.totalMinionsKilled=10;p.neutralMinionsKilled=0;p.damageDealtToObjectives=100;p.damageSelfMitigated=100;p.timeCCingOthers=10;p.totalHealsOnTeammates=0;p.totalDamageShieldedOnTeammates=0;}
 const record=makePreference(match,2,'',false,null,undefined,date,owner);
 return {base,match,record};
}
class MemoryStorage{data=new Map();fail=false;getItem(k){return this.data.get(k)??null;}setItem(k,v){if(this.fail)throw Error('quota');this.data.set(k,v);}}

test('learning changes predictions for another match without memorizing the saved match ID',()=>{
 const {base,match,record}=fixture(),before=structuredClone(base);
 const model=trainBrowserPersonalModel(base,[record],owner,'personal-test',date);
 const unseen=structuredClone(match);unseen.metadata.matchId='KR_UNSEEN_FIXTURE';
 assert.equal(rankRoleBaseline(base,unseen)[0].participantId,1);
 assert.equal(rankRoleBaseline({...base,weights:personalWeights(model,base)},unseen)[0].participantId,2);
 assert.ok(model.offsets.some(v=>v!==0));assert.deepEqual(base,before);
});

test('practice and foreign owners are excluded while unowned legacy records remain usable',()=>{
 const {record}=fixture(),legacy={...record,matchId:'KR_LEGACY',match:structuredClone(record.match)};delete legacy.userId;legacy.match.metadata.matchId=legacy.matchId;
 const rows=personalTrainingRecords([record,{...record,userId:'other'},{...record,synthetic:true},legacy],owner);
 assert.equal(rows.length,2);assert.ok(rows.every(r=>r.userId===owner&&!r.synthetic));
});

test('latest selection replaces the old target and repeated training does not accumulate offsets',()=>{
 const {base,record}=fixture();
 const edited={...record,selectedParticipantId:3,updatedAt:'2026-11-25T11:00:00Z'};
 const first=trainBrowserPersonalModel(base,[record,edited],owner,'personal-test',date);
 const second=trainBrowserPersonalModel(base,[edited],owner,'personal-next',date);
 assert.deepEqual(first.offsets,second.offsets);assert.equal(first.trainingMatches,1);assert.equal(first.trainingPairs,9);
 assert.equal(recordWasTrained(edited,first),true);assert.equal(recordWasTrained(record,first),false);
 assert.equal(recordWasTrained({...edited,synthetic:true},first),false);
});

test('upserting one owner does not remove another owner selection for the same game',()=>{
 const {record}=fixture(),foreign={...record,userId:'other'};
 const updated=upsertPreference([foreign,{...record,selectedParticipantId:3}],record);
 assert.equal(updated.length,2);assert.ok(updated.includes(foreign));
});

test('workspace, model and backup persist together without exposing practice records',()=>{
 const {base,record}=fixture(),storage=new MemoryStorage();
 const workspace=loadWorkspace(storage,()=>owner,date);
 storage.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:[record,{...record,synthetic:true}]}));
 const model=trainBrowserPersonalModel(base,[record],owner,'personal-test',date);
 saveWorkspace(storage,{...workspace,personalModel:model,usePersonalModel:true});
 assert.deepEqual(loadWorkspace(storage,()=>{throw Error('must reuse ID');}),parseWorkspace(storage.getItem(workspaceKey)));
 const backup=exportWorkspace(storage);assert.equal(backup.records.length,1);assert.deepEqual(backup.browserWorkspace.personalModel,model);
});

test('failed persistence preserves the last model; disabling keeps both the model and identity',()=>{
 const {base,record}=fixture(),storage=new MemoryStorage(),workspace=loadWorkspace(storage,()=>owner,date);
 const model=trainBrowserPersonalModel(base,[record],owner,'personal-test',date),old=storage.getItem(workspaceKey);
 storage.fail=true;assert.throws(()=>saveWorkspace(storage,{...workspace,personalModel:model,usePersonalModel:true}));assert.equal(storage.getItem(workspaceKey),old);
 storage.fail=false;saveWorkspace(storage,{...workspace,personalModel:model,usePersonalModel:false});
 const restored=loadWorkspace(storage,()=>owner,date);assert.equal(restored.userId,owner);assert.deepEqual(restored.personalModel,model);assert.equal(restored.usePersonalModel,false);
});

test('mismatched user, base reference, corrupt profile or empty training cannot be silently accepted',()=>{
 const {base,record}=fixture(),model=trainBrowserPersonalModel(base,[record],owner,'personal-test',date);
 assert.throws(()=>personalWeights(model,{...base,referenceVersion:'changed'}));
 assert.throws(()=>parseWorkspace(JSON.stringify({schemaVersion:1,userId:'other',createdAt:date,usePersonalModel:true,personalModel:model})));
 assert.throws(()=>parseBrowserPersonalModel({...model,offsets:[NaN]}));
 assert.throws(()=>parseBrowserPersonalModel({...model,sources:[null]}),/개인 모델/);
 assert.throws(()=>trainBrowserPersonalModel(base,[{...record,synthetic:true}],owner,'personal-empty',date));
 const storage=new MemoryStorage();storage.setItem(preferenceStorageKey,'{broken');
 assert.throws(()=>loadWorkspace(storage,()=>owner,date));assert.equal(storage.getItem(workspaceKey),null);assert.equal(storage.getItem(preferenceStorageKey),'{broken');
});
