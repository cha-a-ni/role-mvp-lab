import type {Match} from './evaluation';
import {validMatch} from './evaluation';
import type {PreferenceRecord} from './preferences';
import type {RankingExample} from './preference-model';
type Evidence={riotId:string;kda:number[];badges:string[];participantId:number};
export type LolpsLabel={matchId:string;selectedParticipantId:number;aceParticipantId:number|null;source:{provider:'lol.ps';label:'MVP';url:string;observedAt:string;matchVerification:string;duration:string;evidence:Evidence[]};match:Match};
export type LolpsDataset={schemaVersion:1;target:'lolps-mvp';source:'lol.ps';records:LolpsLabel[]};
const normalize=(s:string)=>s.normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/\s*#\s*/g,'#').replace(/\s+/g,' ').trim();
export function parseLolpsDataset(input:unknown):LolpsDataset{
 const d=input as LolpsDataset;
 if(d?.schemaVersion!==1||d.target!=='lolps-mvp'||d.source!=='lol.ps'||!Array.isArray(d.records)||!d.records.length)throw Error('lol.ps MVP 전용 데이터셋이 필요합니다.');
 const seen=new Set<string>();
 for(const r of d.records){
  if(!validMatch(r.match)||r.matchId!==r.match.metadata.matchId||seen.has(r.matchId))throw Error('잘못되거나 중복된 경기입니다.');seen.add(r.matchId);
  if(r.source?.provider!=='lol.ps'||r.source.label!=='MVP'||!Number.isFinite(Date.parse(r.source.observedAt)))throw Error('라벨 출처가 올바르지 않습니다.');
  const url=new URL(r.source.url);if(url.protocol!=='https:'||url.hostname!=='lol.ps')throw Error('lol.ps 공개 출처 URL이 필요합니다.');
  const duration=`${Math.floor(r.match.info.gameDuration/60)}:${String(r.match.info.gameDuration%60).padStart(2,'0')}`;
  if(r.source.duration!==duration||r.source.matchVerification!=='exact-duration-and-all-10-riot-ids-and-kda')throw Error('경기 대조 근거가 올바르지 않습니다.');
  const evidence=r.source.evidence;if(!Array.isArray(evidence)||evidence.length!==10||new Set(evidence.map(e=>e.participantId)).size!==10)throw Error('참가자 10명의 대조 근거가 필요합니다.');
  for(const e of evidence){const p=r.match.info.participants.find(p=>p.participantId===e.participantId);if(!p||typeof e.riotId!=='string'||normalize(e.riotId)!==normalize(`${p.riotIdGameName}#${p.riotIdTagline}`)||JSON.stringify(e.kda)!==JSON.stringify([p.kills,p.deaths,p.assists])||!Array.isArray(e.badges))throw Error('참가자 또는 KDA 대조가 일치하지 않습니다.');}
  const mvp=evidence.filter(e=>e.badges.includes('MVP'));
  if(mvp.length!==1||mvp[0].participantId!==r.selectedParticipantId)throw Error('명시적 MVP 배지 한 개가 필요합니다. ACE는 MVP 정답으로 사용하지 않습니다.');
 }
 return d;
}
export function prepareLolpsLearning(dataset:LolpsDataset,personal:PreferenceRecord[]){
 parseLolpsDataset(dataset);
 if(new Set(personal.map(r=>r.matchId)).size!==personal.length)throw Error('개인 선택에 중복 경기가 있습니다.');
 const own=new Map(personal.filter(r=>!r.synthetic).map(r=>[r.matchId,r]));
 const teacher:RankingExample[]=dataset.records.map(r=>({matchId:r.matchId,synthetic:false,selectedParticipantId:r.selectedParticipantId,match:r.match}));
 const corrections=dataset.records.flatMap(r=>{const p=own.get(r.matchId);if(!p||p.selectedParticipantId===r.selectedParticipantId)return [];if(!r.match.info.participants.some(x=>x.participantId===p.selectedParticipantId))throw Error('개인 수정 대상이 해당 경기에 없습니다.');return [{matchId:r.matchId,source:'personal-override' as const,baseParticipantId:r.selectedParticipantId,selectedParticipantId:p.selectedParticipantId,reason:p.reason,match:r.match}];});
 const overrides=new Map(corrections.map(r=>[r.matchId,r]));
 const personalized=teacher.map(r=>({...r,selectedParticipantId:overrides.get(r.matchId)?.selectedParticipantId??r.selectedParticipantId}));
 return {teacher,corrections,personalized,agreed:dataset.records.filter(r=>own.get(r.matchId)?.selectedParticipantId===r.selectedParticipantId).length};
}
