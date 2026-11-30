/* Frontend-only Firestore-shaped adapter for the demonstration.
 * Authentication remains in Firebase; no collection operation reaches it.
 * Each dashboard loads as its own HTML page, so an in-memory-only Map would
 * reset on every navigation and never see another page's writes. Collections
 * are mirrored to localStorage (shared by every page/tab on this origin) so a
 * record created on one page is still there when another page loads, and the
 * "storage" event keeps any already-open page in sync with writes made
 * elsewhere without a reload. */
import { demoRows } from './demo-data.js';

const STORAGE_PREFIX = 'b2bDemoFirestore:';
const collections = new Map();
const listeners = new Map();
let sequence = 0;
const clone = value => value === undefined ? undefined : structuredClone(value);
const loadPersisted = name => {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + name);
    return raw === null ? null : new Map(JSON.parse(raw));
  } catch (e) { return null; }
};
const persist = name => {
  try { localStorage.setItem(STORAGE_PREFIX + name, JSON.stringify([...table(name).entries()])); }
  catch (e) { /* localStorage unavailable (e.g. private mode) -- keep working in-memory only */ }
};
const table = name => {
  if (!collections.has(name)) collections.set(name, loadPersisted(name) || new Map(demoRows(name).map(row => [String(row.id), clone(row)])));
  return collections.get(name);
};
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('storage', event => {
    if (!event.key || !event.key.startsWith(STORAGE_PREFIX)) return;
    const name = event.key.slice(STORAGE_PREFIX.length);
    if (!listeners.has(name)) return;
    const reloaded = loadPersisted(name);
    if (!reloaded) return;
    collections.set(name, reloaded);
    notify(name);
  });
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
  queueMicrotask(()=>callback(ref.kind==='document'?snap(ref,table(path).get(ref.id)):list(ref)));
  return()=>set.delete(callback);
}
export async function getDoc(ref){const [path,id]=split(ref);return snap(ref,table(path).get(id));}
export async function getDocs(ref){return list(ref);}
export async function setDoc(ref,value,options={}){
  const [path,id]=split(ref);const rows=table(path);
  rows.set(id,clone({...((options.merge && rows.get(id)) || {}),...value,_demo:true,demoLabel:'Sample data — session only'}));
  persist(path);notify(path);
}
export async function updateDoc(ref,value){
  const [path,id]=split(ref);const current=table(path).get(id);
  if(!current)throw new Error('Sample record was not found.');
  const next=clone(current);
  for(const [key,entry] of Object.entries(value)){
    const parts=key.split('.');let target=next;
    while(parts.length>1){const part=parts.shift();target[part]??={};target=target[part];}
    target[parts[0]]=entry;
  }
  return setDoc(ref,next);
}
export async function deleteDoc(ref){const [path,id]=split(ref);table(path).delete(id);persist(path);notify(path);}
export async function addDoc(ref,value){const created=doc(ref);await setDoc(created,value);return created;}
export function writeBatch(){const changes=[];return {set:(ref,value,options)=>changes.push(()=>setDoc(ref,value,options)),update:(ref,value)=>changes.push(()=>updateDoc(ref,value)),delete:ref=>changes.push(()=>deleteDoc(ref)),commit:async()=>{for(const change of changes)await change();}};}
export async function runTransaction(_db,callback){const changes=[];const transaction={get:getDoc,set:(ref,value,options)=>changes.push(()=>setDoc(ref,value,options)),update:(ref,value)=>changes.push(()=>updateDoc(ref,value)),delete:ref=>changes.push(()=>deleteDoc(ref))};const result=await callback(transaction);for(const change of changes)await change();return result;}
export function serverTimestamp(){return new Date().toISOString();}
export function where(field,op,value){return {field,op,value};}
export function query(ref,...filters){return {...ref,filters};}
