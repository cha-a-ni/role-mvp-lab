'use client';
import {useEffect,useState} from 'react';
import {Trophy,Download,Check} from 'lucide-react';
import {roleNames,Role} from '../lib/evaluation';
import type {Match} from '../lib/evaluation';
import {preferenceStorageKey,parsePreferenceStore,makePreference,upsertPreference,exportPreferences} from '../lib/preferences';
import type {BaselineRecommendation,PreferenceRecord} from '../lib/preferences';
import {useAccount} from './account-provider';

export function MvpPreference({match,synthetic,recommendation}:{match:Match;synthetic:boolean;recommendation:BaselineRecommendation}){
 const account=useAccount(),storage=account.storage;
 const [records,setRecords]=useState<PreferenceRecord[]>([]),[selected,setSelected]=useState<number|null>(null),[reason,setReason]=useState(''),[ready,setReady]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState(''),[dirty,setDirty]=useState(false);
 const saved=records.find(r=>r.matchId===match.metadata.matchId&&r.synthetic===synthetic);
 const realCount=records.filter(r=>!r.synthetic).length,practiceCount=records.length-realCount;
 useEffect(()=>{
  if(!storage){setRecords([]);setReady(false);return;}
  function read(){try{const store=parsePreferenceStore(storage!.getItem(preferenceStorageKey));setRecords(store.records);setError('');setReady(true);}catch(e){setError(e instanceof Error?e.message:'브라우저 저장소에 접근할 수 없습니다.');setReady(false);}}
  read();const changed=(e:StorageEvent)=>{if(e.key===account.storageKey(preferenceStorageKey)||e.key===null)read();};window.addEventListener('storage',changed);return ()=>window.removeEventListener('storage',changed);
 },[storage]);
 useEffect(()=>{if(!dirty){setSelected(saved?.selectedParticipantId??null);setReason(saved?.reason??'');}},[saved?.updatedAt,dirty]);
 function save(){
  if(selected===null){setError('MVP를 한 명 선택해 주세요.');return;}
  try{
   if(!storage)throw Error('로그인 상태를 확인해 주세요.');
   const current=parsePreferenceStore(storage!.getItem(preferenceStorageKey));
   const previous=current.records.find(r=>r.matchId===match.metadata.matchId&&r.synthetic===synthetic);
   const record=makePreference(match,selected,reason,synthetic,recommendation,previous,new Date().toISOString(),account.user?.id);
   const updated=upsertPreference(current.records,record);
   // Show success only after persistence succeeds (including quota checks).
   storage!.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:updated}));
   window.dispatchEvent(new Event('mvp-preferences-updated'));
   setRecords(updated);setDirty(false);setError('');setStatus(synthetic?'예시 선택을 저장했습니다. 학습용 내보내기에서는 제외됩니다.':previous?'이 경기의 MVP 선택을 수정했습니다.':'MVP 선택과 경기 기록을 저장했습니다.');
  }catch(e){setError(e instanceof DOMException&&e.name==='QuotaExceededError'?'브라우저 저장 공간이 부족합니다. 기록을 내보내 백업해 주세요.':e instanceof Error?e.message:'저장하지 못했습니다.');setStatus('');}
 }
 function download(){
  try{
   if(!storage)throw Error('로그인 상태를 확인해 주세요.');
   const current=parsePreferenceStore(storage!.getItem(preferenceStorageKey));
   const payload=exportPreferences(current.records);if(!payload.records.length){setError('내보낼 실제 경기 선택이 없습니다.');return;}
   const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`mvp-preferences-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setStatus(`실제 경기 ${payload.records.length}개의 선택을 내보냈습니다. 예시 기록은 제외했습니다.`);setError('');
  }catch(e){setError(e instanceof Error?e.message:'내보내지 못했습니다.');}
 }
 return <section className="panel preference-panel" aria-labelledby="preference-title"><div className="section-heading"><div><div className="eyebrow">YOUR PICK · PREFERENCE DATA</div><h2 id="preference-title"><Trophy size={20}/> 내가 고르는 MVP</h2></div><span className="pill">실제 {realCount}경기 · 예시 {practiceCount}경기</span></div>
  <p className="preference-intro">이 경기에서 자기 역할을 가장 잘 수행했다고 생각하는 선수를 한 명 선택하세요. 승패와 관계없이 선택할 수 있습니다.</p>
  {synthetic&&<p className="practice-notice">예시 경기입니다. 선택 연습으로만 저장하고 학습용 내보내기에서 제외합니다.</p>}
  <fieldset className="preference-candidates" disabled={!ready}><legend className="sr-only">MVP 후보 10명</legend>{match.info.participants.map(p=><label className={'preference-candidate '+(selected===p.participantId?'picked':'')} key={p.participantId}><input type="radio" name="mvp-choice" value={p.participantId} checked={selected===p.participantId} onChange={()=>{setSelected(p.participantId);setDirty(true);setStatus('');setError('');}} aria-label={`${p.riotIdGameName??p.championName} (${p.championName}) MVP 선택`}/><span className={'champ-icon team-'+p.teamId}>{p.championName.slice(0,2)}</span><span className="candidate-text"><b>{p.riotIdGameName??p.championName}</b><small>{p.championName} · {roleNames[p.teamPosition as Role]??'미분류'}</small><small>{p.teamId===100?'블루':'레드'} · {p.kills}/{p.deaths}/{p.assists}</small></span>{selected===p.participantId&&<Check size={15}/>}</label>)}</fieldset>
  <label className="preference-reason-label" htmlFor="mvp-reason">선택 이유 <span>선택사항 · {reason.length}/1,000</span></label><textarea id="mvp-reason" value={reason} maxLength={1000} placeholder="예: 성장 차이는 있었지만 중요한 교전에서 아군을 지켜줬다." onChange={e=>{setReason(e.target.value);setDirty(true);setStatus('');}} disabled={!ready}/>
  <div className="preference-actions"><button type="button" className="button primary" disabled={!ready||selected===null} onClick={save}>{synthetic?'예시 선택 저장':saved?'MVP 선택 수정':'MVP 선택 저장'}</button><button type="button" className="button secondary" disabled={!ready||realCount===0} onClick={download}><Download size={15}/> 학습용 JSON 내보내기</button><span>{dirty?'저장하지 않은 변경사항':saved?'이 경기의 선택이 저장되어 있습니다.':'아직 선택을 저장하지 않았습니다.'}</span></div>
  {status&&<p className="preference-status" role="status">{status}</p>}{error&&<p className="preference-error" role="alert">{error}</p>}
  <p className="jungle-note">선택과 경기 기록은 이 브라우저에만 저장됩니다. 새로고침해도 유지되지만 브라우저 데이터 삭제 시 사라지므로 JSON으로 백업하세요. 지금은 선택 사례 수집 단계이며 AI 모델은 아직 학습하지 않습니다. 아래 추천은 통계 기준선입니다.</p>
 </section>;
}
