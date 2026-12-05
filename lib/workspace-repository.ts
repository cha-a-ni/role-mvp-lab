import type {RemoteWorkspace,WorkspaceSnapshot} from './workspace-snapshot';
import {cleanSnapshot} from './workspace-snapshot';
export interface WorkspaceRepository{
 read(userId:string):Promise<RemoteWorkspace>;
 write(userId:string,expectedRevision:number,data:WorkspaceSnapshot):Promise<RemoteWorkspace|null>;
}
export function d1WorkspaceRepository(db:D1Database):WorkspaceRepository{
 return {
  async read(userId){
   const row=await db.prepare('SELECT revision, payload, updated_at FROM account_workspaces WHERE user_id = ?1').bind(userId).first<{revision:number;payload:string;updated_at:string}>();
   return row?{revision:row.revision,data:cleanSnapshot(JSON.parse(row.payload),userId),updatedAt:row.updated_at}:{revision:0,data:null,updatedAt:null};
  },
  async write(userId,expectedRevision,data){
   const now=new Date().toISOString(),payload=JSON.stringify(data);
   const statement=expectedRevision===0
    ?db.prepare('INSERT INTO account_workspaces (user_id, revision, payload, updated_at) VALUES (?1, 1, ?2, ?3) ON CONFLICT(user_id) DO NOTHING RETURNING revision').bind(userId,payload,now)
    :db.prepare('UPDATE account_workspaces SET revision = revision + 1, payload = ?1, updated_at = ?2 WHERE user_id = ?3 AND revision = ?4 RETURNING revision').bind(payload,now,userId,expectedRevision);
   const row=await statement.first<{revision:number}>();
   return row?{revision:row.revision,data,updatedAt:now}:null;
  },
 };
}
