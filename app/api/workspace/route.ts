import {authenticatedUser} from '../../../lib/google-auth';
import {runtimeDatabase,runtimeValue} from '../../../lib/runtime-env';
import {d1WorkspaceRepository} from '../../../lib/workspace-repository';
import {handleWorkspaceRequest} from '../../../lib/workspace-api';
export const dynamic='force-dynamic';
async function handle(request:Request){
 const user=await authenticatedUser(request),db=runtimeDatabase();
 return handleWorkspaceRequest(request,{user,repository:db?d1WorkspaceRepository(db):null,origin:runtimeValue('AUTH_ORIGIN')});
}
export const GET=handle;
export const PUT=handle;
