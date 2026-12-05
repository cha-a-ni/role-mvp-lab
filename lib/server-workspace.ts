import {accountStorageKey,createAccountStorage} from './account-storage';
import type {AccountStorage} from './account-storage';
import {workspaceKey} from './browser-workspace';
import {preferenceStorageKey} from './preferences';
import {cleanSnapshot,emptySnapshot,readRemoteWorkspace} from './workspace-snapshot';
import type {RemoteWorkspace,WorkspaceSnapshot} from './workspace-snapshot';

export const serverCacheKey='role-mvp-server-workspace-v1';
export type SyncState={phase:'loading'|'saved'|'saving'|'error'|'conflict';message:string;updatedAt:string|null;external?:boolean};
type Cache={schemaVersion:1;revision:number;dirty:boolean;data:WorkspaceSnapshot;updatedAt:string|null};
type Options={local:AccountStorage;userId:string;fetcher:typeof fetch;onState:(state:SyncState)=>void;onChange:()=>void};
export function serverStorageKey(key:string,userId:string){return accountStorageKey([workspaceKey,preferenceStorageKey].includes(key)?serverCacheKey:key,userId);}

export function createServerWorkspace({local,userId,fetcher,onState,onChange}:Options){
 const key=accountStorageKey(serverCacheKey,userId),legacy=createAccountStorage(local,userId),abort=new AbortController();
 let current:Cache|null=null,expectedRaw=local.getItem(key),ready=false,disposed=false,inFlight=false,blocked=false,external=false;
 let state:SyncState={phase:'loading',message:'서버 기록을 불러오는 중입니다.',updatedAt:null};
 function emit(phase:SyncState['phase'],message:string){if(!disposed){state={phase,message,updatedAt:current?.updatedAt??null,external};onState(state);}}
 function assertCurrent(){
  if(disposed)throw Error('사용자 저장 공간이 변경됐습니다. 새로고침해 주세요.');
  if(external||local.getItem(key)!==expectedRaw){external=true;blocked=true;emit('conflict','다른 탭에서 이 계정의 기록이 변경됐습니다. 새로고침해 주세요.');throw Error(state.message);}
 }
 function write(next:Cache){
  assertCurrent();const raw=JSON.stringify(next);
  // Commit the entire workspace and its pending flag together. A quota failure
  // leaves both the previous data and the previous model untouched.
  local.setItem(key,raw);expectedRaw=raw;current=next;
 }
 function parseCache(raw:string):Cache{
  const c=JSON.parse(raw) as Cache;
  if(c?.schemaVersion!==1||!Number.isSafeInteger(c.revision)||c.revision<0||typeof c.dirty!=='boolean'||(c.updatedAt!==null&&!Number.isFinite(Date.parse(c.updatedAt))))throw Error('이 기기의 서버 저장 정보를 읽지 못했습니다. 기존 기록은 보존했습니다.');
  return {...c,data:cleanSnapshot(c.data,userId)};
 }
 async function remote():Promise<RemoteWorkspace>{
  const response=await fetcher('/api/workspace',{cache:'no-store',signal:AbortSignal.any([abort.signal,AbortSignal.timeout(15_000)])});
  if(!response.ok)throw Error(response.status===401?'로그인이 만료됐습니다. 다시 로그인해 주세요.':'서버 기록을 불러오지 못했습니다. 이 기기의 기록은 보존했습니다.');
  return readRemoteWorkspace(await response.json(),userId);
 }
 function same(a:WorkspaceSnapshot|null,b:WorkspaceSnapshot|null){return JSON.stringify(a)===JSON.stringify(b);}
 function acceptRemote(r:RemoteWorkspace){
  write({schemaVersion:1,revision:r.revision,data:r.data??emptySnapshot(userId),dirty:false,updatedAt:r.updatedAt});
  blocked=false;emit('saved',r.data?'서버 기록을 불러왔습니다.':'계정의 서버 저장이 연결됐습니다.');onChange();
 }
 function reconcile(r:RemoteWorkspace){
  assertCurrent();
  if(!current)throw Error('저장 정보가 없습니다.');
  if(same(current.data,r.data)){acceptRemote(r);return;}
  if(current.dirty){
   if(current.revision===r.revision){blocked=false;void flush();}
   else{blocked=true;emit('conflict','서버와 이 기기에 서로 다른 변경사항이 있습니다. 사용할 기록을 선택해 주세요.');}
  }else if(r.data||current.revision===0){acceptRemote(r);}
  else{blocked=true;emit('conflict','서버 기록과 이 기기의 저장 버전이 다릅니다. 사용할 기록을 선택해 주세요.');}
 }
 async function init(){
  try{
   const cached=expectedRaw===null?null:parseCache(expectedRaw),r=await remote();
   if(disposed)return;
   assertCurrent();
   if(cached){current=cached;ready=true;reconcile(r);return;}
   const oldWorkspace=legacy.getItem(workspaceKey),oldRecords=legacy.getItem(preferenceStorageKey);
   const hasLegacy=oldWorkspace!==null||oldRecords!==null;
   let data=emptySnapshot(userId);
   if(hasLegacy){
    const w=oldWorkspace?JSON.parse(oldWorkspace):data.workspace;
    const records=oldRecords?JSON.parse(oldRecords).records:[];
    // These legacy keys already belong to this authenticated account, never
    // to the unscoped guest workspace. Original keys are not removed.
    data=cleanSnapshot({schemaVersion:1,workspace:w,records:records.map((record:{userId?:string})=>({...record,userId:record.userId??userId}))},userId);
   }
   if(r.data&&hasLegacy&&!same(data,r.data)){
    write({schemaVersion:1,revision:0,data,dirty:true,updatedAt:null});ready=true;blocked=true;
    emit('conflict','기존 브라우저 기록과 서버 기록이 다릅니다. 사용할 기록을 선택해 주세요.');
   }else if(r.data){acceptRemote(r);ready=true;}
   else{
    write({schemaVersion:1,revision:0,data,dirty:hasLegacy,updatedAt:null});ready=true;
    if(hasLegacy)void flush();else emit('saved','계정의 서버 저장이 연결됐습니다.');
   }
  }catch(e){if(!disposed){emit(external?'conflict':'error',e instanceof Error?e.message:'서버 기록을 불러오지 못했습니다.');throw e;}}
 }
 async function flush(){
  if(disposed||inFlight||blocked||!ready||!current?.dirty)return;
  inFlight=true;emit('saving','서버에 저장하는 중입니다.');
  const sent=current;
  try{
   assertCurrent();
   const response=await fetcher('/api/workspace',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:sent.revision,data:sent.data}),signal:AbortSignal.any([abort.signal,AbortSignal.timeout(15_000)])});
   if(disposed)return;
   if(response.status===409){blocked=true;emit('conflict','다른 기기에서 서버 기록이 변경됐습니다. 사용할 기록을 선택해 주세요.');return;}
   if(!response.ok){const result=await response.json().catch(()=>null) as {error?:string}|null;throw Error(response.status===401?'로그인이 만료됐습니다. 다시 로그인해 주세요.':result?.error??'서버 저장에 실패했습니다. 이 기기의 변경사항은 보존했습니다.');}
   const result=readRemoteWorkspace(await response.json(),userId);
   if(!result.data||result.revision!==sent.revision+1)throw Error('서버 저장 결과를 확인하지 못했습니다.');
   assertCurrent();
   const latest=current!;
   write({...latest,revision:result.revision,dirty:!same(latest.data,sent.data),updatedAt:result.updatedAt});
   emit('saved',current!.dirty?'새 변경사항을 이어서 저장합니다.':'서버 저장 완료');
  }catch(e){if(!disposed)emit(external?'conflict':'error',e instanceof Error?e.message:'서버 저장에 실패했습니다. 이 기기의 변경사항은 보존했습니다.');}
  finally{
   inFlight=false;
   if(!disposed&&!blocked&&state.phase==='saved'&&current?.dirty)void flush();
  }
 }
 const storage:AccountStorage={
  getItem(name){
   if(!ready||!current)throw Error('서버 기록을 먼저 확인해 주세요.');
   if(name===workspaceKey)return JSON.stringify(current.data.workspace);
   if(name===preferenceStorageKey)return JSON.stringify({schemaVersion:1,records:current.data.records});
   return legacy.getItem(name);
  },
  setItem(name,value){
   if(!ready||!current||blocked)throw Error(state.phase==='conflict'?state.message:'서버 기록을 먼저 확인해 주세요.');
   assertCurrent();
   if(name!==workspaceKey&&name!==preferenceStorageKey){legacy.setItem(name,value);return;}
   const next=cleanSnapshot({...current.data,...(name===workspaceKey?{workspace:JSON.parse(value)}:{records:JSON.parse(value).records})},userId);
   if(same(next,current.data))return;
   write({...current,data:next,dirty:true});
   emit('saving','이 기기의 변경사항을 서버에 저장하는 중입니다.');
   queueMicrotask(()=>void flush());
  },
 };
 return {
  storage,init,flush,
  getState:()=>state,
  async retry(){try{reconcile(await remote());}catch(e){if(!disposed)emit(external?'conflict':'error',e instanceof Error?e.message:'서버 기록을 확인하지 못했습니다.');}},
  async resolve(choice:'server'|'local'){
   if(inFlight||disposed)return;
   try{
    const r=await remote();assertCurrent();
    if(!current)throw Error('저장 정보가 없습니다.');
    // Keep a bounded recovery copy before an explicit conflict replacement.
    local.setItem(key+':before-resolution',JSON.stringify({local:current,server:r}));
    if(choice==='server'){acceptRemote(r);}
    else{write({...current,revision:r.revision,dirty:true});blocked=false;void flush();}
   }catch(e){if(!disposed)emit(external?'conflict':'error',e instanceof Error?e.message:'기록을 반영하지 못했습니다.');}
  },
  externalChange(){
   if(local.getItem(key)!==expectedRaw){external=true;blocked=true;emit('conflict','다른 탭에서 이 계정의 기록이 변경됐습니다. 새로고침해 주세요.');}
  },
  dispose(){disposed=true;abort.abort();},
 };
}
export type ServerWorkspaceController=ReturnType<typeof createServerWorkspace>;
