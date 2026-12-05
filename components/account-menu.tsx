'use client';
import {useEffect,useState} from 'react';
import {useAccount} from './account-provider';
export function AccountMenu(){
 const account=useAccount();
 const [loginPath,setLoginPath]=useState('/login');
 useEffect(()=>{setLoginPath('/login?'+new URLSearchParams({returnTo:window.location.pathname+window.location.search+window.location.hash}));},[]);
 if(account.error)return <div className="account-menu"><span role="alert">로그인 상태 확인 실패</span><button type="button" className="button secondary" onClick={account.retry}>다시 시도</button></div>;
 if(!account.ready)return <span className="account-loading" role="status">로그인 확인 중…</span>;
 return <div className="account-menu">{account.user?<><span className="account-name" title={account.user.name}>{account.user.name}님</span><form action="/api/auth/logout" method="post"><button className="button secondary" type="submit">로그아웃</button></form></>:<><span className="account-guest">게스트</span><a className="button secondary" href={loginPath}>Google로 로그인</a></>}</div>;
}
