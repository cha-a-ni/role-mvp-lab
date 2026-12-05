'use client';
import {createContext,useContext,useEffect,useMemo,useRef,useState} from 'react';
import type {AuthSession} from '../lib/auth-types';
import {accountStorageKey,createAccountStorage} from '../lib/account-storage';
import type {AccountStorage} from '../lib/account-storage';
import {createServerWorkspace,serverStorageKey} from '../lib/server-workspace';
import type {ServerWorkspaceController,SyncState} from '../lib/server-workspace';

type Account=AuthSession&{ready:boolean;error:string;storage:AccountStorage|null;storageKey:(key:string)=>string;retry:()=>void;sync:SyncState|null;retrySync:()=>void;resolveSync:(choice:'server'|'local')=>void};
const Context=createContext<Account|null>(null);
export function AccountProvider({children}:{children:React.ReactNode}){
 const [session,setSession]=useState<AuthSession|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 const identity=useRef<string|undefined>(undefined);
 const controller=useRef<ServerWorkspaceController|null>(null);
 const [server,setServer]=useState<{userId:string;storage:AccountStorage}|null>(null),[sync,setSync]=useState<SyncState|null>(null),[syncAttempt,setSyncAttempt]=useState(0);
 useEffect(()=>{
  let alive=true,checking=false;
  async function read(){
   if(checking)return;checking=true;
   try{
    const response=await fetch('/api/auth/session',{cache:'no-store',signal:AbortSignal.timeout(10_000)});
    if(!response.ok)throw Error();
    const data=await response.json() as AuthSession;
    if(typeof data.configured!=='boolean'||(data.user!==null&&(!data.user||typeof data.user.id!=='string'||!/^google:[\w-]{43}$/.test(data.user.id)||typeof data.user.name!=='string')))throw Error();
    if(!alive)return;
    const next=data.user?.id??'guest';
    // A full reload drops old component state and pending edits when another
    // tab changes the session; it never moves one account's data to another.
    if(identity.current!==undefined&&identity.current!==next){window.location.reload();return;}
    identity.current=next;setSession(data);setError('');
   }catch{if(alive){setSession(null);setError('로그인 상태를 확인하지 못했습니다. 다시 시도해 주세요.');}}
   finally{checking=false;}
  }
  const onFocus=()=>void read();
  void read();window.addEventListener('focus',onFocus);
  const interval=setInterval(()=>void read(),60_000);
  return ()=>{alive=false;window.removeEventListener('focus',onFocus);clearInterval(interval);};
 },[attempt]);
 const id=session?.user?.id??null;
 const local=useMemo(()=>({getItem:(key:string)=>window.localStorage.getItem(key),setItem:(key:string,value:string)=>window.localStorage.setItem(key,value)}),[]);
 const guest=useMemo(()=>createAccountStorage(local,null),[local]);
 useEffect(()=>{
  setServer(null);setSync(null);
  if(!session||!id)return;
  let alive=true;
  setSync({phase:'loading',message:'서버 기록을 불러오는 중입니다.',updatedAt:null});
  let active:ServerWorkspaceController;
  try{
   active=createServerWorkspace({local,userId:id,fetcher:fetch,onState:state=>{if(alive)setSync(state);},onChange:()=>{
    if(alive){window.dispatchEvent(new Event('mvp-model-updated'));window.dispatchEvent(new Event('mvp-preferences-updated'));}
   }});
   controller.current=active;
   void active.init().then(()=>{if(alive)setServer({userId:id,storage:active.storage});}).catch(()=>{});
  }catch(e){setSync({phase:'error',message:e instanceof Error?e.message:'서버 저장 공간을 열지 못했습니다.',updatedAt:null});return;}
  const changed=(event:StorageEvent)=>{if(event.key===serverStorageKey('role-mvp-workspace-v1',id)||event.key===null)active.externalChange();};
  window.addEventListener('storage',changed);
  return ()=>{alive=false;active.dispose();controller.current=null;window.removeEventListener('storage',changed);};
 },[id,!!session,syncAttempt,local]);
 const storage=session?(id?(server?.userId===id?server.storage:null):guest):null;
 const value:Account={user:session?.user??null,configured:session?.configured??false,ready:!!session,error,storage,storageKey:key=>id?serverStorageKey(key,id):accountStorageKey(key,null),retry:()=>setAttempt(v=>v+1),sync:id?sync:null,retrySync:()=>{if(server?.userId===id)void controller.current?.retry();else setSyncAttempt(v=>v+1);},resolveSync:choice=>{void controller.current?.resolve(choice);}};
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useAccount(){const value=useContext(Context);if(!value)throw Error('AccountProvider is required');return value;}
