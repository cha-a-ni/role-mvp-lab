'use client';
import {useEffect,useRef,useState} from 'react';
import type {Match,Player} from '../lib/evaluation';
import type {TimelineSummary,Growth} from '../lib/timeline';
const metrics:{key:keyof Growth;label:string}[]=[{key:'gold',label:'획득 골드'},{key:'cs',label:'CS'},{key:'level',label:'레벨'},{key:'xp',label:'경험치'}];
const number=(n:number|null|undefined)=>n===null||n===undefined?'기록 없음':n.toLocaleString('ko-KR');
export function JungleGrowth({match,pair}:{match:Match;pair:[Player,Player]}){
 const id=match.metadata.matchId,cache=useRef(new Map<string,TimelineSummary>());
 const [state,setState]=useState<{id:string;data?:TimelineSummary;error?:string}>({id:''}),[retry,setRetry]=useState(0);
 const supported=/^(KR|JP1|NA1|EUW1)_\d+$/.test(id);
 useEffect(()=>{
  if(!supported)return;
  const cached=cache.current.get(id);if(cached){setState({id,data:cached});return;}
  const abort=new AbortController();setState({id});
  (async()=>{try{
   const response=await fetch('/api/timeline?'+new URLSearchParams({matchId:id}),{signal:abort.signal});
   const data=await response.json() as TimelineSummary&{matchId?:string;error?:string};
   if(!response.ok)throw Error(data.error??'조회 실패');
   if(data.matchId!==id||!Array.isArray(data.snapshots))throw Error('성장 기록 형식이 올바르지 않습니다.');
   if(abort.signal.aborted)return;
   cache.current.set(id,data);if(cache.current.size>10)cache.current.delete(cache.current.keys().next().value!);
   setState({id,data});
  }catch(error){if(!abort.signal.aborted)setState({id,error:error instanceof Error?error.message:'조회 실패'});}})();
  return ()=>abort.abort();
 },[id,supported,retry]);
 const current=state.id===id?state:undefined;
 return <section className="jungle-growth" aria-label="시간대별 정글 성장 비교"><div className="section-heading"><h3>10분 · 15분 성장 비교</h3><small className="muted">Riot 타임라인</small></div>
 {!supported?<p className="growth-message">예시 또는 지원하지 않는 경기에는 타임라인을 불러오지 않습니다. 실제 경기를 검색해 주세요.</p>:current?.error?<div className="growth-message" role="status">{current.error} <button className="button secondary" onClick={()=>setRetry(n=>n+1)}>다시 조회</button></div>:!current?.data?<p className="growth-message" role="status">시간대별 성장 기록을 불러오는 중…</p>:<div className="growth-grid">{current.data.snapshots.map(s=>{
  const available=s.timestamp!==null&&match.info.gameDuration*1000>=s.minute*60000;
  return <div className="growth-card" key={s.minute} data-minute={s.minute}><div className="section-heading"><b>{s.minute}분</b><small>{available?`실제 기록 ${Math.floor(s.timestamp!/60000)}:${String(Math.floor(s.timestamp!%60000/1000)).padStart(2,'0')}`:'기록 없음'}</small></div>
  {!available?<p className="growth-message">해당 시점까지 진행되지 않았거나 가까운 기록이 없습니다.</p>:<table><thead><tr><th>지표</th><th>블루</th><th>레드</th></tr></thead><tbody>{metrics.map(({key,label})=>{
   const a=s.participants[String(pair[0].participantId)]?.[key],b=s.participants[String(pair[1].participantId)]?.[key];
   const values=[a,b],difference=a!==null&&a!==undefined&&b!==null&&b!==undefined?a-b:null;
   return <tr key={key} data-growth-metric={key}><th scope="row">{label}</th>{values.map((v,i)=><td key={i} className={difference!==null&&(i===0?difference>0:difference<0)?'growth-higher':''}><b>{number(v)}</b>{difference!==null&&(i===0?difference>0:difference<0)&&<small>+{number(Math.abs(difference))}</small>}</td>)}</tr>;
  })}</tbody></table>}
  </div>;
 })}</div>}
 <p className="jungle-note">정각 전후 2초 이내의 가장 가까운 기록을 우선 사용하고, 없으면 정각 이전 60초 이내의 기록을 사용합니다. 실제 기록 시각을 함께 표시합니다. CS는 미니언과 정글 몬스터의 합계이며 챔피언 특성과 동선은 미보정입니다.</p>
 </section>;
}
