import {auth,db,firestoreDb} from './firebase.js';
import {demoRows} from './demo-data.js';
import {accountFor} from './auth-roles.js';
import {collection,doc,onSnapshot,runTransaction,serverTimestamp} from './demo-firestore.js';
// siteApplications and siteDocuments are the real, shared site-proposal
// pipeline; executiveReviews and the department *Reviews collections stay on
// the local demo store above.
import {
  collection as realCollection,
  doc as realDoc,
  getDoc as realGetDoc,
  onSnapshot as realOnSnapshot
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const E=window.Executive;
E.performance=demoRows('areaPerformance');
if(E.section==='performance')E.renderSection('performance');
const departmentReviews=new Map();
const departmentStates=new Map();
E.sourceWarnings=()=>[...(E.reviewLoad==='error'?['Executive notes unavailable.']:[]),...(!documentsReady?['Document evidence has not loaded; fixture exclusion is disabled.']:[]),...[...departmentStates].filter(([,status])=>status==='error').map(([department])=>department+' decisions unavailable; application workflow statuses are used.')];
let loadEpoch=0;
let raw=[],evidence=new Set(),documentsReady=false,unsubscribers=[],saving=false,active=null,opener=null,original='',savedDrafts=new Map();
const el=id=>document.getElementById(id);
const permitted=()=>accountFor(auth.currentUser)?.role==='Executive Management';
const same=(a,b)=>{if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;const keys=Object.keys(a).sort();return keys.join('|')===Object.keys(b).sort().join('|')&&keys.every(k=>same(a[k],b[k]));};
function fixture(r){
 if(!documentsReady||E.reviewLoad!=='ready'||evidence.has(r.id)||E.reviews.has(r.id)||[...departmentStates.values()].some(v=>v!=='ready')||departmentStates.size!==4||[...departmentReviews.values()].some(m=>m.has(r.id)))return false;
 const source={...r};delete source.order;
 return (window.ExecutiveFixtures||[]).some(f=>f.id===r.id&&same(source,f));
}
function render(){E.applications=raw.filter(r=>!fixture(r)).map(r=>({...r,workflowStatus:{...r.workflowStatus,...Object.fromEntries([...departmentReviews].flatMap(([d,m])=>m.has(r.id)?[[d,m.get(r.id).status]]:[]))}}));E.renderData();}
function error(message){el('reviewError').textContent=message;el('managerNote').setAttribute('aria-invalid',String(Boolean(message)));}
function open(id,button){if(E.reviewLoad!=='ready'){el('executiveDataStatus').textContent='Executive notes have not loaded. Refresh data before editing.';return;}const record=E.applications.find(r=>r.id===id);if(!record)return;active=record;opener=button;original=E.reviews.get(id)?.note||'';el('managerNote').value=savedDrafts.get(id)??original;el('modalTitle').textContent='Executive Review: '+(record.siteName||record.location||record.id);error('');el('reviewModal').classList.add('open');el('reviewModal').setAttribute('aria-hidden','false');document.querySelector('.app-shell').inert=true;document.body.style.overflow='hidden';el('managerNote').focus();}
function close(){if(saving)return;if(active&&el('managerNote').value!==original){savedDrafts.set(active.id,el('managerNote').value);if(!confirm('Keep this unsaved note as a draft and close?'))return;}el('reviewModal').classList.remove('open');el('reviewModal').setAttribute('aria-hidden','true');document.querySelector('.app-shell').inert=false;document.body.style.overflow='';active=null;opener?.isConnected?opener.focus():el('pageContent').focus();}
async function save(){if(saving||!active)return;error('');const note=el('managerNote').value.trim();if(!note||note.length>5000){error('Enter an executive note of 1–5,000 characters.');el('managerNote').focus();return;}if(!permitted()){error('Your Executive Management session is unavailable. Sign in again; your draft is retained.');return;}saving=true;el('saveReview').disabled=true;el('saveReview').textContent='Saving…';el('managerNote').readOnly=true;const record=active;try{
 const account=accountFor(auth.currentUser);
 // siteApplications now lives in real Firestore while executiveReviews stays
 // in the local demo store, so the two can no longer share one atomic
 // transaction. Confirm the application still exists first (real), then run
 // the optimistic-concurrency note save as a pure local transaction.
 const appSnap=await realGetDoc(realDoc(firestoreDb,'siteApplications',record.id));
 if(!appSnap.exists())throw new Error('This site application no longer exists.');
 const siteName=appSnap.data().siteName||appSnap.data().location||'';
 await runTransaction(db,async tx=>{const ref=doc(db,'executiveReviews',record.id);const previous=await tx.get(ref);if((previous.exists()?previous.data().note||'':'')!==original)throw new Error('Another reviewer changed this note. Your draft is retained. Close and refresh before reviewing the latest note.');tx.set(ref,{applicationId:record.id,siteName,note,reviewedBy:auth.currentUser.uid,reviewerName:account.name,updatedAt:serverTimestamp()},{merge:true});});
 original=note;savedDrafts.delete(record.id);el('managerNote').value=note;saving=false;close();el('toast').querySelector('span').textContent='Sample review applied for this page only.';el('toast').classList.add('show');setTimeout(()=>el('toast').classList.remove('show'),2800);
 }catch(err){console.error('Executive review save failed',err);savedDrafts.set(record.id,el('managerNote').value);error(`Could not save. ${err.message} Your draft is retained. Retry Save Review.`);}finally{saving=false;el('saveReview').disabled=false;el('saveReview').textContent='Save Review';el('managerNote').readOnly=false;}}
E.reload=async()=>{const epoch=++loadEpoch;unsubscribers.forEach(fn=>fn());unsubscribers=[];E.load='loading';E.reviewLoad='loading';documentsReady=false;departmentReviews.clear();departmentStates.clear();render();try{await auth.authStateReady();if(epoch!==loadEpoch)return;E.account=accountFor(auth.currentUser);if(!permitted())throw new Error('Executive account required');
 unsubscribers.push(realOnSnapshot(realCollection(firestoreDb,'siteApplications'),snap=>{raw=snap.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>E.submitted(b).localeCompare(E.submitted(a)));E.load='ready';render();},err=>{console.error(err);E.load='error';render();}));
 unsubscribers.push(onSnapshot(collection(db,'executiveReviews'),snap=>{E.reviews=new Map(snap.docs.map(d=>[d.id,d.data()]));E.reviewLoad='ready';render();},err=>{console.error(err);E.reviewLoad='error';E.renderData();el('executiveDataStatus').textContent='Executive review notes could not load. Refresh data to retry. Site status is shown separately.';}));
 for(const department of ['legal','engineering','finance','operations']){
  departmentStates.set(department,'loading');
  unsubscribers.push(onSnapshot(collection(db,department+'Reviews'),snap=>{departmentReviews.set(department,new Map(snap.docs.map(d=>[d.id,d.data()])));departmentStates.set(department,'ready');render();},err=>{console.error(err);departmentReviews.delete(department);departmentStates.set(department,'error');render();el('executiveDataStatus').textContent='Some department review sources could not load. The register uses recorded application workflow statuses where saved decisions are unavailable. Refresh data to retry.';}));
 }
 unsubscribers.push(realOnSnapshot(realCollection(firestoreDb,'siteDocuments'),snap=>{evidence=new Set(snap.docs.map(d=>d.data().applicationId));documentsReady=true;render();},err=>{console.error(err);documentsReady=false;render();}));
 }catch(err){console.error(err);E.load='error';render();}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-executive-review]');if(b)open(b.dataset.executiveReview,b);if(e.target.closest('#cancelModal,#closeModal')||e.target.id==='reviewModal')close();if(e.target.closest('#saveReview'))save();});
document.addEventListener('keydown',e=>{if(!active)return;if(e.key==='Escape'){e.preventDefault();close();}if(e.key==='Tab'){const nodes=[...el('reviewModal').querySelectorAll('button:not(:disabled),textarea')];const first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
window.addEventListener('beforeunload',e=>{if(saving||savedDrafts.size||(active&&el('managerNote').value!==original)){e.preventDefault();e.returnValue='';}});
E.reload();
