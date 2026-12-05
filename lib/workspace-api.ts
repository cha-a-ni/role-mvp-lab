import type {AuthUser} from './auth-types';
import type {WorkspaceRepository} from './workspace-repository';
import {cleanSnapshot,maxWorkspaceBytes} from './workspace-snapshot';
function json(body:unknown,status=200){return Response.json(body,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});}
async function limitedJson(request:Request){
 if(Number(request.headers.get('content-length'))>maxWorkspaceBytes)throw Error('too_large');
 const reader=request.body?.getReader();if(!reader)throw Error('invalid_json');
 let size=0;const chunks:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxWorkspaceBytes){await reader.cancel();throw Error('too_large');}chunks.push(value);}}
 finally{reader.releaseLock();}
 const body=new Uint8Array(size);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.byteLength;}
 return JSON.parse(new TextDecoder().decode(body));
}
export async function handleWorkspaceRequest(request:Request,{user,repository,origin}:{user:AuthUser|null;repository:WorkspaceRepository|null;origin:string|undefined}){
 if(!user)return json({error:'로그인이 필요합니다.'},401);
 const url=new URL(request.url);
 if(url.search)return json({error:'사용자 ID 등의 조회 매개변수는 받지 않습니다.'},400);
 if(!['GET','PUT'].includes(request.method))return json({error:'허용되지 않는 요청입니다.'},405);
 if(!origin||url.origin!==origin||request.method==='PUT'&&request.headers.get('origin')!==origin)return json({error:'잘못된 요청 출처입니다.'},403);
 if(!repository)return json({error:'서버 데이터베이스가 연결되지 않았습니다.'},503);
 if(request.method==='GET'){
  try{return json(await repository.read(user.id));}catch{return json({error:'서버 기록을 불러오지 못했습니다. 기존 기록은 유지합니다.'},503);}
 }
 if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return json({error:'JSON 형식으로 요청해 주세요.'},415);
 let input;
 try{input=await limitedJson(request);}catch(e){return json({error:e instanceof Error&&e.message==='too_large'?'요청이 1MB 저장 한도를 초과했습니다.':'요청 내용을 읽지 못했습니다.'},e instanceof Error&&e.message==='too_large'?413:400);}
 if(!Number.isSafeInteger(input?.revision)||input.revision<0)return json({error:'저장 버전이 올바르지 않습니다.'},400);
 let data;
 try{data=cleanSnapshot(input.data,user.id);}catch(e){return json({error:e instanceof Error?e.message:'저장 형식이 올바르지 않습니다.'},400);}
 try{
  const result=await repository.write(user.id,input.revision,data);
  return result?json(result):json({error:'다른 기기나 탭에서 서버 기록이 변경됐습니다. 최신 기록을 확인해 주세요.'},409);
 }catch{return json({error:'서버에 저장하지 못했습니다. 이 기기의 기록을 보존하고 다시 시도해 주세요.'},503);}
}
