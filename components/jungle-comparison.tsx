import type {Match,Player} from '../lib/evaluation';
import {JungleGrowth} from './jungle-growth';

type Metric={label:string;values:[number|null,number|null];unit?:string;decimals?:number;lower?:boolean;note?:string};
const format=(value:number|null,decimals=0)=>value===null?'기록 없음':value.toLocaleString('ko-KR',{minimumFractionDigits:decimals,maximumFractionDigits:decimals});

export function JungleComparison({match}:{match:Match}){
 const blue=match.info.participants.filter(p=>p.teamId===100&&p.teamPosition==='JUNGLE');
 const red=match.info.participants.filter(p=>p.teamId===200&&p.teamPosition==='JUNGLE');
 if(blue.length!==1||red.length!==1)return <section className="panel jungle-comparison"><h3>정글러 비교</h3><p className="muted">양 팀의 정글 포지션을 한 명씩 확인할 수 없어 비교를 보류합니다.</p></section>;
 const pair:[Player,Player]=[blue[0],red[0]],minutes=match.info.gameDuration/60;
 const values=(get:(p:Player)=>number|null):[number|null,number|null]=>[get(pair[0]),get(pair[1])];
 const kp=(p:Player)=>{const kills=match.info.participants.filter(q=>q.teamId===p.teamId).reduce((sum,q)=>sum+q.kills,0);return kills>0?(p.kills+p.assists)/kills*100:null;};
 const rows:Metric[]=[
  {label:'획득 골드',values:values(p=>p.goldEarned),unit:'G'},
  {label:'CS',values:values(p=>p.totalMinionsKilled+p.neutralMinionsKilled),note:'라인 미니언 + 정글 몬스터'},
  {label:'분당 CS',values:values(p=>(p.totalMinionsKilled+p.neutralMinionsKilled)/minutes),decimals:1},
  {label:'레벨',values:values(p=>p.champLevel??null)},
  {label:'챔피언 피해량',values:values(p=>p.totalDamageDealtToChampions)},
  {label:'킬 관여율',values:values(kp),unit:'%',decimals:1,note:'(킬 + 어시스트) ÷ 팀 전체 킬. 팀 킬이 0이면 계산하지 않음'},
  {label:'데스',values:values(p=>p.deaths),lower:true},
  {label:'시야 점수',values:values(p=>p.visionScore)},
  {label:'와드 설치 / 제거',values:[null,null]},
  {label:'오브젝트 피해량',values:values(p=>p.damageDealtToObjectives),note:'Riot 집계값. 오브젝트 확보나 관여 전체를 뜻하지 않음'},
  {label:'드래곤 처치 관여',values:values(p=>p.challenges?.dragonTakedowns??null),unit:'회',note:'Riot challenges 집계. 미제공 시 기록 없음'},
  {label:'바론 처치 관여',values:values(p=>p.challenges?.baronTakedowns??null),unit:'회',note:'Riot challenges 집계. 미제공 시 기록 없음'},
  {label:'오브젝트 스틸',values:values(p=>p.objectivesStolen??null),unit:'회'},
 ];
 return <section className="panel jungle-comparison" aria-labelledby="jungle-title"><div className="section-heading"><div><div className="eyebrow">JUNGLE · HEAD TO HEAD</div><h2 id="jungle-title">양 팀 정글러 비교</h2></div><span className="pill">최종 기록 · 점수 미산정</span></div>
  <div className="jungle-head"><span className="jungle-axis">경기 전체 기록</span>{pair.map(p=><div key={p.participantId} className={'jungle-player '+(p.teamId===100?'blue-player':'red-player')}><span className={'champ-icon team-'+p.teamId}>{p.championName.slice(0,2)}</span><div><b>{p.riotIdGameName??p.championName}</b><small>{p.championName} · {p.teamId===100?'블루':'레드'} · {p.win?'승리':'패배'}</small><span className="jungle-kda">{p.kills} / {p.deaths} / {p.assists}</span></div></div>)}</div>
  <JungleGrowth match={match} pair={pair}/>
  <h3 className="jungle-final-title">경기 종료 시점 비교</h3>
  <div className="jungle-rows">{rows.map(row=>{
   const [a,b]=row.values,comparable=a!==null&&b!==null,diff=comparable?a-b:0;
   const lead=comparable&&a!==b?(row.lower?(a<b?0:1):(a>b?0:1)):-1;
   const wards=row.label==='와드 설치 / 제거';
   return <div className="jungle-row" key={row.label} data-metric={row.label}><div className="jungle-metric"><span>{row.label}</span>{row.note&&<small>{row.note}</small>}</div>{pair.map((p,i)=>{
    const value=row.values[i];
    return <div key={p.participantId} className={'jungle-value '+(lead===i?'metric-lead':'')}>
     <b>{wards?`${format(p.wardsPlaced??null)} / ${format(p.wardsKilled??null)}`:format(value,row.decimals)}{!wards&&value!==null&&row.unit&&<small>{row.unit}</small>}</b>
     {!wards&&comparable&&i===lead&&<span>{format(Math.abs(diff),row.decimals)}{row.unit==='%'?'%p':row.unit??''} {row.lower?'적음':'많음'}</span>}
    </div>;
   })}</div>;
  })}</div>
  <p className="jungle-note">같은 경기의 기록을 비교합니다. 강조는 수치 차이이며 실력 판정이 아닙니다. 챔피언 역할 차이와 플레이 맥락은 아직 반영하지 않습니다.</p>
 </section>;
}
