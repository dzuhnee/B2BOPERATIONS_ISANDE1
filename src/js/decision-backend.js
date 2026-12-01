import { db } from './firebase.js?v=20261201-firestore';
import { collection, doc, onSnapshot, runTransaction, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { ValidationError, applySettingsForm, describeError, loadSettings, oneOf, readSettingsForm, requireRole, requiredText, saveSettings } from './role-backend.js';

const {config, controller} = window.departmentRole;
const department = config.department;
const key = department.toLowerCase();
const reviews = `${key}Reviews`;

let session, settings;
const choices = ['Not Reviewed', 'Satisfied', 'Needs Clarification', 'Incomplete', 'Not Applicable'];
const blocking = ['Not Reviewed', 'Needs Clarification', 'Incomplete'];

async function saveDecision({proposal, department:source, requirements, status, remarks, checklist, financialAssessment}) {
  if (!session) throw new ValidationError('Loading records. Try again in a moment.');
  if (source !== department || !proposal?.id) throw new ValidationError('Invalid proposal decision.');
  if (proposal._sample) throw new ValidationError('Sample proposals are read-only.');
  oneOf(status, ['Approved','Revision Requested','Rejected'], 'Decision');
  const note = requiredText(remarks,'Remarks',1000);
  const checked = {};
  requirements.forEach(item => { checked[item] = oneOf(checklist?.[item],choices,`${item} status`); });
  if (status === 'Approved' && Object.values(checked).some(value => blocking.includes(value))) throw new ValidationError('Resolve every requirement (none may stay Not Reviewed, Needs Clarification, or Incomplete) before approval.');
  let financial = {};
  if (department === 'Finance') {
    const f = financialAssessment || {};
    for (const field of ['projectedInvestment','annualNetReturn','monthlyOperatingCost','availableBudget','hurdleRate']) {
      const value = f[field];
      if (value != null && (!Number.isFinite(value) || (field !== 'annualNetReturn' && value < 0))) throw new ValidationError('Enter valid financial figures.');
      if (status === 'Approved' && (value == null || (field === 'projectedInvestment' && value <= 0))) throw new ValidationError('Complete all financial figures before approval.');
      financial[field] = value ?? null;
    }
    financial.evidence = String(f.evidence || '').trim();
    if (financial.evidence.length > 1000) throw new ValidationError('Source reference must be 1000 characters or fewer.');
    if (status === 'Approved' && (!financial.evidence || financial.projectedInvestment > financial.availableBudget || financial.annualNetReturn / financial.projectedInvestment * 100 < financial.hurdleRate)) throw new ValidationError('Approval requires source evidence, sufficient budget, and an annual ROI meeting the required return.');
  }
  const appRef = doc(db,'siteApplications',proposal.id);
  const ref = doc(db,reviews,proposal.id);
  const entry = {reviewer:session.name, status, remarks:note, decidedAt:new Date().toISOString(), decidedBy:session.email, checklist:checked, ...(department === 'Finance' ? {financialAssessment:financial} : {})};
  await runTransaction(db,async tx => {
    const app = await tx.get(appRef);
    if(!app.exists()) throw new ValidationError('This proposal no longer exists. Reload the review queue.');
    const current = await tx.get(ref);
    tx.set(ref,{proposalId:proposal.id,site:proposal.site,status,remarks:note,checklist:checked,...(department === 'Finance' ? {financialAssessment:financial} : {}),history:[...(current.data()?.history || []),entry],updatedAt:serverTimestamp(),updatedBy:session.email});
    tx.update(appRef,{[`workflowStatus.${key}`]:status,[`${key}UpdatedAt`]:serverTimestamp(),[`${key}UpdatedBy`]:session.email});
  });
  return {message:`${department} decision saved.`};
}

async function saveSettingsSection(button) {
  if (!session) return window.B2B.toast('Loading sample records.');
  button.disabled = true;
  try { settings = readSettingsForm(document.getElementById('pageContent')); await saveSettings(session,settings); window.B2B.toast('Settings saved.'); }
  catch(error) { window.B2B.toast(describeError(error,'save settings'),'error'); }
  finally { button.disabled = false; }
}

async function init() {
  session = await requireRole(`${department} Head`);
  config.backend = {saveDecision,describeError:error=>describeError(error,'save this decision'),saveSettings:saveSettingsSection,afterRender:(section,root)=>{if(section==='settings')applySettingsForm(root,settings)}};
  loadSettings(session).then(value=>{settings=value}).catch(error=>window.B2B.toast(describeError(error,'load settings'),'error'));
  onSnapshot(collection(db,reviews),snapshot=>{
    const saved = new Map(snapshot.docs.map(item=>[item.id,item.data()]));
    controller.setReviews(saved);
  },error=>window.B2B.toast(describeError(error,'load saved decisions'),'error'));
}
init().catch(error=>{console.error(error);window.B2B.toast(describeError(error,'connect to Firebase'),'error')});
