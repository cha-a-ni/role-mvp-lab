'use client';
import {useEffect,useRef,useState} from 'react';
import {loadWorkspace,parseWorkspace,saveWorkspace,workspaceKey} from '../lib/browser-workspace';
import type {BrowserWorkspace} from '../lib/browser-workspace';
import {personalModelCompatible,trainBrowserPersonalModel} from '../lib/browser-personal-model';
import {getPersonalLearningBase} from '../lib/mvp-prediction';
import {parsePreferenceStore,preferenceStorageKey} from '../lib/preferences';
import {useAccount} from '../components/account-provider';

export function useBrowserPersonalModel(){
 const account=useAccount(),storage=account.storage;
 const [workspace,setWorkspace]=useState<BrowserWorkspace|null>(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
 const lock=useRef(false),base=getPersonalLearningBase();
 const compatible=!!workspace?.personalModel&&!!base&&personalModelCompatible(workspace.personalModel,base);
 const activePersonalModel=compatible&&workspace?.usePersonalModel?workspace.personalModel:null;
 useEffect(()=>{
  if(!storage){setWorkspace(null);setReady(false);return;}
  const read=()=>{try{const next=loadWorkspace(storage,()=>account.user?.id??`local-${crypto.randomUUID()}`);if(account.user&&next.userId!==account.user.id)throw Error('계정과 저장된 모델의 사용자가 일치하지 않습니다.');setWorkspace(next);setReady(true);setError('');}catch(e){setWorkspace(null);setReady(false);setError(e instanceof Error?e.message:'브라우저 저장소에 접근할 수 없습니다.');}};
  const changed=(e:StorageEvent)=>{if(e.key===account.storageKey(workspaceKey)||e.key===null)read();};
  read();window.addEventListener('storage',changed);window.addEventListener('mvp-model-updated',read);
  return ()=>{window.removeEventListener('storage',changed);window.removeEventListener('mvp-model-updated',read);};
 },[storage]);
 function reportError(e:unknown){setError(e instanceof DOMException&&e.name==='QuotaExceededError'?'모델을 저장할 공간이 부족합니다. 기존 모델은 유지했습니다.':e instanceof Error?e.message:'개인 모델을 저장하지 못했습니다.');setStatus('');}
 function currentWorkspace(){
  const raw=storage?.getItem(workspaceKey);
  if(!raw)throw Error('사용자 정보가 바뀌었습니다. 페이지를 새로고침해 주세요.');
  const current=parseWorkspace(raw);
  if(current.userId!==workspace?.userId)throw Error('사용자 정보가 바뀌었습니다. 페이지를 새로고침해 주세요.');
  return {current,raw};
 }
 async function train(){
  if(lock.current||!ready)return;
  lock.current=true;setBusy(true);setError('');setStatus('');
  try{
   if(!base)throw Error('현재 기본 모델은 개인 학습을 지원하지 않습니다.');
   if(!storage)throw Error('로그인 상태를 확인해 주세요.');
   const {current,raw}=currentWorkspace(),preferencesRaw=storage.getItem(preferenceStorageKey);
   const records=parsePreferenceStore(preferencesRaw).records;
   // Let the button render a busy state before the bounded, local computation.
   await new Promise<void>(resolve=>setTimeout(resolve,0));
   const personalModel=trainBrowserPersonalModel(base,records,current.userId,`personal-${crypto.randomUUID()}`);
   if(storage.getItem(workspaceKey)!==raw||storage.getItem(preferenceStorageKey)!==preferencesRaw)throw Error('학습 중 선택이나 사용자 정보가 변경됐습니다. 다시 반영해 주세요.');
   const next=saveWorkspace(storage,{...current,personalModel,usePersonalModel:true});
   setWorkspace(next);window.dispatchEvent(new Event('mvp-model-updated'));
   setStatus(`실제 경기 ${personalModel.trainingMatches}개의 선택을 학습해 적용했습니다. 이제 다른 경기의 추천 계산에도 사용합니다.`);
  }catch(e){reportError(e);}finally{lock.current=false;setBusy(false);}
 }
 function usePersonal(enabled:boolean){
  if(lock.current||!ready)return;
  try{
   if(!storage)throw Error('로그인 상태를 확인해 주세요.');
   const {current}=currentWorkspace();
   if(enabled&&(!base||!current.personalModel||!personalModelCompatible(current.personalModel,base)))throw Error('기본 모델이 바뀌었습니다. 내 선택을 다시 반영해 주세요.');
   const next=saveWorkspace(storage,{...current,usePersonalModel:enabled});
   setWorkspace(next);window.dispatchEvent(new Event('mvp-model-updated'));
   setStatus(enabled?'저장한 개인 모델을 다시 사용합니다.':'기본 모델을 사용합니다. 학습한 개인 모델과 정정 기록은 보존했습니다.');setError('');
  }catch(e){reportError(e);}
 }
 return {workspace,userId:workspace?.userId??null,ready,busy,error,status,compatible,activePersonalModel,supported:!!base,train,usePersonal};
}
