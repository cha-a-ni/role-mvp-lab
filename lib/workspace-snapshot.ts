import {parseWorkspace} from './browser-workspace';
import type {BrowserWorkspace} from './browser-workspace';
import {makePreference,parsePreferenceStore} from './preferences';
import type {PreferenceRecord} from './preferences';

export const maxWorkspaceBytes=1_000_000;
export const maxWorkspaceRecords=200;
export type WorkspaceSnapshot={schemaVersion:1;workspace:BrowserWorkspace;records:PreferenceRecord[]};
export type RemoteWorkspace={revision:number;data:WorkspaceSnapshot|null;updatedAt:string|null};

// Shared by the API and browser: validate ownership, then whitelist fields.
// Extra raw Riot fields (e.g. PUUIDs) and client-supplied secret-like fields
// must never become part of the server's saved document.
export function cleanSnapshot(value:unknown,userId:string):WorkspaceSnapshot{
 const input=value as WorkspaceSnapshot;
 if(!input||input.schemaVersion!==1)throw Error('저장 형식이 올바르지 않습니다.');
 const workspace=parseWorkspace(JSON.stringify(input.workspace));
 if(workspace.userId!==userId)throw Error('저장할 모델의 사용자 정보가 일치하지 않습니다.');
 const records=parsePreferenceStore(JSON.stringify({schemaVersion:1,records:input.records})).records;
 if(records.length>maxWorkspaceRecords)throw Error(`현재는 계정당 ${maxWorkspaceRecords}개의 선택까지 저장할 수 있습니다.`);
 const seen=new Set<string>();
 const clean=records.map(record=>{
  if(record.userId!==userId)throw Error('다른 사용자의 선택을 저장할 수 없습니다.');
  if(record.matchId.length>100)throw Error('경기 ID가 너무 깁니다.');
  const key=`${record.synthetic}:${record.matchId}`;
  if(seen.has(key))throw Error('같은 경기의 선택이 중복되어 있습니다.');seen.add(key);
  const next=makePreference(record.match,record.selectedParticipantId,record.reason,record.synthetic,record.recommendation,undefined,record.createdAt,userId);
  return {...next,updatedAt:record.updatedAt};
 }).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.matchId.localeCompare(b.matchId));
 const m=workspace.personalModel;
 if(m&&(m.sources.length>maxWorkspaceRecords||m.sources.some(s=>s.matchId.length>100)))throw Error('개인 모델의 학습 기록이 저장 한도를 초과했습니다.');
 const personalModel=m?{
  schemaVersion:m.schemaVersion,kind:m.kind,version:m.version,userId,
  baseModelVersion:m.baseModelVersion,referenceVersion:m.referenceVersion,trainedAt:m.trainedAt,
  offsets:m.offsets,trainingMatches:m.trainingMatches,trainingPairs:m.trainingPairs,
  epochs:m.epochs,learningRate:m.learningRate,l2:m.l2,
  sources:m.sources.map(s=>({matchId:s.matchId,selectedParticipantId:s.selectedParticipantId,updatedAt:s.updatedAt})),
 }:null;
 const result:WorkspaceSnapshot={schemaVersion:1,workspace:{schemaVersion:1,userId,createdAt:workspace.createdAt,usePersonalModel:workspace.usePersonalModel,personalModel},records:clean};
 if(new TextEncoder().encode(JSON.stringify(result)).length>maxWorkspaceBytes)throw Error('계정 저장 용량 1MB를 초과했습니다. 기존 서버 기록은 유지합니다.');
 return result;
}
export function emptySnapshot(userId:string):WorkspaceSnapshot{
 return {schemaVersion:1,workspace:{schemaVersion:1,userId,createdAt:new Date().toISOString(),usePersonalModel:false,personalModel:null},records:[]};
}
export function readRemoteWorkspace(value:unknown,userId:string):RemoteWorkspace{
 const r=value as RemoteWorkspace;
 if(!r||!Number.isSafeInteger(r.revision)||r.revision<0||r.data===undefined)throw Error('서버 저장 정보를 확인하지 못했습니다.');
 if(r.data===null){if(r.revision!==0||r.updatedAt!==null)throw Error('서버 저장 버전이 올바르지 않습니다.');return {revision:0,data:null,updatedAt:null};}
 if(r.revision<1||typeof r.updatedAt!=='string'||!Number.isFinite(Date.parse(r.updatedAt)))throw Error('서버 저장 버전이 올바르지 않습니다.');
 return {revision:r.revision,data:cleanSnapshot(r.data,userId),updatedAt:r.updatedAt};
}
