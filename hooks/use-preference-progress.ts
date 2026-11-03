'use client';
import {useEffect,useState} from 'react';
import {parsePreferenceStore,preferenceStorageKey,feedbackKind} from '../lib/preferences';
import type {PreferenceRecord} from '../lib/preferences';
export function usePreferenceProgress(){
 const [records,setRecords]=useState<PreferenceRecord[]>([]),[ready,setReady]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  const read=()=>{try{setRecords(parsePreferenceStore(localStorage.getItem(preferenceStorageKey)).records);setReady(true);setError('');}catch{setReady(false);setError('저장한 선택 기록을 확인하지 못했습니다.');}};
  const changed=(e:StorageEvent)=>{if(e.key===preferenceStorageKey||e.key===null)read();};
  read();window.addEventListener('storage',changed);window.addEventListener('mvp-preferences-updated',read);
  return ()=>{window.removeEventListener('storage',changed);window.removeEventListener('mvp-preferences-updated',read);};
 },[]);
 const keys=new Set(records.map(r=>`${r.synthetic}:${r.matchId}`));
 return {records,ready,error,realCount:records.filter(r=>!r.synthetic).length,correctionCount:records.filter(r=>!r.synthetic&&feedbackKind(r)==='correction').length,getRecord:(id:string,synthetic:boolean)=>records.find(r=>r.matchId===id&&r.synthetic===synthetic),isSaved:(id:string,synthetic:boolean)=>keys.has(`${synthetic}:${id}`)};
}
