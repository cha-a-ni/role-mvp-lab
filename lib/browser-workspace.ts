import {exportPreferences,parsePreferenceStore,preferenceStorageKey} from './preferences';
import {ownedPreferences,parseBrowserPersonalModel} from './browser-personal-model';
import type {BrowserPersonalModel} from './browser-personal-model';

export const workspaceKey='role-mvp-workspace-v1';
export type BrowserWorkspace={schemaVersion:1;userId:string;createdAt:string;usePersonalModel:boolean;personalModel:BrowserPersonalModel|null};
export type WorkspaceStorage=Pick<Storage,'getItem'|'setItem'>;
export function parseWorkspace(raw:string):BrowserWorkspace{
 const w=JSON.parse(raw) as BrowserWorkspace;
 if(w?.schemaVersion!==1||typeof w.userId!=='string'||!w.userId||w.userId.length>100||!Number.isFinite(Date.parse(w.createdAt))||typeof w.usePersonalModel!=='boolean')throw Error('브라우저 사용자 정보를 읽지 못했습니다. 기존 기록은 덮어쓰지 않았습니다.');
 if(w.personalModel!==null){
  parseBrowserPersonalModel(w.personalModel);
  if(w.personalModel.userId!==w.userId)throw Error('개인 모델의 사용자 정보가 일치하지 않습니다.');
 }else if(w.usePersonalModel)throw Error('사용할 개인 모델이 없습니다.');
 return w;
}
export function saveWorkspace(storage:WorkspaceStorage,workspace:BrowserWorkspace){
 const raw=JSON.stringify(workspace);
 parseWorkspace(raw);
 storage.setItem(workspaceKey,raw);
 return workspace;
}
export function loadWorkspace(storage:WorkspaceStorage,createId:()=>string,now=new Date().toISOString()){
 const raw=storage.getItem(workspaceKey);
 if(raw!==null)return parseWorkspace(raw);
 // Corrupted preference records must not be replaced during workspace setup.
 parsePreferenceStore(storage.getItem(preferenceStorageKey));
 return saveWorkspace(storage,{schemaVersion:1,userId:createId(),createdAt:now,usePersonalModel:false,personalModel:null});
}
export function exportWorkspace(storage:WorkspaceStorage){
 const raw=storage.getItem(workspaceKey);
 if(raw===null)throw Error('브라우저 사용자 정보가 없습니다.');
 const workspace=parseWorkspace(raw);
 const records=ownedPreferences(parsePreferenceStore(storage.getItem(preferenceStorageKey)).records,workspace.userId);
 return {...exportPreferences(records),browserWorkspace:workspace};
}
