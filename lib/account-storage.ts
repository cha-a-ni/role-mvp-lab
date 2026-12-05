export type AccountStorage=Pick<Storage,'getItem'|'setItem'>;

// Namespaces separate accounts on this browser; they are not server authorization.
// Guest keys stay unchanged so existing choices and models remain available.
export function accountStorageKey(key:string,userId:string|null){
 return userId?`${key}:account:${encodeURIComponent(userId)}`:key;
}
export function createAccountStorage(storage:AccountStorage,userId:string|null):AccountStorage{
 return {
  getItem:key=>storage.getItem(accountStorageKey(key,userId)),
  setItem:(key,value)=>storage.setItem(accountStorageKey(key,userId),value),
 };
}
