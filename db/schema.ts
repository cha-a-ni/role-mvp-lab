import {integer,sqliteTable,text} from 'drizzle-orm/sqlite-core';

// One atomic snapshot per authenticated account. Revision prevents an older
// browser/tab from silently replacing newer corrections or model weights.
export const accountWorkspaces=sqliteTable('account_workspaces',{
 userId:text('user_id').primaryKey(),
 revision:integer('revision').notNull(),
 payload:text('payload').notNull(),
 updatedAt:text('updated_at').notNull(),
});
