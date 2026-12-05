import {handleAuth} from '../../../../lib/google-auth';
export const dynamic='force-dynamic';
export function POST(request:Request){return handleAuth(request,'logout');}
