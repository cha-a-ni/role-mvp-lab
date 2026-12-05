'use client';
import {useEffect,useRef,useState} from 'react';
import {Check,Pencil,Trophy} from 'lucide-react';
import {roleNames} from '../lib/evaluation';
import type {Match,Role} from '../lib/evaluation';
import {feedbackKind,makePreference,parsePreferenceStore,preferenceStorageKey,upsertPreference} from '../lib/preferences';
import type {MvpRecommendation,PreferenceRecord} from '../lib/preferences';
import {parseWorkspace,workspaceKey} from '../lib/browser-workspace';
import {useAccount} from './account-provider';

export function MvpReview({match,synthetic,recommendation,saved,ready,storageError,userId,trained=false,personalActive=false}:{match:Match;synthetic:boolean;recommendation:NonNullable<MvpRecommendation>;saved?:PreferenceRecord;ready:boolean;storageError:string;userId:string|null;trained?:boolean;personalActive?:boolean}){
 const {storage}=useAccount();
 const [editing,setEditing]=useState(false),[selected,setSelected]=useState<number|null>(saved?.selectedParticipantId??null),[reason,setReason]=useState(saved?.reason??''),[error,setError]=useState(''),[status,setStatus]=useState('');
 const dirty=useRef(false),editButton=useRef<HTMLButtonElement>(null),picker=useRef<HTMLFieldSetElement>(null);
 const ai=match.info.participants.find(p=>p.participantId===recommendation.participantId)!;
 const own=saved&&match.info.participants.find(p=>p.participantId===saved.selectedParticipantId);
 const previousModel=saved?.recommendation?.kind==='learned-ranking'&&recommendation.kind==='learned-ranking'&&saved.recommendation.modelVersion!==recommendation.modelVersion;
 const previousAi=previousModel?match.info.participants.find(p=>p.participantId===saved?.recommendation?.participantId):undefined;
 useEffect(()=>{if(!dirty.current){setSelected(saved?.selectedParticipantId??null);setReason(saved?.reason??'');}},[saved?.updatedAt]);
 useEffect(()=>{if(editing)picker.current?.querySelector<HTMLInputElement>('input:checked,input')?.focus();},[editing]);
 function open(){setSelected(saved?.selectedParticipantId??null);setReason(saved?.reason??'');setError('');setStatus('');dirty.current=false;setEditing(true);}
 function close(){setEditing(false);dirty.current=false;setError('');requestAnimationFrame(()=>editButton.current?.focus());}
 function save(){
  if(selected===null){setError('MVP를 한 명 선택해 주세요.');return;}
  try{
   if(!storage)throw Error('로그인 상태를 확인해 주세요.');
   const profileRaw=storage.getItem(workspaceKey);
   if(!userId||!profileRaw||parseWorkspace(profileRaw).userId!==userId)throw Error('사용자 정보가 변경됐습니다. 새로고침한 뒤 다시 저장해 주세요.');
   const current=parsePreferenceStore(storage.getItem(preferenceStorageKey));
   const previous=current.records.find(r=>r.matchId===match.metadata.matchId&&r.synthetic===synthetic&&(!r.userId||r.userId===userId));
   // Snapshot the AI recommendation shown for this decision, including its
   // model version. Do not change the model or use feedback as a prediction.
   const record=makePreference(match,selected,reason,synthetic,recommendation,previous,new Date().toISOString(),userId);
   const updated=upsertPreference(current.records,record);
   storage.setItem(preferenceStorageKey,JSON.stringify({schemaVersion:1,records:updated}));
   window.dispatchEvent(new Event('mvp-preferences-updated'));
   setStatus(synthetic?'예시 선택을 저장했습니다. 실제 학습 데이터에는 포함하지 않습니다.':feedbackKind(record)==='correction'?'내 MVP 정정을 저장했습니다. 모델 학습은 대기 중입니다.':'AI 선택을 유지하도록 저장했습니다.');
   close();
  }catch(e){setError(e instanceof DOMException&&e.name==='QuotaExceededError'?'브라우저 저장 공간이 부족합니다. 내 정정 기록에서 백업해 주세요.':e instanceof Error?e.message:'저장하지 못했습니다.');setStatus('');}
 }
 return <section className="panel mvp-review" aria-labelledby="mvp-review-title">
  <div className="section-heading"><div className="eyebrow">MATCH MVP</div><span className="pill">{synthetic?'예시 경기':'전체 10명 중 선정'}</span></div>
  <div className="ai-winner"><span className="winner-emblem"><Trophy size={28}/></span><div><span className="winner-label">{personalActive?'내 선택을 학습한 AI MVP':'AI가 선정한 MVP'}</span><h2 id="mvp-review-title">{ai.riotIdGameName??ai.championName}</h2><p>{ai.championName} · {roleNames[ai.teamPosition as Role]??'미분류'} · {ai.kills}/{ai.deaths}/{ai.assists}</p></div></div>
  {own&&<div className="personal-winner"><Check size={17}/><div><span>내 MVP{own.participantId===ai.participantId?' · AI와 같음':' · 직접 정정'}</span><b>{own.riotIdGameName??own.championName} <small>{own.championName}</small></b></div><span className="pill">{synthetic?'연습 기록':trained?'학습 완료':'학습 대기'}</span></div>}
  {previousModel&&<p className="review-footnote previous-model-note">모델 변경 전에 저장한 선택입니다. 당시 AI MVP: {previousAi?.riotIdGameName??previousAi?.championName??'기록 없음'}. 저장된 선택은 유지하고 위에는 새 모델의 AI 추천을 표시합니다.</p>}
  {!editing&&<div className="review-prompt"><p>{own?'내 선택은 위 경기 목록에도 반영됩니다.':'MVP가 내 생각과 다른가요?'}</p><button ref={editButton} type="button" className="button secondary" onClick={open} disabled={!ready}><Pencil size={14}/>{own?'내 선택 수정':'MVP 정정하기'}</button></div>}
  {editing&&<div className="review-editor"><h3>내가 생각하는 MVP</h3><p className="muted">승패와 관계없이 한 명을 선택하세요. AI의 선택은 별도로 보존합니다.</p>
   <fieldset ref={picker} className="preference-candidates" disabled={!ready}><legend className="sr-only">MVP 후보 10명</legend>{match.info.participants.map(p=><label className={'preference-candidate '+(selected===p.participantId?'picked':'')} key={p.participantId}><input type="radio" name="mvp-correction" checked={selected===p.participantId} value={p.participantId} onChange={()=>{setSelected(p.participantId);dirty.current=true;setError('');}} aria-label={`${p.riotIdGameName??p.championName} (${p.championName}) MVP 선택`}/><span className={'champ-icon team-'+p.teamId}>{p.championName.slice(0,2)}</span><span className="candidate-text"><b>{p.riotIdGameName??p.championName}</b><small>{p.championName} · {roleNames[p.teamPosition as Role]??'미분류'}{p.participantId===ai.participantId?' · AI MVP':''}</small><small>{p.teamId===100?'블루':'레드'} · {p.kills}/{p.deaths}/{p.assists}</small></span>{selected===p.participantId&&<Check size={15}/>}</label>)}</fieldset>
   <label className="preference-reason-label" htmlFor="mvp-correction-reason">선택 이유 <span>선택 사항 · {reason.length}/1,000</span></label><textarea id="mvp-correction-reason" maxLength={1000} value={reason} onChange={e=>{setReason(e.target.value);dirty.current=true;}} placeholder="어떤 플레이를 높게 평가했나요?"/>
   <div className="preference-actions"><button type="button" className="button primary" disabled={!ready||selected===null} onClick={save}>{selected===ai.participantId?'AI 선택 유지':'정정 저장'}</button><button type="button" className="button secondary" onClick={close}>취소</button></div>
  </div>}
  {status&&<p className="preference-status" role="status">{status}</p>}{(error||storageError)&&<p className="preference-error" role="alert">{error||storageError}</p>}
  <p className="review-footnote">선택은 로그인한 계정의 서버에 동기화하며, 게스트는 이 브라우저에 저장합니다. ‘내 선택 반영하기’를 누르면 실제 경기의 저장된 선택을 학습해 다른 경기 추천에도 사용합니다. 자동으로 재학습하지는 않습니다.</p>
 </section>;
}
