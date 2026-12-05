import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {d1WorkspaceRepository} from './workspace-repository.mjs';
import {handleWorkspaceRequest} from './workspace-api.mjs';
import {createServerWorkspace,serverCacheKey} from './server-workspace.mjs';
import {cleanSnapshot,emptySnapshot,maxWorkspaceBytes} from './workspace-snapshot.mjs';
import {accountStorageKey,createAccountStorage} from './account-storage.mjs';
import {workspaceKey,exportWorkspace} from './browser-workspace.mjs';
import {preferenceStorageKey,makePreference} from './preferences.mjs';
import {demoMatches} from './demo.mjs';
import {getPersonalLearningBase,predictMvp} from './mvp-prediction.mjs';
import {trainBrowserPersonalModel} from './browser-personal-model.mjs';

const origin='http://127.0.0.1:5173',A={id:'google:'+'A'.repeat(43),name:'A'},B={id:'google:'+'B'.repeat(43),name:'B'};
function database(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync('drizzle/0000_nice_warbird.sql','utf8'));
 const binding={prepare(sql){return {bind(...values){return {async first(){return sqlite.prepare(sql).get(...values)??null;}};}};}};
 return {sqlite,repository:d1WorkspaceRepository(binding)};
}
function localStorage(){const map=new Map();return {map,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};}
function record(user=A,pick=1,match=demoMatches[0]){return makePreference(match,pick,'fixture',false,predictMvp(match).recommendation,undefined,'2026-12-05T01:00:00.000Z',user.id);}
function snapshot(user=A,pick=1){return cleanSnapshot({...emptySnapshot(user.id),records:[record(user,pick)]},user.id);}
function request(method='GET',body,extra={}){return new Request(origin+'/api/workspace',{method,headers:{origin,'Content-Type':'application/json',...extra},...(body!==undefined?{body:JSON.stringify(body)}:{})});}
const api=(request,user,repository)=>handleWorkspaceRequest(request,{user,repository,origin});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function until(check){for(let i=0;i<100;i++){if(check())return;await tick();}throw Error('sync did not settle');}
function client(repository,user=A,local=localStorage(),overrides={}){
 const states=[],changes=[];
 const fetcher=async(path,init={})=>api(new Request(origin+path,{...init,headers:{origin,...init.headers}}),user,repository);
 const controller=createServerWorkspace({local,userId:user.id,fetcher,...overrides,onState:s=>states.push(s),onChange:()=>changes.push(true)});
 return {controller,states,changes,local,fetcher};
}
test('API rejects anonymous, cross-origin, foreign owner, user query and invalid versions',async()=>{
 const {sqlite,repository}=database();
 try{
  assert.equal((await api(request(),null,repository)).status,401);
  assert.equal((await api(request('PUT',{revision:0,data:snapshot()},{origin:'https://evil.example'}),A,repository)).status,403);
  assert.equal((await api(request('PUT',{revision:0,data:snapshot(B)}),A,repository)).status,400);
  const foreign=snapshot();foreign.records[0].userId=B.id;
  assert.equal((await api(request('PUT',{revision:0,data:foreign}),A,repository)).status,400);
  assert.equal((await api(new Request(origin+'/api/workspace?userId='+B.id),A,repository)).status,400);
  assert.equal((await api(request('PUT',{revision:-1,data:snapshot()}),A,repository)).status,400);
  assert.equal((await api(request(),A,null)).status,503);
  assert.equal(sqlite.prepare('SELECT count(*) n FROM account_workspaces').get().n,0);
 }finally{sqlite.close();}
});
test('D1 SQL persists account snapshot and model, isolates accounts, and uses atomic revision checks',async()=>{
 const {sqlite,repository}=database();
 try{
  const data=snapshot();data.workspace.personalModel=trainBrowserPersonalModel(getPersonalLearningBase(),data.records,A.id,'test-personal');data.workspace.usePersonalModel=true;
  const result=await api(request('PUT',{revision:0,data}),A,repository);assert.equal(result.status,200);
  assert.equal((await result.json()).revision,1);
  const a=await api(request(),A,repository);assert.equal(a.headers.get('cache-control'),'private, no-store');
  assert.deepEqual((await a.json()).data,JSON.parse(JSON.stringify(data)));
  assert.equal((await (await api(request(),B,repository)).json()).data,null);
  const writes=await Promise.all([api(request('PUT',{revision:1,data:snapshot(A,2)}),A,repository),api(request('PUT',{revision:1,data:snapshot(A,3)}),A,repository)]);
  assert.deepEqual(writes.map(r=>r.status).sort(),[200,409]);
  assert.equal((await repository.read(A.id)).revision,2);
  assert.equal((await api(request('PUT',{revision:0,data}),A,repository)).status,409);
 }finally{sqlite.close();}
});
test('API bounds request size and strips identities, raw extra fields and unexpected properties',async()=>{
 const {sqlite,repository}=database();
 try{
  const data=snapshot();data.apiKey='not-a-real-secret';data.workspace.extra='omit';data.records[0].match.info.participants[0].puuid='private-puuid';
  assert.equal((await api(request('PUT',{revision:0,data}),A,repository)).status,200);
  const raw=sqlite.prepare('SELECT payload FROM account_workspaces').get().payload;
  assert.equal(raw.includes('private-puuid'),false);assert.equal(raw.includes('not-a-real-secret'),false);assert.equal(raw.includes('"extra"'),false);
  const large=new Request(origin+'/api/workspace',{method:'PUT',headers:{origin,'Content-Type':'application/json'},body:'x'.repeat(maxWorkspaceBytes+1)});
  assert.equal((await api(large,A,repository)).status,413);
  assert.equal((await repository.read(A.id)).revision,1);
  const missingId=snapshot();delete missingId.records[0].userId;
  assert.equal((await api(request('PUT',{revision:1,data:missingId}),A,repository)).status,400);
 }finally{sqlite.close();}
});
test('browser saves corrections and learned weights; a fresh device restores them from server',async()=>{
 const {sqlite,repository}=database();const first=client(repository);
 try{
  await first.controller.init();
  first.controller.storage.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:[record()]}));
  await until(()=>first.controller.getState().phase==='saved'&&first.local.getItem(accountStorageKey(serverCacheKey,A.id))?.includes('"dirty":false'));
  const w=JSON.parse(first.controller.storage.getItem(workspaceKey));
  w.personalModel=trainBrowserPersonalModel(getPersonalLearningBase(),[record()],A.id,'personal-first');w.usePersonalModel=true;
  first.controller.storage.setItem(workspaceKey,JSON.stringify(w));await until(()=>first.controller.getState().phase==='saved');
  const second=client(repository);await second.controller.init();
  assert.deepEqual(JSON.parse(second.controller.storage.getItem(workspaceKey)),w);
  assert.equal(JSON.parse(second.controller.storage.getItem(preferenceStorageKey)).records[0].selectedParticipantId,1);
  assert.equal(second.local.map.has(workspaceKey),false);
  const b=client(repository,B);await b.controller.init();assert.equal(JSON.parse(b.controller.storage.getItem(preferenceStorageKey)).records.length,0);
  assert.equal(exportWorkspace(second.controller.storage).browserWorkspace.personalModel.version,'personal-first');
  second.controller.dispose();b.controller.dispose();
 }finally{first.controller.dispose();sqlite.close();}
});
test('network failures preserve pending snapshot; reload retries without losing choices',async()=>{
 const {sqlite,repository}=database();const local=localStorage();let fail=true;
 const original=client(repository,A,local);
 const first=client(repository,A,local,{fetcher:async(path,init)=>{if(fail&&init?.method==='PUT')throw Error('offline');return original.fetcher(path,init);}});
 try{
  await first.controller.init();first.controller.storage.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:[record()]}));
  await until(()=>first.controller.getState().phase==='error');
  const cached=JSON.parse(local.getItem(accountStorageKey(serverCacheKey,A.id)));assert.equal(cached.dirty,true);assert.equal(cached.data.records.length,1);
  assert.equal((await repository.read(A.id)).revision,0);
  first.controller.dispose();fail=false;
  const reload=client(repository,A,local);await reload.controller.init();await until(()=>reload.controller.getState().phase==='saved');
  assert.equal((await repository.read(A.id)).data.records.length,1);reload.controller.dispose();
 }finally{original.controller.dispose();first.controller.dispose();sqlite.close();}
});
test('a lost response after commit is recovered by equality instead of a duplicate write',async()=>{
 const {sqlite,repository}=database();const local=localStorage(),base=client(repository,A,local);
 const c=client(repository,A,local,{fetcher:async(path,init)=>{const response=await base.fetcher(path,init);if(init?.method==='PUT')throw Error('response lost');return response;}});
 try{
  await c.controller.init();c.controller.storage.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:[record()]}));await until(()=>c.controller.getState().phase==='error');
  assert.equal((await repository.read(A.id)).revision,1);c.controller.dispose();
  const reload=client(repository,A,local);await reload.controller.init();assert.equal(reload.controller.getState().phase,'saved');
  assert.equal((await repository.read(A.id)).revision,1);reload.controller.dispose();
 }finally{base.controller.dispose();c.controller.dispose();sqlite.close();}
});
test('a stale device cannot overwrite newer choices; explicit resolution keeps a recovery copy',async()=>{
 const {sqlite,repository}=database(),one=client(repository),two=client(repository);
 try{
  await one.controller.init();await two.controller.init();
  one.controller.storage.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:[record(A,2)]}));await until(()=>one.controller.getState().phase==='saved');
  two.controller.storage.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:[record(A,3)]}));await until(()=>two.controller.getState().phase==='conflict');
  assert.equal((await repository.read(A.id)).data.records[0].selectedParticipantId,2);
  assert.throws(()=>two.controller.storage.setItem(preferenceStorageKey,'{}'));
  await two.controller.resolve('local');await until(()=>two.controller.getState().phase==='saved');
  assert.equal((await repository.read(A.id)).data.records[0].selectedParticipantId,3);
  assert.ok(two.local.getItem(accountStorageKey(serverCacheKey,A.id)+':before-resolution'));
  one.controller.storage.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:[record(A,4)]}));await until(()=>one.controller.getState().phase==='conflict');
  await one.controller.resolve('server');assert.equal(JSON.parse(one.controller.storage.getItem(preferenceStorageKey)).records[0].selectedParticipantId,3);
 }finally{one.controller.dispose();two.controller.dispose();sqlite.close();}
});
test('quota failure and cross-tab changes cannot replace the current model or pending data',async()=>{
 const {sqlite,repository}=database(),local=localStorage(),c=client(repository,A,local);
 try{
  await c.controller.init();const old=c.controller.storage.getItem(workspaceKey),raw=local.getItem(accountStorageKey(serverCacheKey,A.id));
  local.setItem=()=>{throw new DOMException('quota','QuotaExceededError');};
  // Controller intentionally holds the supplied adapter reference.
  assert.throws(()=>c.controller.storage.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:[record()]})),/quota/);
  assert.equal(c.controller.storage.getItem(workspaceKey),old);assert.equal(local.getItem(accountStorageKey(serverCacheKey,A.id)),raw);
  local.map.set(accountStorageKey(serverCacheKey,A.id),'external change');c.controller.externalChange();
  assert.equal(c.controller.getState().phase,'conflict');assert.throws(()=>c.controller.storage.setItem(workspaceKey,old));
 }finally{c.controller.dispose();sqlite.close();}
});
test('own legacy account records migrate, while guest records are never uploaded',async()=>{
 const {sqlite,repository}=database(),local=localStorage();
 const own=createAccountStorage(local,A.id);own.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:[record()]}));
 local.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:[record(B,9)]}));
 const originalGuest=local.getItem(preferenceStorageKey),c=client(repository,A,local);
 try{
  await c.controller.init();await until(()=>c.controller.getState().phase==='saved');
  assert.equal((await repository.read(A.id)).data.records[0].selectedParticipantId,1);
  assert.equal(local.getItem(preferenceStorageKey),originalGuest);
  assert.ok(own.getItem(preferenceStorageKey));
 }finally{c.controller.dispose();sqlite.close();}
});
test('editing while a save is in flight queues the latest snapshot at the next revision',async()=>{
 const {sqlite,repository}=database(),local=localStorage(),base=client(repository,A,local);
 let release,started=false;
 const gate=new Promise(resolve=>{release=resolve;});
 const c=client(repository,A,local,{fetcher:async(path,init)=>{
  if(init?.method==='PUT'&&!started){started=true;await gate;}
  return base.fetcher(path,init);
 }});
 try{
  await c.controller.init();
  c.controller.storage.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:[record(A,2)]}));await until(()=>started);
  c.controller.storage.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:[record(A,4)]}));
  release();await until(()=>c.controller.getState().phase==='saved');
  const saved=await repository.read(A.id);
  assert.equal(saved.revision,2);assert.equal(saved.data.records[0].selectedParticipantId,4);
  assert.equal(JSON.parse(local.getItem(accountStorageKey(serverCacheKey,A.id))).dirty,false);
 }finally{release();c.controller.dispose();base.controller.dispose();sqlite.close();}
});
