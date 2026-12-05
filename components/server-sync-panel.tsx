'use client';
import {useAccount} from './account-provider';
export function ServerSyncPanel(){
 const account=useAccount(),sync=account.sync;
 if(!account.user)return <p className="account-storage-note">게스트 기록은 이 브라우저에 저장합니다. 로그인하면 계정의 서버 기록을 이용할 수 있습니다.</p>;
 return <section className={'server-sync-panel sync-'+(sync?.phase??'loading')} aria-label="계정 서버 저장" aria-live="polite"><div><b>{account.user.name}님의 계정</b><span>{sync?.message??'서버 기록을 확인하고 있습니다.'}</span>{sync?.phase==='saved'&&sync.updatedAt&&<small>마지막 서버 저장 {new Date(sync.updatedAt).toLocaleString('ko-KR')}</small>}</div>
  {sync?.phase==='error'&&<button type="button" className="button secondary" onClick={account.retrySync}>서버 연결 다시 시도</button>}
  {sync?.phase==='conflict'&&<div className="sync-conflict-actions">{!sync.external&&<><p>서버 기록을 불러오면 이 기기 화면을 바꿉니다. 이 기기 기록으로 저장하면 서버 기록 전체를 바꿉니다. 선택 전 기록은 이 브라우저에 복구용으로 보관합니다.</p><button className="button secondary" type="button" onClick={()=>account.resolveSync('server')}>서버 기록 불러오기</button><button className="button secondary" type="button" onClick={()=>account.resolveSync('local')}>이 기기 기록으로 서버 갱신</button></>}<button className="button secondary" type="button" onClick={()=>window.location.reload()}>새로고침</button></div>}
 </section>;
}
