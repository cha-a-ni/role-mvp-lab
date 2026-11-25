'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Activity,ArrowUpRight,Check,Download,History,Info,Search,SlidersHorizontal,Trophy,Upload} from 'lucide-react';
import {demoMatches} from '../lib/demo';
import {roleNames,validMatch} from '../lib/evaluation';
import type {Match,Role} from '../lib/evaluation';
import {activeMvpModel,predictMvp} from '../lib/mvp-prediction';
import {feedbackKind} from '../lib/preferences';
import {exportWorkspace} from '../lib/browser-workspace';
import {personalTrainingRecords,recordWasTrained} from '../lib/browser-personal-model';
import {usePreferenceProgress} from '../hooks/use-preference-progress';
import {useBrowserPersonalModel} from '../hooks/use-browser-personal-model';
import {PersonalModelPanel} from '../components/personal-model-panel';
import {MvpReview} from '../components/mvp-review';
import {JungleComparison} from '../components/jungle-comparison';

type MatchPage={error?:string;matches?:unknown[];account?:{gameName:string;tagLine:string};pagination?:{nextStart:number;hasMore:boolean}};
type Query={riotId:string;region:string;nextStart:number;hasMore:boolean};
const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().trim();
const duration=(m:Match)=>`${Math.floor(m.info.gameDuration/60)}:${String(m.info.gameDuration%60).padStart(2,'0')}`;
function gameDate(m:Match){return m.info.gameStartTimestamp?new Date(m.info.gameStartTimestamp).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric'}):'경기 기록';}
function OptionalJungle({match}:{match:Match}){
 const [open,setOpen]=useState(false);
 return <details className="panel additional-metrics" onToggle={e=>setOpen(e.currentTarget.open)}><summary>정글러 기록 자세히 보기</summary>{open&&<JungleComparison match={match}/>}</details>;
}

export default function Home(){
 const [matches,setMatches]=useState<Match[]>(demoMatches),[index,setIndex]=useState(0),[demo,setDemo]=useState(true),[riotId,setRiotId]=useState(''),[region,setRegion]=useState('KR'),[query,setQuery]=useState<Query|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[cooldown,setCooldown]=useState(0),[tab,setTab]=useState<'matches'|'history'>('matches');
 const lock=useRef(false),linked=useRef(false),fileInput=useRef<HTMLInputElement>(null),detail=useRef<HTMLDivElement>(null);
 const personal=useBrowserPersonalModel(),progress=usePreferenceProgress(personal.userId);
 const predictions=useMemo(()=>matches.map(match=>predictMvp(match,undefined,personal.activePersonalModel)),[matches,personal.activePersonalModel]);
 const match=matches[index],prediction=predictions[index];
 const saved=progress.getRecord(match.metadata.matchId,demo);
 const records=progress.records.filter(r=>!r.synthetic);
 const trainingRecords=personal.userId?personalTrainingRecords(progress.records,personal.userId):[];
 const trainedModel=personal.compatible?personal.workspace?.personalModel??null:null;
 const pending=trainingRecords.filter(r=>!recordWasTrained(r,trainedModel)).length;
 const needsTraining=trainingRecords.length>0&&(!trainedModel||pending>0||trainedModel.trainingMatches!==trainingRecords.length);
 function selectMatch(next:number){setIndex(next);if(window.matchMedia('(max-width:760px)').matches)requestAnimationFrame(()=>detail.current?.scrollIntoView({behavior:'smooth',block:'start'}));}
 useEffect(()=>{if(cooldown<=0)return;const timer=setTimeout(()=>setCooldown(v=>Math.max(0,v-1)),1000);return ()=>clearTimeout(timer);},[cooldown]);
 useEffect(()=>{if(linked.current)return;linked.current=true;const q=new URLSearchParams(window.location.search),id=q.get('riotId'),r=q.get('region')??'KR';if(id&&['KR','JP','NA','EUW'].includes(r)){setRiotId(id);setRegion(r);void search(undefined,id,r);}},[]);
 async function fetchPage(id:string,r:string,start:number){
  const response=await fetch('/api/matches?'+new URLSearchParams({riotId:id,region:r,start:String(start)}));
  const data=await response.json() as MatchPage;
  if(!response.ok){if(response.status===429){const seconds=Number(response.headers.get('Retry-After')??60);setCooldown(Number.isFinite(seconds)&&seconds>0?Math.ceil(seconds):60);}throw Error(data.error??'경기 기록을 가져오지 못했습니다.');}
  if(!data.pagination||!Number.isSafeInteger(data.pagination.nextStart)||data.pagination.nextStart<start||typeof data.pagination.hasMore!=='boolean')throw Error('경기 목록의 조회 위치를 확인하지 못했습니다.');
  return data as MatchPage&{pagination:NonNullable<MatchPage['pagination']>};
 }
 async function search(e?:React.FormEvent,id=riotId,r=region){
  e?.preventDefault();if(lock.current||cooldown>0)return;lock.current=true;setBusy(true);setMessage('');
  try{const data=await fetchPage(id,r,0),safe=(data.matches??[]).filter(validMatch);if(!safe.length)throw Error('평가 가능한 최근 솔로 랭크 경기가 없습니다.');
   setMatches(safe);setIndex(0);setDemo(false);setTab('matches');setQuery({riotId:data.account?`${data.account.gameName}#${data.account.tagLine}`:id,region:r,...data.pagination});setMessage(`${data.account?.gameName??id}님의 최근 ${safe.length}경기를 불러왔습니다.`);
   const url=new URL(window.location.href);url.searchParams.set('riotId',id);url.searchParams.set('region',r);window.history.replaceState(null,'',url);
  }catch(error){setMessage(error instanceof Error?error.message:'검색에 실패했습니다.');}finally{lock.current=false;setBusy(false);}
 }
 async function loadMore(){
  if(lock.current||!query?.hasMore||cooldown>0)return;lock.current=true;setBusy(true);setMessage('');
  try{const data=await fetchPage(query.riotId,query.region,query.nextStart),safe=(data.matches??[]).filter(validMatch),known=new Set(matches.map(m=>m.metadata.matchId));
   setMatches(previous=>[...new Map([...previous,...safe].map(m=>[m.metadata.matchId,m])).values()]);setQuery({...query,...data.pagination});
   setMessage(safe.some(m=>!known.has(m.metadata.matchId))?'이전 경기와 AI MVP를 추가했습니다.':data.pagination.hasMore?'평가 가능한 경기가 없는 구간입니다. 다음 구간을 조회할 수 있습니다.':'더 제공되는 경기 기록이 없습니다.');
  }catch(error){setMessage(error instanceof Error?error.message:'추가 조회에 실패했습니다.');}finally{lock.current=false;setBusy(false);}
 }
 function showDemo(){if(lock.current)return;setDemo(true);setMatches(demoMatches);setIndex(0);setQuery(null);setTab('matches');setMessage('가상의 예시 경기입니다. 실제 전적과 학습 데이터에 포함되지 않습니다.');window.history.replaceState(null,'',window.location.pathname);}
 async function importMatches(file?:File){
  if(!file||lock.current)return;
  try{if(file.size>10*1024*1024)throw Error('10MB 이하 JSON 파일을 선택해 주세요.');const data=JSON.parse(await file.text()),arr=Array.isArray(data)?data:Array.isArray(data.matches)?data.matches:[data];
   if(!arr.length||arr.length>5000||!arr.every(validMatch))throw Error('10명이 포함된 Match-V5 경기 JSON이 필요합니다.');
   setMatches([...new Map<string,Match>(arr.map((m:Match)=>[m.metadata.matchId,m])).values()]);setIndex(0);setDemo(false);setQuery(null);setTab('matches');setMessage('저장된 경기 기록을 불러왔습니다. 새로 검색한 최근 전적과 구분해서 확인하세요.');window.history.replaceState(null,'',window.location.pathname);
  }catch(error){setMessage(error instanceof Error?error.message:'파일을 불러오지 못했습니다.');}
 }
 function backup(){
  try{const payload=exportWorkspace(localStorage);if(!payload.records.length&&!payload.browserWorkspace.personalModel)throw Error('백업할 실제 경기 선택이나 개인 모델이 없습니다.');
   const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`mvp-preferences-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setMessage(`실제 경기 ${payload.records.length}개의 선택과 브라우저 모델 정보를 백업했습니다.`);
  }catch(error){setMessage(error instanceof Error?error.message:'백업하지 못했습니다.');}
 }
 function openRecord(id:string){const record=records.find(r=>r.matchId===id);if(!record)return;const at=matches.findIndex(m=>m.metadata.matchId===id);if(at>=0&&!demo)setIndex(at);else{setMatches([record.match]);setIndex(0);setDemo(false);setQuery(null);}setTab('matches');}
 return <div className="app-shell match-app"><aside className="sidebar"><a href="/" className="brand">ROLE<span>.GG</span><i>LAB</i></a><p className="side-caption">YOUR GAME. YOUR MVP.</p><div className="nav-label">WORKSPACE</div><button className={'nav-item '+(tab==='matches'?'active':'')} onClick={()=>setTab('matches')}><Activity size={18}/> 최근 전적</button><button className={'nav-item '+(tab==='history'?'active':'')} onClick={()=>setTab('history')}><History size={18}/> 내 정정 기록</button><a className="nav-item" href="/lab"><SlidersHorizontal size={18}/> 통계 실험실</a><div className="side-bottom"><span className="dot"/> MVP FEEDBACK<p>경기를 확인하고,<br/>내 기준을 남기세요.</p><small>기본 AI 모델 연결 · 정정 수집 중</small></div></aside>
 <div className="main-shell"><header className="topbar"><span>ROLE.GG <em>/</em><b>{tab==='matches'?'최근 전적':'내 정정 기록'}</b></span><div><span className="pill">개인 프로젝트</span><span className="avatar">R</span></div></header><main>
 <div className="heading"><div><div className="eyebrow">LEAGUE OF LEGENDS · YOUR MVP</div><h1>경기의 MVP, 내 기준으로.</h1><p>최근 전적과 AI의 선택을 확인하고, 다르게 생각한 경기만 정정하세요.</p></div><button type="button" className="button secondary" disabled={busy} onClick={showDemo}>예시 경기 보기 <ArrowUpRight size={15}/></button></div>
 <form className="search-form" onSubmit={search}><select aria-label="서버" value={region} onChange={e=>setRegion(e.target.value)}>{['KR','JP','NA','EUW'].map(r=><option key={r}>{r}</option>)}</select><Search size={19}/><input aria-label="Riot ID" value={riotId} required maxLength={100} onChange={e=>setRiotId(e.target.value)} placeholder="소환사 이름#태그를 입력하세요"/><button className="button primary" disabled={busy||cooldown>0}>{busy?'불러오는 중…':cooldown>0?`${cooldown}초 후 검색`:'전적 검색'}<ArrowUpRight size={15}/></button></form>
 {message&&<div className="notice" role="status">{message}</div>}
 <div className="mode-banner"><Info size={16}/><span>{demo?<><b>예시 모드</b> · 가상 경기입니다. AI 모델의 작동과 정정을 연습할 수 있습니다.</>:<><b>{query?'실제 최근 전적':'저장된 경기'}</b> · {query?.riotId??'불러온 경기 기록'} · 솔로 랭크 중심</>}</span><button type="button" disabled={busy} onClick={()=>fileInput.current?.click()}><Upload size={12}/> 경기 JSON 불러오기</button></div>
 <div className="mobile-workspace"><button className={tab==='matches'?'selected':''} onClick={()=>setTab('matches')}>최근 전적</button><button className={tab==='history'?'selected':''} onClick={()=>setTab('history')}>내 정정 기록</button></div>
 <PersonalModelPanel ready={personal.ready&&progress.ready} busy={personal.busy} supported={personal.supported} active={!!personal.activePersonalModel} model={personal.workspace?.personalModel??null} compatible={personal.compatible} count={trainingRecords.length} pending={pending} needsTraining={needsTraining} error={personal.error||progress.error} status={personal.status} onTrain={()=>void personal.train()} onUsePersonal={personal.usePersonal}/>
 {tab==='history'?<section className="panel feedback-history"><div className="section-heading"><div><div className="eyebrow">MY MVP FEEDBACK</div><h2>내 정정 기록</h2></div><button className="button secondary" disabled={!progress.ready||!personal.ready||(!records.length&&!personal.workspace?.personalModel)} onClick={backup}><Download size={14}/> 기록·모델 백업</button></div><p className="muted">실제 경기 선택 {records.length}개 · AI 정정 {progress.correctionCount}개 · 새로 반영할 선택 {pending}개. {personal.activePersonalModel?'학습한 개인 가중치를 추천에 사용합니다.':'현재 기본 모델을 사용합니다.'}</p>
  {progress.error&&<p className="preference-error" role="alert">{progress.error}</p>}
  {!records.length?<div className="feedback-empty"><History size={28}/><h3>아직 실제 경기 정정 기록이 없어요.</h3><p>전적을 검색하고, 생각과 다른 MVP를 정정해 보세요.</p><button className="button secondary" onClick={()=>setTab('matches')}>전적 확인하기</button></div>:<div className="feedback-records">{records.map(record=>{const own=record.match.info.participants.find(p=>p.participantId===record.selectedParticipantId)!,ai=record.match.info.participants.find(p=>p.participantId===record.recommendation?.participantId);return <article className="feedback-record" key={record.matchId}><div><span className="muted">{gameDate(record.match)} · {duration(record.match)} · {record.matchId}</span><h3>내 MVP · {own.riotIdGameName??own.championName} <small>{own.championName}</small></h3><p>{record.recommendation?.kind==='learned-ranking'?`정정 당시 AI: ${ai?.riotIdGameName??ai?.championName} · ${record.recommendation.modelVersion}`:'기존에 직접 저장한 선택 기록입니다.'}</p>{record.reason&&<p className="feedback-reason">{record.reason}</p>}</div><div><span className="pill">{feedbackKind(record)==='correction'?'정정':feedbackKind(record)==='agreement'?'AI 선택 유지':'이전 선택'} · {recordWasTrained(record,trainedModel)?'학습 완료':'학습 대기'}</span><button className="button secondary" onClick={()=>openRecord(record.matchId)}>경기 보기</button></div></article>;})}</div>}
  <p className="review-footnote">이 브라우저에 저장된 기록입니다. 브라우저 데이터 삭제에 대비해 백업할 수 있습니다. 예시 선택은 이 목록과 학습용 백업에서 제외합니다.</p>
 </section>:<div className="matches-workspace"><section className="recent-matches" aria-labelledby="recent-matches-title"><div className="section-heading"><h2 id="recent-matches-title">{demo?'예시 경기':'경기 목록'}</h2><span className="muted">{matches.length}경기</span></div><p className="recent-description">경기를 선택하면 AI MVP와 10명의 기록을 확인할 수 있어요.</p><div className="recent-list">{matches.map((m,i)=>{
  const ai=m.info.participants.find(p=>p.participantId===predictions[i].recommendation!.participantId)!,ownPick=progress.getRecord(m.metadata.matchId,demo),choice=ownPick&&m.info.participants.find(p=>p.participantId===ownPick.selectedParticipantId);
  const own=query&&m.info.participants.find(p=>normalize(`${p.riotIdGameName}#${p.riotIdTagline}`)===normalize(query.riotId));
  return <button type="button" className={'recent-match '+(i===index?'current':'')} key={m.metadata.matchId} aria-current={i===index?'true':undefined} aria-label={`경기 ${i+1} · ${duration(m)} 상세 보기`} onClick={()=>selectMatch(i)}><span className="match-row-meta"><span className={own?(own.win?'win':'loss'):'muted'}>{own?(own.win?'승리':'패배'):'솔로 랭크'}</span><span>{gameDate(m)} · {duration(m)}</span></span><span className="recent-mvp"><Trophy size={15}/><span><small>AI MVP</small><b>{ai.riotIdGameName??ai.championName}</b></span><span className="recent-champion">{ai.championName}</span></span>{own&&<span className="recent-own">{own.championName} · {own.kills}/{own.deaths}/{own.assists}</span>}{choice&&<span className="recent-personal"><Check size={12}/> 내 MVP · {choice.championName}{choice.participantId!==ai.participantId?' · 직접 정정':' · AI와 같음'}</span>}</button>;
 })}</div>{query&&<button className="button secondary full" disabled={busy||!query.hasMore||cooldown>0} onClick={loadMore}>{busy?'불러오는 중…':cooldown>0?`${cooldown}초 후 조회`:query.hasMore?'이전 경기 5개 더 보기':'더 불러올 경기 없음'}</button>}<p className="recent-note">동의하는 경기는 그대로 두어도 됩니다.<br/>정정한 경기만 내 기록에 저장하세요.</p></section>
 <div ref={detail} className="match-detail"><div className="detail-caption"><span>{match.metadata.matchId}</span><span>패치 {match.info.gameVersion.split('.').slice(0,2).join('.')} · {duration(match)}</span></div>
 <MvpReview key={`${match.metadata.matchId}-${demo}`} match={match} synthetic={demo} recommendation={prediction.recommendation!} saved={saved} ready={progress.ready&&personal.ready&&!personal.busy} storageError={progress.error} userId={personal.userId} trained={!!saved&&recordWasTrained(saved,trainedModel)} personalActive={!!personal.activePersonalModel}/>
 <section className="panel match-players"><div className="section-heading"><h3>플레이어 기록</h3><span className="muted">AI 선정 순위</span></div><div className="table-wrap"><table><thead><tr><th>플레이어 / 챔피언</th><th>포지션</th><th>K / D / A</th><th>딜량</th><th>시야</th></tr></thead><tbody>{prediction.ranking.map((row,i)=>{const p=match.info.participants.find(p=>p.participantId===row.participantId)!;return <tr key={p.participantId}><td><div className="record-player"><span className={'rank '+(i===0?'ai-rank':'')}>{i===0?<Trophy size={14}/>:i+1}</span><span><b>{p.riotIdGameName??p.championName}</b><small>{p.championName}{saved?.selectedParticipantId===p.participantId?' · 내 MVP':''}</small></span></div></td><td>{roleNames[p.teamPosition as Role]??'미분류'}</td><td className="kda">{p.kills}/{p.deaths}/{p.assists}</td><td>{p.totalDamageDealtToChampions.toLocaleString()}</td><td>{p.visionScore}</td></tr>;})}</tbody></table></div><p className="table-footnote">현재 모델: {personal.activePersonalModel?'내 선택을 학습한 개인 가중치':'기본 가중치'}. AI 순위와 내가 직접 고른 MVP는 구분합니다.</p></section>
 <OptionalJungle key={match.metadata.matchId} match={match}/>
 </div></div>}
 <details className="panel model-information"><summary><Info size={14}/> 현재 MVP 선정 방식과 학습 상태</summary><p>기본 모델 {activeMvpModel.version} · lol.ps MVP {activeMvpModel.trainingMatches}경기로 학습한 순위 모델입니다. {activeMvpModel.comparison}를 사용합니다. 가중치와 같은 포지션의 비교 기준은 같은 학습 경기에서 만들었습니다.</p><p>현재 사용: {personal.activePersonalModel?`개인 모델 ${personal.activePersonalModel.version}`:'기본 모델'}. 내 선택을 반영하면 같은 비교 기준 위에서 개인 가중치를 학습하고 다른 경기에도 적용합니다. 새로고침해도 유지되며 기본 모델로 언제든 돌아갈 수 있습니다.</p><p>실제 경기에서 저장한 최신 선택을 학습합니다. 예시 기록과 다른 임시 사용자의 기록은 제외하며, 이유 텍스트는 학습에 쓰지 않습니다. 다시 반영할 때는 기본 모델에서 다시 계산해 같은 정정을 중복 누적하지 않습니다. 학습 연결은 성능 개선의 증거가 아니며, 경기 장면을 직접 이해하지는 못합니다.</p><p>로그인과 서버 동기화는 아직 없습니다. 임시 사용자 ID·개인 가중치·정정 기록은 현재 브라우저에 저장됩니다. 자동 재학습과 포지션별 가중치 조정은 적용하지 않습니다.</p><a href="/lab">기존 백분위·역할 가중치 실험실 열기 ↗</a></details>
 <footer><span>ROLE.GG LAB · MY MVP</span><span>{personal.activePersonalModel?'내 학습 모델 사용 중':'기본 AI 모델 사용 중'}</span><p>ROLE.GG is not endorsed by Riot Games and does not reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.</p></footer><input hidden ref={fileInput} type="file" accept=".json,application/json" onChange={e=>{void importMatches(e.target.files?.[0]);e.target.value='';}}/>
 </main></div></div>;
}
