/* Frontend-only Firestore-shaped adapter for the demonstration.
 * Authentication remains in Firebase; no collection operation reaches it.
 * Each dashboard loads as its own HTML page, so an in-memory-only Map would
 * reset on every navigation and never see another page's writes. Collections
 * persist to IndexedDB (shared by every page/tab on this origin, with a much
 * higher quota than localStorage -- site proposals embed base64 photos up to
 * ~600KB each, which can exceed localStorage's ~5-10MB origin-wide limit
 * after a handful of submissions) so a record created on one page is still
 * there when another page loads. A BroadcastChannel keeps any already-open
 * page in sync with writes made elsewhere without a reload, since IndexedDB
 * has no equivalent of localStorage's cross-tab "storage" event. */
import { demoRows } from './demo-data.js';

const DB_NAME = 'b2bDemoFirestore';
const DB_VERSION = 1;
const STORE = 'docs';
const LEGACY_STORAGE_PREFIX = 'b2bDemoFirestore:'; // one-time migration from an earlier localStorage-only version

function openDb() {
  return new Promise(resolve => {
    if (typeof indexedDB === 'undefined') { resolve(null); return; }
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const idb = request.result;
        if (!idb.objectStoreNames.contains(STORE)) idb.createObjectStore(STORE, { keyPath: 'path' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}
const dbPromise = openDb();

async function idbGetAll(name) {
  const idb = await dbPromise;
  if (!idb) return null;
  return new Promise(resolve => {
    try {
      const range = IDBKeyRange.bound(`${name}/`, `${name}/￿`);
      const request = idb.transaction(STORE, 'readonly').objectStore(STORE).getAll(range);
      request.onsuccess = () => resolve(request.result.map(row => ({ id: row.path.slice(name.length + 1), value: row.value })));
      request.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}
async function idbPut(name, id, value) {
  const idb = await dbPromise;
  if (!idb) return;
  return new Promise(resolve => {
    try {
      const tx = idb.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ path: `${name}/${id}`, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch (e) { resolve(); }
  });
}
async function idbDelete(name, id) {
  const idb = await dbPromise;
  if (!idb) return;
  return new Promise(resolve => {
    try {
      const tx = idb.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(`${name}/${id}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch (e) { resolve(); }
  });
}
function loadLegacyLocalStorage(name) {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_PREFIX + name);
    return raw === null ? null : new Map(JSON.parse(raw));
  } catch (e) { return null; }
}
function clearLegacyLocalStorage(name) {
  try { localStorage.removeItem(LEGACY_STORAGE_PREFIX + name); } catch (e) { /* ignore */ }
}

const collections = new Map();
const listeners = new Map();
const hydrated = new Map();
let sequence = 0;
const clone = value => value === undefined ? undefined : structuredClone(value);
const table = name => {
  if (!collections.has(name)) collections.set(name, new Map(demoRows(name).map(row => [String(row.id), clone(row)])));
  return collections.get(name);
};
// Resolves once this collection's persisted state (IndexedDB, or a legacy
// localStorage copy, or failing both the bundled demo seed) is in `collections`.
// Memoized per name so repeated reads/writes on the same page are cheap.
function ensureHydrated(name) {
  if (!hydrated.has(name)) {
    hydrated.set(name, (async () => {
      const persisted = await idbGetAll(name);
      if (persisted && persisted.length) {
        const map = table(name);
        map.clear();
        persisted.forEach(({id, value}) => map.set(id, value));
        return;
      }
      const legacy = loadLegacyLocalStorage(name);
      if (legacy && legacy.size) {
        const map = table(name);
        map.clear();
        for (const [id, value] of legacy) map.set(id, value);
        await Promise.all([...map.entries()].map(([id, value]) => idbPut(name, id, value)));
        clearLegacyLocalStorage(name);
        return;
      }
      table(name); // no persisted state anywhere -- fall back to the bundled demo seed
    })());
  }
  return hydrated.get(name);
}
// Guarded on `window` too: Node exposes a global BroadcastChannel (since v15.4)
// with no browser, and an open channel keeps the process alive forever --
// which otherwise hangs `node --test` for every file that imports this module.
const channel = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(DB_NAME) : null;
const broadcast = name => channel?.postMessage(name);
if (channel) {
  channel.onmessage = event => {
    const name = event.data;
    if (!name || !listeners.has(name)) return;
    hydrated.delete(name);
    ensureHydrated(name).then(() => notify(name));
  };
}
const reference = (kind, path) => ({ kind, path, id:path.split('/').at(-1) });
export function collection(_db, ...parts) { return reference('collection', [...(_db?.kind?[_db.path]:[]),...parts.map(p=>p?.path||p)].join('/')); }
export function doc(_db, ...parts) {
  const segments=[...(_db?.kind==='collection'?[_db.path]:[]),...parts.map(p=>p?.path||p)];
  const path=segments.join('/');
  return reference('document',path.split('/').length%2===1 ? `${path}/NEW-${String(++sequence).padStart(4,'0')}` : path);
}
const split = ref => [ref.path.split('/').slice(0,-1).join('/'),ref.id];
const snap = (ref,value) => ({id:ref.id,ref,exists:()=>value!==undefined,data:()=>clone(value)});
const list = ref => {
  const rows=[...table(ref.path).entries()].map(([id,value])=>snap(reference('document',`${ref.path}/${id}`),value));
  const filtered=ref.filters?.length?rows.filter(item=>ref.filters.every(({field,op,value})=>op==='=='&&item.data()?.[field]===value)):rows;
  return {docs:filtered,empty:!filtered.length,size:filtered.length,forEach:fn=>filtered.forEach(fn)};
};
const notify = path => queueMicrotask(()=>{for(const callback of listeners.get(path)||[])callback(list(reference('collection',path)));});
export function onSnapshot(ref,callback,_error){
  const path=ref.kind==='document'?split(ref)[0]:ref.path;
  const set=listeners.get(path)||new Set();set.add(callback);listeners.set(path,set);
  ensureHydrated(path).then(()=>callback(ref.kind==='document'?snap(ref,table(path).get(ref.id)):list(ref)));
  return()=>set.delete(callback);
}
export async function getDoc(ref){const [path,id]=split(ref);await ensureHydrated(path);return snap(ref,table(path).get(id));}
export async function getDocs(ref){await ensureHydrated(ref.path);return list(ref);}
export async function setDoc(ref,value,options={}){
  const [path,id]=split(ref);
  await ensureHydrated(path);
  const rows=table(path);
  const next=clone({...((options.merge && rows.get(id)) || {}),...value,_demo:true,demoLabel:'Sample data — session only'});
  rows.set(id,next);
  await idbPut(path,id,next);
  notify(path);broadcast(path);
}
export async function updateDoc(ref,value){
  const [path,id]=split(ref);
  await ensureHydrated(path);
  const current=table(path).get(id);
  if(!current)throw new Error('Sample record was not found.');
  const next=clone(current);
  for(const [key,entry] of Object.entries(value)){
    const parts=key.split('.');let target=next;
    while(parts.length>1){const part=parts.shift();target[part]??={};target=target[part];}
    target[parts[0]]=entry;
  }
  return setDoc(ref,next);
}
export async function deleteDoc(ref){
  const [path,id]=split(ref);
  await ensureHydrated(path);
  table(path).delete(id);
  await idbDelete(path,id);
  notify(path);broadcast(path);
}
export async function addDoc(ref,value){const created=doc(ref);await setDoc(created,value);return created;}
export function writeBatch(){const changes=[];return {set:(ref,value,options)=>changes.push(()=>setDoc(ref,value,options)),update:(ref,value)=>changes.push(()=>updateDoc(ref,value)),delete:ref=>changes.push(()=>deleteDoc(ref)),commit:async()=>{for(const change of changes)await change();}};}
export async function runTransaction(_db,callback){const changes=[];const transaction={get:getDoc,set:(ref,value,options)=>changes.push(()=>setDoc(ref,value,options)),update:(ref,value)=>changes.push(()=>updateDoc(ref,value)),delete:ref=>changes.push(()=>deleteDoc(ref))};const result=await callback(transaction);for(const change of changes)await change();return result;}
export function serverTimestamp(){return new Date().toISOString();}
export function where(field,op,value){return {field,op,value};}
export function query(ref,...filters){return {...ref,filters};}
