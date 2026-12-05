import {handleAuth} from '../../../../../lib/google-auth';
export const dynamic='force-dynamic';
export function GET(request:Request){return handleAuth(request,'callback');}
