'use client';
import {useEffect,useState} from 'react';
import {useAccount} from '../../components/account-provider';
import {safeReturnTo} from '../../lib/auth-cookies';
export default function Login(){
 const account=useAccount(),[returnTo,setReturnTo]=useState('/'),[error,setError]=useState('');
 useEffect(()=>{
  const query=new URLSearchParams(window.location.search);setReturnTo(safeReturnTo(query.get('returnTo')));
  if(query.get('error')==='not_configured')setError('Google 로그인 연결을 준비하고 있습니다.');
  else if(query.has('error'))setError('로그인을 완료하지 못했습니다. 취소했거나 시간이 지났다면 다시 시도해 주세요.');
 },[]);
 return <main className="login-shell"><a className="brand" href="/">ROLE<span>.GG</span><i>LAB</i></a><section className="panel login-card"><div className="eyebrow">YOUR GAME. YOUR MVP.</div><h1>나의 MVP 기준으로 로그인</h1><p>Google 계정으로 나의 정정 기록과 학습 모델을 구분하세요.</p>
  {(error||account.error)&&<p className="preference-error" role="alert">{error||account.error}</p>}
  {!account.ready?<><p role="status">로그인 상태를 확인하고 있습니다.</p>{account.error&&<button className="button secondary" onClick={account.retry}>다시 시도</button>}</>:account.user?<><p className="login-signed-in">{account.user.name}님으로 로그인했어요.</p><a className="button primary" href={returnTo}>전적 보러 가기</a><form method="post" action="/api/auth/logout"><button className="button secondary" type="submit">로그아웃</button></form></>:account.configured?<a className="google-login-button" href={'/api/auth/google?'+new URLSearchParams({returnTo})}>Google로 계속하기</a>:<div className="login-setup" role="status">Google 로그인 연결을 준비하고 있어요.<br/>지금은 게스트로 이용할 수 있습니다.</div>}
  <a className="login-back" href={returnTo}>로그인 없이 전적 보기</a>
  <p className="login-storage-note">로그인하면 정정 기록과 개인 모델을 서버에 저장하고 다른 기기에서도 불러옵니다. 기존 게스트 기록은 그대로 유지하며 계정에 자동으로 합치지 않습니다.</p>
 </section></main>;
}
