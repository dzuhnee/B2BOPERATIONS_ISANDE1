import { db, firestoreDb } from './firebase.js';
import { collection, doc, onSnapshot, runTransaction, serverTimestamp } from './demo-firestore.js';
// operationsReviews stays on the local demo store above; siteApplications is
// the real, shared site-proposal pipeline.
import {
  doc as realDoc,
  getDoc as realGetDoc,
  serverTimestamp as realServerTimestamp,
  updateDoc as realUpdateDoc
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { ValidationError, applySettingsForm, describeError, loadSettings, oneOf, readSettingsForm, requireRole, requiredText, saveSettings } from './role-backend.js';

const {config, controller} = window.departmentRole;
const department = config.department;
const key = department.toLowerCase();
const reviews = `${key}Reviews`;

let session, settings;
const choices = ['Not Reviewed', 'Satisfied', 'Needs Clarification', 'Incomplete', 'Not Applicable'];
const blocking = ['Not Reviewed', 'Needs Clarification', 'Incomplete'];

async function saveDecision({proposal, department:source, requirements, status, remarks, checklist, financialAssessment}) {
  if (!session) throw new ValidationError('Still connecting to Firebase. Try again in a moment.');
  if (source !== department || !proposal?.id) throw new ValidationError('Invalid proposal decision.');
  oneOf(status, ['Approved','Revision Requested','Rejected'], 'Decision');
  const note = requiredText(remarks,'Remarks',1000);
  const checked = {};
  requirements.forEach(item => { checked[item] = oneOf(checklist?.[item],choices,`${item} status`); });
  if (status === 'Approved' && Object.values(checked).some(value => blocking.includes(value))) throw new ValidationError('Resolve every requirement (none may stay Not Reviewed, Needs Clarification, or Incomplete) before approval.');
  // siteApplications now lives in real Firestore while operationsReviews stays
  // in the local demo store, so the two can no longer share one atomic
  // transaction. Confirm the proposal still exists first, save the review,
  // then best-effort sync the pipeline status.
  const appRef = realDoc(firestoreDb,'siteApplications',proposal.id);
  const app = await realGetDoc(appRef);
  if (!app.exists()) throw new ValidationError('This proposal no longer exists. Reload the review queue.');

  const ref = doc(db,reviews,proposal.id);
  const entry = {reviewer:session.name, status, remarks:note, decidedAt:new Date().toISOString(), decidedBy:session.email, checklist:checked};
  await runTransaction(db,async tx => {
    const current = await tx.get(ref);
    tx.set(ref,{proposalId:proposal.id,site:proposal.site,status,remarks:note,checklist:checked,history:[...(current.data()?.history || []),entry],updatedAt:serverTimestamp(),updatedBy:session.email});
  });
  try {
    await realUpdateDoc(appRef,{[`workflowStatus.${key}`]:status,[`${key}UpdatedAt`]:realServerTimestamp(),[`${key}UpdatedBy`]:session.email});
  } catch(error) {
    console.error('Decision saved but site application sync failed',error);
    return {message:`Operations decision saved; site application update failed. ${describeError(error,'update the site application')}`};
  }
  return {message:'Operations decision and pipeline status saved. This does not establish overall approval or launch readiness.'};
}

async function saveSettingsSection(button) {
  if (!session) return window.B2B.toast('Still connecting. Settings have not been saved.', 'error');
  button.disabled = true;
  try { settings = readSettingsForm(document.getElementById('pageContent')); await saveSettings(session,settings); window.B2B.toast('Settings saved.'); }
  catch(error) { let node = document.getElementById('operationsSettingsError'); if(!node){node=document.createElement('p');node.id='operationsSettingsError';node.setAttribute('role','alert');button.after(node);} node.textContent=describeError(error,'save settings') + ' Your entries are preserved. Try saving again.'; }
  finally { button.disabled = false; }
}

async function init() {
  session = await requireRole('Operations Head');
  Object.assign(config.user, {name:session.name, email:session.email});
  document.getElementById('userName').textContent = session.name;
  document.getElementById('userInitials').textContent = session.name.split(/\s+/).map(p=>p[0]).slice(0,2).join('');
  config.backend = {saveDecision,describeError:error=>describeError(error,'save this decision'),saveSettings:saveSettingsSection,afterRender:(section,root)=>{if(section==='settings')applySettingsForm(root,settings)}};
  loadSettings(session).then(value=>{settings=value}).catch(error=>window.B2B.toast(describeError(error,'load settings'),'error'));
  unsubscribe?.();
  unsubscribe = onSnapshot(collection(db,reviews),snapshot=>{
    const saved = new Map(snapshot.docs.map(item=>[item.id,item.data()]));
    controller.setReviews(saved);
  },error=>controller.setReviewError(describeError(error,'load saved Operations decisions')));
}
let unsubscribe;
window.retryOperationsReviews = () => init().catch(error => controller.setReviewError(describeError(error,'load Operations decisions')));
init().catch(error=>{console.error(error);controller.setReviewError(describeError(error,'connect to Firebase'))});
