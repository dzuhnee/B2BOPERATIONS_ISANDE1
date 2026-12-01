/* Store Manager dashboard. Records persist in Firestore (see role-backend.js):
   storeReadiness, storeTasks, storeIssues, storeIncidents, plus the
   per-branch singleton collections storeClearance, storeCorrectiveActions,
   storeDailyReports, storeOperationalLogs, and userSettings/{uid}.

   Two real accounts share this page because they run two different real
   branches at two different lifecycle stages, not because one is a demo of
   the other -- BRANCH_BY_EMAIL is the single place that distinguishes them.

   No collection is auto-seeded with bundled fixture data. If a branch's
   Firestore collection is genuinely empty, the dashboard shows an honest
   empty state and the manager populates it through the existing Add/Update
   workflows -- it never fabricates a founding dataset. */
import {
  ValidationError, applySettingsForm, createWithSequence, describeError, formatWhen,
  highestNumber, isoDate, loadSettings, oneOf, optionalText, readSettingsForm,
  requireRole, requiredText, saveRecord, saveSettings, watchCollection, wholeNumber
} from './role-backend.js';
import { isUnchangedStoreFixture } from './store-manager-provenance.js';

const pageContent = document.getElementById('pageContent');
const sidebar = document.getElementById('sidebar');
const modal = document.getElementById('recordModal');
const modalTitle = document.getElementById('modalTitle');
const modalEyebrow = document.getElementById('modalEyebrow');
const modalDescription = document.getElementById('modalDescription');
const modalBody = document.getElementById('modalBody');
const saveButton = document.getElementById('saveModal');
const toast = document.getElementById('toast');

// Keep in sync with ROLE_ACCOUNTS in role-backend.js and isStoreManager() in
// firestore.rules. Each account runs its own real branch at its own real
// lifecycle stage -- this is the only place that fact is encoded, replacing
// the old scattered `email === 'ruth.torres@5joys.com'` checks.
// The pre-launch account's branch is provisional: once Business Development's
// data loads, connectBackend() repoints it at whichever site application was
// most recently created there, since that is the site actually being opened.
// The post-launch account already runs an established branch and never moves.
const BRANCH_BY_EMAIL = {
  'ruth.reyes@5joys.com': { branchId:'BR-001', branchName:'Pulilan, Bulacan', stage:'pre-launch', name:'Ruth Reyes' },
  'ruth.torres@5joys.com': { branchId:'BR-006', branchName:'Mexico, Pampanga', stage:'post-launch', name:'Ruth Torres' }
};
const DEFAULT_BRANCH = { branchId:'BR-001', branchName:'Pulilan, Bulacan', stage:'pre-launch', name:'Store Manager' };

let signedInAccount = {};
try{ signedInAccount = JSON.parse(localStorage.getItem('loggedInUser') || '{}'); }catch{ /* ignore */ }
let myBranch = BRANCH_BY_EMAIL[(signedInAccount.email || '').toLowerCase()] || DEFAULT_BRANCH;
let accountDisplayName = signedInAccount.name || myBranch.name;
let accountFirstName = accountDisplayName.split(' ')[0];
const todayIso = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Manila', year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(new Date());
  return `${parts.find(part=>part.type==='year').value}-${parts.find(part=>part.type==='month').value}-${parts.find(part=>part.type==='day').value}`;
};
const todayLabel = () => new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila',month:'long',day:'numeric',year:'numeric'}).format(new Date());

// The static topbar markup can't know which of the two real accounts is
// signed in; fix it synchronously from the resolved identity so a manager
// never sees the other branch's name in their own header.
(() => {
  const profile = document.querySelector('.user-profile');
  const avatar = profile?.querySelector('.avatar');
  const name = profile?.querySelector('strong');
  if(avatar) avatar.textContent = accountDisplayName.split(/\s+/).filter(Boolean).map(part=>part[0]).slice(0,2).join('').toUpperCase() || 'SM';
  if(name) name.textContent = accountDisplayName;
})();

/* ---------- Live Firestore-backed stores (no auto-seeding) ---------- */

const STORES = {
  storeReadiness:{records:[]},
  storeTasks:{records:[]},
  storeIssues:{records:[]},
  storeIncidents:{records:[]},
  storeClearance:{records:[]},
  storeCorrectiveActions:{records:[]},
  storeDailyReports:{records:[]},
  storeOperationalLogs:{records:[]}
};

// The last unfiltered snapshot received for each store, kept so a later
// myBranch change (pre-launch accounts follow Business Development's most
// recently created site -- see connectBackend()) can re-filter without
// waiting for the collection to emit again.
const rawStoreRecords = {};
function applyBranchFilter(name){
  const raw = rawStoreRecords[name];
  if(!raw) return;
  STORES[name].records.splice(0, STORES[name].records.length, ...raw.filter(record=>record.branchId===myBranch.branchId && !isUnchangedStoreFixture(name,record)));
}

const readinessItems = STORES.storeReadiness.records;
const tasks = STORES.storeTasks.records;
const issues = STORES.storeIssues.records;
const incidents = STORES.storeIncidents.records;
const operationalLog = STORES.storeOperationalLogs.records;
const clearance = () => STORES.storeClearance.records.find(item=>item.branchId===myBranch.branchId) || {id:myBranch.branchId, branchId:myBranch.branchId, status:'Not submitted', remarks:'', proposedOpeningDate:'', reviewUpdatedAt:''};
const correctiveAction = () => STORES.storeCorrectiveActions.records.find(item=>item.branchId===myBranch.branchId) || {id:myBranch.branchId, branchId:myBranch.branchId, issue:'', action:'', responsible:'', targetDate:'', priority:'High', status:'Open', remarks:''};
const dailyReport = () => {
  const reports = STORES.storeDailyReports.records.filter(item=>item.branchId===myBranch.branchId).sort((a,b)=>(a.reportingDate<b.reportingDate?1:-1));
  return reports[0] || {id:'', branchId:myBranch.branchId, branch:`${myBranch.branchId} — ${myBranch.branchName}`, reportingDate:todayIso(), submissionTime:'', salesStatus:'', salesSummary:'', attendancePresent:'', attendanceScheduled:'', checklistComplete:'', managerNote:''};
};

// Read-only view of Supply Chain's real delivery and launch-confirmation
// records for this branch (Supply Chain owns and writes these; Store
// Manager only reads). Best-effort: a load failure here never blocks the
// branch's own readiness data, since Supply Chain may not track every
// branch (today it only tracks Pulilan, Bulacan).
let rawSupplyDeliveries = [];
let rawSupplyLaunchConfirmations = [];
const supplyLoadState = {deliveries:false, launch:false, errors:{}};
const supplyDeliveriesForBranch = () => rawSupplyDeliveries.filter(item=>item.branch===myBranch.branchName);
const supplyLaunchConfirmationForBranch = () => rawSupplyLaunchConfirmations.find(item=>item.branch===myBranch.branchName) || null;
function supplyStateBlock(emptyText){
  if(supplyLoadState.errors.deliveries || supplyLoadState.errors.launch) return `<p class="list-empty">${escapeStoreHtml(supplyLoadState.errors.deliveries||supplyLoadState.errors.launch)} Reload to retry.</p>`;
  if(!supplyLoadState.deliveries || !supplyLoadState.launch) return `<p class="list-empty">Loading…</p>`;
  return `<p class="list-empty">${emptyText}</p>`;
}

/* ---------- Honest load state: every collection must report in before any
   metric is treated as real. Until then, show "—" / "Loading…", never 0. ---------- */
const loadState = Object.fromEntries(Object.keys(STORES).map(key=>[key,false]));
loadState.errors = {};
const loaded = () => Object.keys(STORES).every(key=>loadState[key]) && !Object.keys(loadState.errors).length;
const loadMessage = () => Object.values(loadState.errors)[0] || '';
const metric = value => loaded() ? value : '—';

let session = null;
let activeSection = 'overview';
let activeModal = null;
let modalOpener = null;
let modalInitialDraft = '';
let sectionDraftBaseline = '';
let savingClearance = false;
let savingModal = false;
let savingSettings = false;

const icon = name => `<i data-lucide="${name}"></i>`;
const escapeStoreHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[character]));
const statusClass = status => ({Complete:'strong', Resolved:'strong', 'Full Clearance Requested':'strong', 'In Progress':'good', Acknowledged:'good', Pending:'attention', Open:'attention', Reported:'attention', 'Conditional Clearance':'attention'}[status] || 'attention');
const priorityClass = priority => ({Critical:'high', High:'high', Medium:'medium', Low:'low'}[priority] || 'medium');
const readinessPercent = () => { const total = readinessItems.length; return total ? Math.round(readinessItems.filter(i=>i.status==='Complete').length / total * 100) : null; };
const mandatoryComplete = () => readinessItems.filter(item => item.mandatory && item.status === 'Complete').length;
const mandatoryTotal = () => readinessItems.filter(item => item.mandatory).length;
const openIssues = () => issues.filter(issue => issue.status !== 'Resolved');
const openIncidents = () => incidents.filter(incidentItem => incidentItem.status !== 'Resolved');
const canRequestClearance = () => mandatoryTotal() > 0 && mandatoryComplete() === mandatoryTotal() && !issues.some(issue => issue.priority === 'Critical' && issue.status !== 'Resolved');
const buildClearanceSummary = () => canRequestClearance()
  ? `${myBranch.branchName} has completed all mandatory readiness requirements and has no unresolved critical launch issues. I recommend submitting the branch for full opening clearance while any non-mandatory items continue to be monitored.`
  : readinessPercent()===null
    ? `${myBranch.branchName} has no readiness records available. Full opening clearance remains conditional until requirements are recorded and verified.`
    : `${myBranch.branchName} is at ${readinessPercent()}% readiness. Full opening clearance remains conditional until the remaining mandatory requirements are complete and verified.`;
// Post-launch reporting unlocks for real reasons only: the branch already
// operates (its assigned stage), or this branch's own clearance was granted.
// There is no bypass -- see the removed "Preview Mode" control.
const postLaunchUnlocked = () => myBranch.stage === 'post-launch' || clearance().status === 'Full Clearance Requested';

function initIcons(){ if(window.lucide) lucide.createIcons(); }
const TOAST_ICONS = {success:'circle-check', error:'circle-alert', warning:'triangle-alert'};
function showToast(message, type='success'){
  toast.querySelector('span').textContent = message;
  toast.classList.remove('success','error','warning');
  toast.classList.add(type,'show');
  const i = toast.querySelector('i');
  if(i){ i.setAttribute('data-lucide', TOAST_ICONS[type] || TOAST_ICONS.success); if(window.lucide) window.lucide.createIcons(); }
  setTimeout(() => toast.classList.remove('show'), 2600);
}
function updateBadges(){
  document.getElementById('readinessBadge').textContent = loaded() ? readinessItems.filter(item => item.status !== 'Complete').length : '—';
  document.getElementById('issueBadge').textContent = loaded() ? openIssues().length : '—';
  const attentionBadge = document.getElementById('attentionBadge');
  if(attentionBadge) attentionBadge.textContent = loaded() ? attentionItems().length : '—';
}
function header(title, description, action='', singleLine=false){ return `<div class="welcome-row"><div><h1>${title}</h1><p${singleLine?' class="single-line"':''}>${description}</p></div>${action}</div>`; }
function rerender(){ renderSection(activeSection); }

/* Loading / error / empty-state rows, shared by every table and list so no
   section ever shows a fabricated zero while its collection is still connecting. */
function stateRow(colspan, key, emptyText){
  if(loadState.errors[key]) return `<tr><td colspan="${colspan}" class="list-empty">${escapeStoreHtml(loadMessage())} Reload to retry.</td></tr>`;
  if(!loadState[key]) return `<tr><td colspan="${colspan}" class="list-empty">Loading…</td></tr>`;
  return `<tr><td colspan="${colspan}" class="list-empty">${emptyText}</td></tr>`;
}
function stateBlock(key, emptyText){
  if(loadState.errors[key]) return `<p class="list-empty">${escapeStoreHtml(loadMessage())} Reload to retry.</p>`;
  if(!loadState[key]) return `<p class="list-empty">Loading…</p>`;
  return `<p class="list-empty">${emptyText}</p>`;
}
function connectionBanner(){
  if(loaded()) return null;
  const failed = Boolean(loadMessage());
  return `<div class="alert-banner"><div class="alert-icon">${icon(failed?'circle-alert':'loader-circle')}</div><div><strong>${failed?'Some branch records could not load':'Loading branch records…'}</strong><span>${failed?escapeStoreHtml(loadMessage())+' Reload the page to retry.':'Metrics will appear once Firestore finishes loading.'}</span></div></div>`;
}

function overviewTemplate(){
  const percent = readinessPercent();
  const incompleteCount = readinessItems.filter(i=>i.status!=='Complete').length;
  const categoryStatus = categories => {
    const items = readinessItems.filter(i=>categories.includes(i.category));
    if(!items.length) return 'Not available';
    if(items.every(i=>i.status==='Complete')) return 'Complete';
    if(items.some(i=>i.status==='In Progress')) return 'In Progress';
    return 'Pending';
  };
  const timelineRows = loaded() ? [
    ['Equipment installation', categoryStatus(['Equipment'])],
    ['Facility preparation', categoryStatus(['Facility'])],
    ['Certified staff assignment', categoryStatus(['Staffing'])],
    ['Systems and logistics readiness', categoryStatus(['Systems','Logistics'])],
    ['Opening clearance', clearance().status]
  ] : [];
  const banner = connectionBanner() || `<div class="alert-banner"><div class="alert-icon">${icon('triangle-alert')}</div><div><strong>${incompleteCount} launch requirement${incompleteCount===1?'':'s'} still need${incompleteCount===1?'s':''} attention</strong><span>Complete all mandatory requirements and resolve critical issues before requesting opening clearance.</span></div><button data-open-section="readiness">Review readiness ${icon('arrow-right')}</button></div>`;
  return `${header(`${myBranch.branchName} Overview`,`${myBranch.branchId} • Monitor readiness, resolve launch issues, and prepare the store for opening.`,'<div class="date-control">'+icon('calendar-days')+`<span>${todayLabel()}</span></div>`)}
  ${banner}
  <div class="stats-grid store">
    <article class="stat-card"><div class="stat-icon green">${icon('clipboard-check')}</div><div><span>Launch Readiness</span><strong>${loaded()&&percent!==null?`${percent}%`:'—'}</strong><small>${loaded()?`${readinessItems.filter(i=>i.status==='Complete').length} of ${readinessItems.length} complete`:'Not yet available'}</small></div></article>
    <article class="stat-card"><div class="stat-icon yellow">${icon('list-checks')}</div><div><span>Remaining Tasks</span><strong>${metric(tasks.filter(t=>t.status!=='Complete').length)}</strong><small>${loaded()?`${tasks.filter(t=>t.priority==='High'&&t.status!=='Complete').length} high-priority`:'Not yet available'}</small></div></article>
    <article class="stat-card"><div class="stat-icon orange">${icon('triangle-alert')}</div><div><span>Open Issues</span><strong>${metric(openIssues().length)}</strong><small>${loaded()?`${issues.filter(i=>i.priority==='Critical'&&i.status!=='Resolved').length} critical`:'Not yet available'}</small></div></article>
    <article class="stat-card wide"><div class="stat-icon red">${icon('badge-check')}</div><div><span>Clearance Status</span><strong style="font-size:1.35rem">${metric(escapeStoreHtml(clearance().status))}</strong><small>${loaded()?(canRequestClearance()?'Ready for submission':'Requirements incomplete'):'Not yet available'}</small></div></article>
  </div>
  <div class="dashboard-grid">
    <section class="panel branch-panel"><div class="panel-heading"><div><h2>Launch Timeline</h2><p>Current progress toward opening approval, derived from readiness records</p></div><button class="text-btn" data-open-section="clearance">View clearance ${icon('arrow-up-right')}</button></div><div class="branch-list">
      ${loaded() ? timelineRows.map(([name,status],index)=>`<article class="branch-row" data-search="${escapeStoreHtml(name)} ${escapeStoreHtml(status)}"><div class="branch-rank">${status==='Complete'?icon('check'):index+1}</div><div class="branch-name"><strong>${escapeStoreHtml(name)}</strong><span>${status==='Complete'?'Verified and recorded':status==='Not available'?'No readiness data recorded yet':'Requires follow-up before opening'}</span></div><span class="status ${statusClass(status)}">${escapeStoreHtml(status)}</span></article>`).join('') : stateBlock('storeReadiness','Loading launch timeline…')}
    </div></section>
    <section class="panel activity-panel"><div class="panel-heading"><div><h2>Today's Priorities</h2><p>Tasks that may affect the opening schedule</p></div><button class="text-btn" data-open-section="tasks">View all ${icon('arrow-right')}</button></div><div class="timeline">
      ${loaded() ? (tasks.filter(t=>t.status!=='Complete').slice(0,4).map(t=>`<div class="timeline-item" data-search="${escapeStoreHtml(t.task)} ${escapeStoreHtml(t.owner)}"><span class="dot ${t.priority==='High'?'red':'yellow'}">${icon(t.priority==='High'?'alert-circle':'clock-3')}</span><div><strong>${escapeStoreHtml(t.task)}</strong><p>${escapeStoreHtml(t.owner)} • ${escapeStoreHtml(t.status)}</p><small>Due ${escapeStoreHtml(t.due)}</small></div></div>`).join('') || '<p class="list-empty">No open tasks for this branch.</p>') : stateBlock('storeTasks','Loading tasks…')}
    </div></section>
  </div>
  <section class="panel incident-panel"><div class="panel-heading"><div><h2>Launch Issues Requiring Attention</h2><p>Coordinate with responsible teams and track each issue until resolved</p></div><button class="text-btn" data-open-section="issues">View issue register ${icon('arrow-right')}</button></div>${issueTable(openIssues().slice(0,3),'storeIssues')}</section>`;
}

function supplyReadinessPanel(){
  const deliveries = supplyDeliveriesForBranch();
  const confirmation = supplyLaunchConfirmationForBranch();
  const bothLoaded = supplyLoadState.deliveries && supplyLoadState.launch && !supplyLoadState.errors.deliveries && !supplyLoadState.errors.launch;
  const confirmedNote = confirmation
    ? `<div class="clearance-saved-note">${icon('check-circle-2')} Supply Chain confirmed full supply readiness (${escapeStoreHtml(confirmation.readiness)}%) — ${escapeStoreHtml(confirmation.confirmedByName||'Supply Chain Officer')}, ${escapeStoreHtml(formatWhen(confirmation.updatedAt))}</div>`
    : bothLoaded ? `<p class="list-empty">Supply Chain has not yet confirmed full supply readiness for this branch.</p>` : '';
  return `<section class="panel"><div class="panel-heading"><div><h2>Supply Chain Deliveries</h2><p>Read-only — Supply Chain Officer owns and updates these delivery records for your branch</p></div></div>
  ${confirmation ? confirmedNote : ''}
  <div class="table-wrap" tabindex="0" role="region" aria-label="Supply Chain deliveries table"><table><thead><tr><th>Item</th><th>Supplier</th><th>Expected</th><th>Received</th><th>Status</th></tr></thead><tbody>${
    deliveries.length ? deliveries.map(item=>`<tr data-search="${escapeStoreHtml(item.item)} ${escapeStoreHtml(item.supplier)} ${escapeStoreHtml(item.status)}"><td><strong>${escapeStoreHtml(item.item)}</strong></td><td>${escapeStoreHtml(item.supplier)}</td><td>${escapeStoreHtml(item.expected)}</td><td>${escapeStoreHtml(item.received)}</td><td><span class="table-status ${statusClass(item.status)}">${escapeStoreHtml(item.status)}</span></td></tr>`).join('')
    : `<tr><td colspan="5" class="list-empty">${bothLoaded ? 'Supply Chain has no delivery records for this branch yet.' : supplyLoadState.errors.deliveries ? escapeStoreHtml(supplyLoadState.errors.deliveries)+' Reload to retry.' : 'Loading…'}</td></tr>`
  }</tbody></table></div>
  ${!confirmation ? confirmedNote : ''}
  </section>`;
}

function readinessTemplate(){ return `${header('Launch Readiness','Verify equipment, systems, facilities, staffing, and other branch requirements.','<button class="primary-btn" data-add-readiness>'+icon('plus')+' Add Requirement</button>')}
<div class="stats-grid store"><article class="stat-card"><div class="stat-icon green">${icon('circle-check-big')}</div><div><span>Overall Completion</span><strong>${loaded()&&readinessPercent()!==null?`${readinessPercent()}%`:'—'}</strong><small>${loaded()?`${readinessItems.filter(i=>i.status==='Complete').length} of ${readinessItems.length} verified`:'Not yet available'}</small></div></article><article class="stat-card"><div class="stat-icon yellow">${icon('asterisk')}</div><div><span>Mandatory Complete</span><strong>${loaded()&&mandatoryTotal()>0?`${mandatoryComplete()}<span>/${mandatoryTotal()}</span>`:'—'}</strong><small>Required before clearance</small></div></article><article class="stat-card"><div class="stat-icon orange">${icon('clock-3')}</div><div><span>Pending Verification</span><strong>${metric(readinessItems.filter(i=>i.status!=='Complete').length)}</strong><small>Needs status or evidence</small></div></article><article class="stat-card"><div class="stat-icon red">${icon('shield-alert')}</div><div><span>Critical Blockers</span><strong>${metric(issues.filter(i=>i.priority==='Critical'&&i.status!=='Resolved').length)}</strong><small>Must be resolved first</small></div></article></div>
<section class="panel"><div class="panel-heading"><div><h2>Digital Pre-Opening Checklist</h2><p>Update requirement status, evidence, and remarks</p></div></div><div class="table-wrap" tabindex="0" role="region" aria-label="Launch readiness table"><table><thead><tr><th>Requirement</th><th>Category</th><th>Responsible Team</th><th>Evidence</th><th>Status</th><th></th></tr></thead><tbody>${readinessItems.length ? readinessItems.map(item=>`<tr data-search="${escapeStoreHtml(item.requirement)} ${escapeStoreHtml(item.category)} ${escapeStoreHtml(item.owner)} ${escapeStoreHtml(item.status)}"><td><strong>${escapeStoreHtml(item.requirement)}</strong><span>${item.mandatory?'Mandatory requirement':'Supporting requirement'}</span></td><td>${escapeStoreHtml(item.category)}</td><td>${escapeStoreHtml(item.owner)}</td><td>${escapeStoreHtml(item.evidence)}</td><td><span class="table-status ${statusClass(item.status)}">${escapeStoreHtml(item.status)}</span></td><td><button class="review-btn" data-edit-readiness="${escapeStoreHtml(item.id)}">Update</button></td></tr>`).join('') : stateRow(6,'storeReadiness','No readiness requirements recorded.')}</tbody></table></div></section>
${supplyReadinessPanel()}`; }

function tasksTemplate(){ return `${header('Readiness Tasks','Track preparation activities, assigned teams, due dates, and completion progress.','<button class="primary-btn" data-add-task>'+icon('plus')+' Add Task</button>')}<section class="panel"><div class="panel-heading"><div><h2>Assigned Launch Tasks</h2><p>Coordinate work without replacing specialist team systems</p></div></div><div class="table-wrap" tabindex="0" role="region" aria-label="Readiness tasks table"><table><thead><tr><th>Task</th><th>Category</th><th>Owner</th><th>Due</th><th>Priority</th><th>Status</th><th></th></tr></thead><tbody>${tasks.length ? tasks.map(task=>`<tr data-search="${escapeStoreHtml(task.task)} ${escapeStoreHtml(task.category)} ${escapeStoreHtml(task.owner)} ${escapeStoreHtml(task.status)}"><td><strong>${escapeStoreHtml(task.task)}</strong><span>${escapeStoreHtml(task.id)}</span></td><td>${escapeStoreHtml(task.category)}</td><td>${escapeStoreHtml(task.owner)}</td><td>${escapeStoreHtml(task.due)}</td><td><span class="priority ${priorityClass(task.priority)}">${escapeStoreHtml(task.priority)}</span></td><td><span class="table-status ${statusClass(task.status)}">${escapeStoreHtml(task.status)}</span></td><td><button class="review-btn" data-edit-task="${escapeStoreHtml(task.id)}">Update</button></td></tr>`).join('') : stateRow(7,'storeTasks','No launch tasks recorded for this branch.')}</tbody></table></div></section>`; }

function issueTable(list,key){ return `<div class="table-wrap" tabindex="0" role="region" aria-label="Launch issues table"><table><thead><tr><th>Issue</th><th>Category</th><th>Responsible Team</th><th>Priority</th><th>Status</th><th></th></tr></thead><tbody>${list.length ? list.map(issueItem=>`<tr data-search="${escapeStoreHtml(issueItem.title)} ${escapeStoreHtml(issueItem.category)} ${escapeStoreHtml(issueItem.owner)} ${escapeStoreHtml(issueItem.status)}"><td><strong>${escapeStoreHtml(issueItem.title)}</strong><span>${escapeStoreHtml(issueItem.reported)}</span></td><td>${escapeStoreHtml(issueItem.category)}</td><td>${escapeStoreHtml(issueItem.owner)}</td><td><span class="priority ${priorityClass(issueItem.priority)}">${escapeStoreHtml(issueItem.priority)}</span></td><td><span class="table-status ${statusClass(issueItem.status)}">${escapeStoreHtml(issueItem.status)}</span></td><td><button class="review-btn" data-edit-issue="${escapeStoreHtml(issueItem.id)}">Update</button></td></tr>`).join('') : stateRow(6,key,'No issues to show.')}</tbody></table></div>`; }
function issuesTemplate(){ return `${header('Launch Issues','Report launch blockers, assign follow-ups, and monitor resolution before opening.','<button class="primary-btn" data-add-issue>'+icon('plus')+' Report Issue</button>')}<div class="alert-banner"><div class="alert-icon">${icon('shield-alert')}</div><div><strong>${metric(openIssues().length)} unresolved launch issues</strong><span>Critical issues prevent the opening clearance request from being submitted.</span></div></div><section class="panel"><div class="panel-heading"><div><h2>Launch Issue Register</h2><p>Open, monitored, and resolved pre-opening concerns</p></div></div>${issueTable(issues,'storeIssues')}</section>`; }

function attentionItems(){
  const items = [];
  openIssues().forEach(issueItem => items.push({
    type:'issue', id:issueItem.id, icon:'triangle-alert', title:issueItem.title, badge:issueItem.status,
    reason: issueItem.details || `${issueItem.category} issue reported ${issueItem.reported}; resolve before requesting opening clearance.`
  }));
  openIncidents().forEach(incidentItem => items.push({
    type:'incident', id:incidentItem.id, icon:'shield-alert', title:incidentItem.title, badge:incidentItem.status,
    reason: incidentItem.details || `${incidentItem.category} incident reported ${incidentItem.reported}.`
  }));
  readinessItems.filter(item => item.mandatory && item.status !== 'Complete').forEach(item => items.push({
    type:'readiness', id:item.id, icon:item.category==='Staffing'?'users':'clipboard-check', title:item.requirement, badge:item.status,
    reason: item.category==='Staffing'
      ? `Staffing gap: ${item.owner} has not confirmed this mandatory requirement.`
      : `Mandatory requirement pending verification by ${item.owner}.`
  }));
  tasks.filter(task => task.status !== 'Complete' && task.due && task.due < todayIso()).forEach(task => items.push({
    type:'task', id:task.id, icon:'clock-alert', title:task.task, badge:'Overdue',
    reason:`Assigned to ${task.owner}; was due ${task.due}.`
  }));
  if(postLaunchUnlocked()){
    const action = correctiveAction();
    if(action.issue && action.status !== 'Completed') items.push({
      type:'corrective-action', id:myBranch.branchId, icon:'clipboard-list', title:'Open corrective action', badge:action.status, reason:action.issue
    });
    if(!dailyReport().id) items.push({
      type:'daily-report', id:myBranch.branchId, icon:'file-up', title:'Daily Operations Report not yet submitted', badge:'Pending',
      reason:`${myBranch.branchName} has not submitted today's Daily Operations Report.`
    });
  }
  return items;
}
function attentionTemplate(){
  const list = loaded() ? attentionItems() : [];
  return `${header('Needs Attention','Unresolved issues, incidents, staffing gaps, and incomplete operational requirements.','')}
  <section class="panel focus-panel"><div class="panel-heading"><div><h2>Items needing attention</h2><p>Launch issues, incidents, readiness gaps, and open post-launch requirements</p></div><span class="focus-count">${loaded()?`${list.length} open item${list.length===1?'':'s'}`:'Not yet available'}</span></div>
  <div class="attention-grid focus-grid">${
    !loaded()
      ? `<div class="store-state" role="status"><strong>${loadMessage()?'Could not check branch records':'Checking branch records…'}</strong><p>${loadMessage()?escapeStoreHtml(loadMessage())+' Reload to retry.':'Records must load before attention items can be identified.'}</p></div>`
      : list.length
        ? list.map(item=>`<article class="attention-card" data-search="${escapeStoreHtml(item.title)} ${escapeStoreHtml(item.badge)} ${escapeStoreHtml(item.reason)}"><div class="focus-card-top">${icon(item.icon)}<span class="store-status">${escapeStoreHtml(item.badge)}</span></div><h3>${escapeStoreHtml(item.title)}</h3><p>${escapeStoreHtml(item.reason)}</p><button class="review-btn" data-attention-review="${item.type}::${escapeStoreHtml(item.id)}">${icon('eye')} Review Item</button></article>`).join('')
        : `<div class="store-state"><strong>No items need attention</strong><p>${escapeStoreHtml(myBranch.branchName)} has no unresolved issues, incidents, or incomplete requirements right now.</p></div>`
  }</div></section>`;
}

function clearanceTemplate(){
  const current=clearance();
  const allowed=canRequestClearance();
  const mandatoryPassed=mandatoryTotal()>0 && mandatoryComplete()===mandatoryTotal();
  const criticalPassed=!issues.some(issue=>issue.priority==='Critical'&&issue.status!=='Resolved');
  const actionLabel=allowed
    ? (current.status==='Full Clearance Requested'?'Update Clearance Request':'Request Full Opening Clearance')
    : (current.reviewUpdatedAt?'Update Conditional Review':'Save Conditional Clearance Review');
  const categoryPercent=(categories)=>{ const inCategory=readinessItems.filter(i=>categories.includes(i.category)); return inCategory.length ? Math.round(inCategory.filter(i=>i.status==='Complete').length/inCategory.length*100) : null; };
  const pct = categories => loaded() && categoryPercent(categories)!==null ? `${categoryPercent(categories)}%` : '—';
  return `${header('Opening Clearance','Review the readiness summary, record the Store Manager assessment, and submit the appropriate clearance state.','')}
  <div class="stats-grid store">
    <article class="stat-card"><div class="stat-icon green">${icon('wrench')}</div><div><span>Equipment & Systems</span><strong>${pct(['Equipment','Systems'])}</strong><small>Installation and testing</small></div></article>
    <article class="stat-card"><div class="stat-icon yellow">${icon('building-2')}</div><div><span>Facility</span><strong>${pct(['Facility'])}</strong><small>Signage is non-mandatory</small></div></article>
    <article class="stat-card"><div class="stat-icon orange">${icon('users')}</div><div><span>Staffing</span><strong>${pct(['Staffing'])}</strong><small>Certified crew assigned</small></div></article>
    <article class="stat-card"><div class="stat-icon red">${icon('triangle-alert')}</div><div><span>Unresolved Issues</span><strong>${metric(openIssues().length)}</strong><small>${loaded()?`${issues.filter(i=>i.priority==='Critical'&&i.status!=='Resolved').length} critical blocker${issues.filter(i=>i.priority==='Critical'&&i.status!=='Resolved').length===1?'':'s'}`:'Not yet available'}</small></div></article>
  </div>
  <div class="clearance-layout">
    <section class="panel clearance-validation-card">
      <div class="panel-heading"><div><h2>Clearance Validation</h2><p>System checks applied before full opening clearance</p></div><span class="status ${allowed?'strong':'attention'}">${allowed?'Ready':'Conditional'}</span></div>
      <div class="branch-list">
        <article class="branch-row"><div class="branch-rank ${mandatoryPassed?'validation-pass':'validation-block'}">${icon(mandatoryPassed?'check':'x')}</div><div class="branch-name"><strong>Mandatory requirements completed</strong><span>${mandatoryComplete()} of ${mandatoryTotal()} verified</span></div><span class="status ${mandatoryPassed?'strong':'attention'}">${mandatoryPassed?'Passed':'Incomplete'}</span></article>
        <article class="branch-row"><div class="branch-rank ${criticalPassed?'validation-pass':'validation-block'}">${icon(criticalPassed?'check':'x')}</div><div class="branch-name"><strong>No unresolved critical issue</strong><span>Critical launch blockers must be closed</span></div><span class="status ${criticalPassed?'strong':'attention'}">${criticalPassed?'Passed':'Blocked'}</span></article>
        <article class="branch-row"><div class="branch-rank validation-pass">${icon('file-check-2')}</div><div class="branch-name"><strong>Readiness summary generated</strong><span>Checklist, evidence, issues, and responsible teams included</span></div><span class="status strong">Ready</span></article>
      </div>
      ${!allowed?`<div class="clearance-blocker-note"><span>${icon('shield-alert')}</span><div><strong>Full clearance remains blocked</strong><p>Complete the remaining mandatory requirements and resolve any unresolved critical issue. You can still save this review as Conditional Clearance.</p></div></div>`:''}
    </section>
    <section class="panel clearance-request-card">
      <div class="clearance-status-strip ${allowed?'ready':'conditional'}"><span>${icon(allowed?'badge-check':'shield-alert')}</span><div><small>CURRENT DECISION</small><strong>${escapeStoreHtml(current.status)}</strong><p>${allowed?'All mandatory controls have passed.':`${escapeStoreHtml(myBranch.branchName)} may not receive full opening clearance yet.`}</p></div></div>
      <div class="clearance-form">
        <label class="clearance-date-field"><span>Proposed Opening Date</span><input id="proposedOpeningDate" type="date" value="${escapeStoreHtml(current.proposedOpeningDate)}"></label>
        <div class="clearance-remarks-field">
          <div class="remarks-heading"><label for="clearanceRemarks">Store Manager Remarks</label><button type="button" id="useClearanceSummary">Use readiness summary</button></div>
          <textarea id="clearanceRemarks" maxlength="500" rows="7" placeholder="Summarize readiness, remaining blockers, and the recommended clearance decision...">${escapeStoreHtml(current.remarks)}</textarea>
          <div class="remarks-footer"><span>${icon('info')} Include the decision rationale and any remaining dependency.</span><strong id="clearanceRemarksCount">${(current.remarks||'').length}/500</strong></div>
        </div>
        ${current.reviewUpdatedAt?`<div class="clearance-saved-note">${icon('check-circle-2')} Conditional review saved ${escapeStoreHtml(current.reviewUpdatedAt)}</div>`:''}
        <p id="clearanceError" class="store-inline-error" role="alert" aria-live="assertive"></p>
        <button class="primary-btn clearance-submit-btn" id="requestClearance">${icon(allowed?'send':'save')} ${actionLabel}</button>
        <small class="clearance-submit-help">${allowed?'This sends the branch for full opening-clearance approval.':'This records the Store Manager review while retaining Conditional Clearance.'}</small>
      </div>
    </section>
  </div>`;
}

function postLaunchTemplate(){
  const ready=loaded();
  const unlocked=ready && postLaunchUnlocked();
  const report=dailyReport();
  const action=correctiveAction();
  const correctiveRows=STORES.storeCorrectiveActions.records.filter(item=>item.branchId===myBranch.branchId);
  const logEntries=operationalLog.filter(entry=>entry.branchId===myBranch.branchId).sort((a,b)=>a.time<b.time?-1:1);
  const actions=[
    {title:'Daily Operations Report',description:`Encode ${myBranch.branchName} sales, attendance, operational controls, and the Store Manager note.`,icon:'file-up',button:report.id?'Edit':'Open'},
    {title:'Operational Log',description:`Maintain today's timestamped ${myBranch.branchName} operating-day entries and evidence references.`,icon:'notebook-pen',button:'Open'},
    {title:'Incident Report',description:incidents.length?`${incidents.length} incident${incidents.length===1?'':'s'} on record for this branch.`:'No incident has been reported for this branch.',icon:'shield-check',button:'Open'},
    {title:'Corrective Actions',description:action.issue?`${escapeStoreHtml(action.issue)} • ${escapeStoreHtml(action.responsible)} • ${action.status}`:'Record the issue, corrective response, owner, target date, priority, and progress evidence.',icon:'clipboard-check',button:action.issue?'Edit':'Open'},
    {title:'Launch Issues',description:openIssues().length?`${openIssues().length} unresolved launch issue${openIssues().length===1?'':'s'} carried over from pre-opening.`:'No unresolved launch issues carried over from pre-opening.',icon:'triangle-alert',button:'View',nav:'issues'}
  ];

  return `${header('Post-Launch Reports','Submit operational information required by the Area Manager without duplicating POS or ERP functions.','',true)}
    ${unlocked?'':`<div class="alert-banner"><div class="alert-icon">${icon('lock-keyhole')}</div><div><strong>Post-launch reporting is currently locked</strong><span>${!ready?'Loading branch records…':`This section becomes available once ${escapeStoreHtml(myBranch.branchName)} receives full opening clearance.`}</span></div>${ready?`<button data-open-section="clearance">Review clearance ${icon('arrow-right')}</button>`:''}</div>`}
    <div class="stats-grid store">
      <article class="stat-card"><div class="stat-icon green">${icon('file-text')}</div><div><span>Daily Operations Report</span><strong>${!ready?'—':unlocked?(report.id?'Updated':'Draft'):'Locked'}</strong><small>${!ready?'Not yet available':report.id||'Not yet submitted'}</small></div></article>
      <article class="stat-card"><div class="stat-icon yellow">${icon('notebook-tabs')}</div><div><span>Operational Log</span><strong>${!ready?'—':unlocked?logEntries.length:'—'}</strong><small>Entries recorded today</small></div></article>
      <article class="stat-card"><div class="stat-icon orange">${icon('shield-check')}</div><div><span>Incident Reports</span><strong>${!ready?'—':unlocked?incidents.length:'—'}</strong><small>${!ready?'Not yet available':incidents.length?'On record':'No incident recorded'}</small></div></article>
      <article class="stat-card wide"><div class="stat-icon red">${icon('clipboard-list')}</div><div><span>Corrective Actions</span><strong>${!ready?'—':unlocked?correctiveRows.length:'—'}</strong><small>${!ready?'Not yet available':correctiveRows.length?`${correctiveRows.filter(item=>item.status!=='Completed').length} open`:'No action encoded yet'}</small></div></article>
    </div>
    <section class="panel"><div class="panel-heading"><div><h2>Reporting Actions</h2><p>Lightweight workflows connected to Area Manager review</p></div></div><div class="branch-list">
      ${actions.map((item,index)=>`<article class="branch-row"><div class="branch-rank">${icon(item.icon)}</div><div class="branch-name"><strong>${item.title}</strong><span>${item.description}</span></div><button class="review-btn" ${item.nav?`data-open-section="${item.nav}"`:`data-post-action="${index}"`} ${unlocked?'':'disabled'}>${item.button}</button></article>`).join('')}
    </div></section>
    ${unlocked?`<section class="panel"><div class="panel-heading"><div><h2>Corrective Action Register</h2><p>${correctiveRows.length} branch actions</p></div></div><div class="table-wrap" tabindex="0" role="region" aria-label="Corrective action register"><table><thead><tr><th>Issue</th><th>Responsible</th><th>Target</th><th>Priority</th><th>Status</th><th></th></tr></thead><tbody>${correctiveRows.map(item=>`<tr data-search="${escapeStoreHtml(`${item.issue} ${item.responsible} ${item.status}`)}"><td><strong>${escapeStoreHtml(item.issue)}</strong><span>${escapeStoreHtml(item.id)}</span></td><td>${escapeStoreHtml(item.responsible)}</td><td>${escapeStoreHtml(item.targetDate)}</td><td>${escapeStoreHtml(item.priority)}</td><td>${escapeStoreHtml(item.status)}</td><td><button class="review-btn" data-edit-corrective="${escapeStoreHtml(item.id)}">Review</button></td></tr>`).join('')}</tbody></table></div></section>`:''}`;
}

function reportsTemplate(){
  return `${header('Branch Reports','Download branch records or export a report for printing or saving as PDF. Reports cover only your assigned branch.','',true)}
  <section class="panel store-reports"><div class="panel-heading"><div><h2>${escapeStoreHtml(myBranch.branchName)} reporting</h2><p>Reports include loaded records for ${escapeStoreHtml(myBranch.branchId)} within the selected period.</p></div></div>
  <div class="store-report-filters">
    <label for="storeReportType">Report Type<select id="storeReportType">
      <option value="operations">Branch Operations Summary</option>
      <option value="incident">Incident &amp; Compliance Register</option>
    </select></label>
    <label for="storeReportFrom">Period from<input id="storeReportFrom" type="date"></label>
    <label for="storeReportTo">Period to<input id="storeReportTo" type="date"></label>
  </div>
  <p class="store-report-period-help">Branch Operations Summary uses the operational log date. Incident &amp; Compliance Register uses the incident/issue reported date. Both dates are inclusive, and the branch scope is always ${escapeStoreHtml(myBranch.branchId)} only.</p>
  <div class="store-report-actions">
    <button class="csv-download-btn" id="downloadStoreCSV" type="button" ${loaded()?'':'disabled'}>Download CSV</button>
    <button class="primary-btn" id="exportStoreReport" type="button" ${loaded()?'':'disabled'}>Export report</button>
  </div>
  <p id="storeReportError" role="alert">${!loaded()?(loadMessage()?escapeStoreHtml(loadMessage())+' Reload to retry.':'Loading branch records…'):''}</p>
  </section>`;
}

function settingsTemplate(){ return `${header('Settings',`Manage ${escapeStoreHtml(accountDisplayName)}’s Store Manager dashboard preferences.`,'')}<div class="settings-grid"><section class="panel settings-card"><div class="panel-heading"><div><h2>Profile Information</h2><p>Displayed in readiness and clearance records</p></div></div><div class="settings-form"><label>Full Name<input value="${escapeStoreHtml(accountDisplayName)}"></label><label>Role<input value="Store Manager" disabled></label><label>Assigned Branch<input value="${escapeStoreHtml(myBranch.branchId)} — ${escapeStoreHtml(myBranch.branchName)}" disabled></label><label>Email Address<input value="${escapeStoreHtml(signedInAccount.email || '')}"></label><button class="primary-btn compact save-settings">Save Changes</button><p class="store-inline-error settings-error" role="alert" aria-live="assertive"></p></div></section><section class="panel settings-card"><div class="panel-heading"><div><h2>Notifications</h2><p>Select the launch updates you want to receive</p></div></div><div class="settings-form toggles"><label><input type="checkbox" checked> Pending and overdue readiness tasks</label><label><input type="checkbox" checked> Critical launch issue alerts</label><label><input type="checkbox" checked> Staff certification updates</label><label><input type="checkbox" checked> Opening clearance decisions</label><label><input type="checkbox"> Daily launch summary email</label><button class="primary-btn compact save-settings">Update Preferences</button><p class="store-inline-error settings-error" role="alert" aria-live="assertive"></p></div></section></div>`; }

const templates = {overview:overviewTemplate, readiness:readinessTemplate, tasks:tasksTemplate, issues:issuesTemplate, attention:attentionTemplate, clearance:clearanceTemplate, postlaunch:postLaunchTemplate, reports:reportsTemplate, settings:settingsTemplate};
const SEARCH_PLACEHOLDER = {
  reports:'Search unavailable on Reports',
  settings:'Search unavailable on Settings'
};
function updateSearchScope(section){
  const box=document.getElementById('globalSearch');
  if(!box) return;
  const disabled = section==='reports' || section==='settings';
  box.disabled = disabled;
  box.placeholder = SEARCH_PLACEHOLDER[section] || 'Search readiness tasks, issues, or reports...';
  if(disabled) box.value='';
}
// Fields whose value must survive a live Firestore refresh of the *same*
// section, so a manager mid-typing a clearance review or report filter never
// loses that draft just because another collection pushed an update.
const PRESERVE_ON_REFRESH = ['storeReportType','storeReportFrom','storeReportTo','proposedOpeningDate','clearanceRemarks'];
function sectionDraftSnapshot(){
  const selector=activeSection==='clearance'?'.clearance-form':activeSection==='settings'?'.settings-grid':null;
  if(!selector) return '';
  return JSON.stringify([...pageContent.querySelectorAll(`${selector} :is(input,select,textarea)`)].map((field,index)=>[field.id||field.name||`${field.type}-${index}`,field.type==='checkbox'?field.checked:field.value]));
}
function sectionDraftIsDirty(){ return Boolean(sectionDraftBaseline) && sectionDraftSnapshot()!==sectionDraftBaseline; }
function renderSection(section=activeSection){
  const wasDirty=sectionDraftIsDirty();
  const same = section===activeSection;
  const activeElement=document.activeElement;
  const focusWasInside=same && pageContent.contains(activeElement);
  const focusId=focusWasInside?activeElement.id:'';
  const focusData=focusWasInside?Object.entries(activeElement.dataset)[0]:null;
  const selection=focusWasInside && typeof activeElement.selectionStart==='number'?[activeElement.selectionStart,activeElement.selectionEnd]:null;
  const preserved = same ? PRESERVE_ON_REFRESH.map(id=>[id,document.getElementById(id)?.value]) : [];
  activeSection=section;
  pageContent.innerHTML=templates[section]();
  pageContent.dataset.currentSection=section;
  document.querySelectorAll('.nav-item[data-section]').forEach(item=>{
    const current=item.dataset.section===section;
    item.classList.toggle('active',current);
    if(current) item.setAttribute('aria-current','page'); else item.removeAttribute('aria-current');
  });
  updateBadges();
  initIcons();
  applySearch(document.getElementById('globalSearch').value);
  updateSearchScope(section);
  if(section==='settings') applySettingsForm(pageContent, savedSettings);
  preserved.forEach(([id,value])=>{
    const node=document.getElementById(id);
    if(node && value!==undefined){
      node.value=value;
      if(id==='clearanceRemarks'){
        const counter=document.getElementById('clearanceRemarksCount');
        if(counter) counter.textContent=`${value.length}/500`;
      }
    }
  });
  if(!same || !wasDirty) sectionDraftBaseline=sectionDraftSnapshot();
  if(focusWasInside){
    const focusTarget=focusId?document.getElementById(focusId):focusData?[...pageContent.querySelectorAll('*')].find(node=>node.tagName===activeElement.tagName && node.dataset[focusData[0]]===focusData[1]):null;
    focusTarget?.focus({preventScroll:true});
    if(selection && focusTarget?.setSelectionRange) focusTarget.setSelectionRange(...selection);
  }
  // Re-rendering the same section after a live Firestore push must not yank
  // the manager back to the top of the page while they're reading or typing.
  if(!same) window.scrollTo({top:0,behavior:'smooth'});
}

let savedSettings = null;

/* ---------- Report model: branch-scoped only, honest "Not available" when a
   source is missing, never a fabricated statistic. ---------- */
function withinPeriod(dateStr, from, to){
  if(!dateStr) return !from && !to;
  const date = dateStr.slice(0,10);
  return (!from || date >= from) && (!to || date <= to);
}
function buildStoreReport(type, from, to){
  if(from && to && from > to) throw new ValidationError('Period to must be on or after Period from.');
  if(type==='operations'){
    const rows = operationalLog.filter(entry=>withinPeriod(entry.date,from,to)).sort((a,b)=>a.date===b.date?(a.time<b.time?-1:1):(a.date<b.date?-1:1));
    const report = dailyReport();
    return {
      title:'Branch Operations Summary Report', prefix:'BOS', dateField:'Operational log date',
      columns:['Date','Time','Operational Activity','Status','Evidence Reference'],
      rows:rows.map(r=>[r.date,r.time,r.activity,r.status,r.evidence]),
      summary:[
        ['Branch', `${myBranch.branchId} — ${myBranch.branchName}`],
        ['Branch Stage', myBranch.stage==='post-launch'?'Operating branch':'Pre-opening branch'],
        ['Launch Readiness', loaded()&&readinessPercent()!==null?`${readinessPercent()}%`:'Not available'],
        ['Open Readiness Items', loaded()?String(readinessItems.filter(i=>i.status!=='Complete').length):'Not available'],
        ['Open Launch Issues', loaded()?String(openIssues().length):'Not available'],
        ['Opening Clearance Status', loaded()?clearance().status:'Not available'],
        ['Operational Log Entries in Period', String(rows.length)],
        ['Daily Operations Report on File', loaded()?(report.id?`Yes (${report.id})`:'Not yet submitted'):'Not available']
      ]
    };
  }
  if(type==='incident'){
    const combined = [
      ...issues.map(record=>({...record, recordType:'Launch Issue'})),
      ...incidents.map(record=>({...record, recordType:'Incident'}))
    ].filter(record=>withinPeriod(record.reported,from,to));
    combined.sort((a,b)=>a.reported<b.reported?1:-1);
    return {
      title:'Incident & Compliance Register', prefix:'ICR', dateField:'Incident/issue reported date',
      columns:['Record ID','Type','Reported','Title','Category','Owner','Priority','Status','Details'],
      rows:combined.map(r=>[r.id,r.recordType,r.reported,r.title,r.category,r.owner,r.priority,r.status,r.details]),
      summary:[
        ['Branch', `${myBranch.branchId} — ${myBranch.branchName}`],
        ['Total Records', String(combined.length)],
        ['Unresolved', String(combined.filter(r=>r.status!=='Resolved').length)],
        ['Resolved', String(combined.filter(r=>r.status==='Resolved').length)],
        ['Critical Priority', String(combined.filter(r=>r.priority==='Critical').length)]
      ]
    };
  }
  throw new ValidationError('Unknown report type.');
}

/* ---------- Modal ---------- */

const MODAL_EYEBROW = {
  readiness:'LAUNCH READINESS', task:'READINESS TASKS', issue:'LAUNCH ISSUES', incident:'INCIDENT REPORT',
  'daily-report':'DAILY OPERATIONS REPORT', 'operational-log':'OPERATIONAL LOG', 'corrective-action':'CORRECTIVE ACTION'
};
const MODAL_DESCRIPTION = {
  readiness:'Update the selected readiness requirement and save your changes.',
  task:'Update the selected readiness task and save your changes.',
  issue:'Report or update a launch issue and its resolution.',
  incident:`Record an operational incident for ${myBranch.branchName}.`,
  'daily-report':'Encode the Daily Operations Report submitted to Area Management.',
  'operational-log':`Encode ${myBranch.branchName}'s timestamped operational activities and supporting evidence.`,
  'corrective-action':'Create an accountable and time-bound response to an operational finding.'
};

function modalFields(type, data={}){
  if(type==='readiness') return `<label>Requirement</label><input id="modalName" value="${escapeStoreHtml(data.requirement||'')}"><label>Status</label><select id="modalStatus"><option ${data.status==='Pending'?'selected':''}>Pending</option><option ${data.status==='In Progress'?'selected':''}>In Progress</option><option ${data.status==='Complete'?'selected':''}>Complete</option></select><label>Evidence / Verification</label><input id="modalEvidence" value="${escapeStoreHtml(data.evidence||'')}" placeholder="e.g., Completion photo"><label>Remarks</label><textarea id="modalRemarks" rows="4">${escapeStoreHtml(data.remarks||'')}</textarea>`;
  if(type==='task') return `<label>Task</label><input id="modalName" value="${escapeStoreHtml(data.task||'')}"><label>Owner</label><input id="modalOwner" value="${escapeStoreHtml(data.owner||'')}"><label>Due Date</label><input id="modalDue" type="date" value="${escapeStoreHtml(data.due||todayIso())}"><label>Status</label><select id="modalStatus"><option ${data.status==='Pending'?'selected':''}>Pending</option><option ${data.status==='In Progress'?'selected':''}>In Progress</option><option ${data.status==='Complete'?'selected':''}>Complete</option></select><label>Priority</label><select id="modalPriority"><option ${data.priority==='Low'?'selected':''}>Low</option><option ${data.priority==='Medium'?'selected':''}>Medium</option><option ${data.priority==='High'?'selected':''}>High</option></select>`;
  if(type==='issue') return `<label>Issue</label><input id="modalName" value="${escapeStoreHtml(data.title||'')}"><label>Responsible Team</label><input id="modalOwner" value="${escapeStoreHtml(data.owner||'')}"><label>Priority</label><select id="modalPriority"><option ${data.priority==='Medium'?'selected':''}>Medium</option><option ${data.priority==='High'?'selected':''}>High</option><option ${data.priority==='Critical'?'selected':''}>Critical</option></select><label>Status</label><select id="modalStatus"><option ${data.status==='Open'?'selected':''}>Open</option><option ${data.status==='In Progress'?'selected':''}>In Progress</option><option ${data.status==='Resolved'?'selected':''}>Resolved</option></select><label>Resolution Notes</label><textarea id="modalRemarks" rows="4" placeholder="Describe what happened and the response so far...">${escapeStoreHtml(data.details||'')}</textarea>`;
  if(type==='incident') return `<label>Incident</label><input id="modalName" value="${escapeStoreHtml(data.title||'')}"><label>Responsible Team</label><input id="modalOwner" value="${escapeStoreHtml(data.owner||'')}"><label>Priority</label><select id="modalPriority"><option ${data.priority==='Medium'?'selected':''}>Medium</option><option ${data.priority==='High'?'selected':''}>High</option><option ${data.priority==='Critical'?'selected':''}>Critical</option></select><label>Status</label><select id="modalStatus"><option ${data.status==='Reported'?'selected':''}>Reported</option><option ${data.status==='Acknowledged'?'selected':''}>Acknowledged</option><option ${data.status==='Resolved'?'selected':''}>Resolved</option></select><label>Incident Details</label><textarea id="modalRemarks" rows="4" placeholder="Describe what happened and the response so far...">${escapeStoreHtml(data.details||'')}</textarea>`;
  if(type==='daily-report'){ const report=dailyReport(); return `<div class="post-launch-form daily-report-form">
    <div class="form-grid">
      <label>Branch<input id="dailyBranch" value="${escapeStoreHtml(report.branch)}" disabled></label>
      <label>Reporting Date<input id="dailyReportingDate" type="date" value="${escapeStoreHtml(report.reportingDate||todayIso())}" required></label>
      <label>Submission Time<input id="dailySubmissionTime" type="time" value="${escapeStoreHtml(report.submissionTime)}" required></label>
      <label>Sales Status<select id="dailySalesStatus"><option value="" disabled ${report.salesStatus?'':'selected'}>Select sales status</option><option ${report.salesStatus==='Above Target'?'selected':''}>Above Target</option><option ${report.salesStatus==='On Target'?'selected':''}>On Target</option><option ${report.salesStatus==='Below Target'?'selected':''}>Below Target</option></select></label>
      <label>Sales Summary<input id="dailySalesSummary" value="${escapeStoreHtml(report.salesSummary)}" placeholder="e.g., ₱96,200.00" required></label>
    </div>
    <fieldset class="report-fieldset"><legend>Attendance</legend><div class="attendance-grid">
      <label>Present<input id="dailyAttendancePresent" type="number" min="0" value="${report.attendancePresent??''}" required></label>
      <label>Scheduled<input id="dailyAttendanceScheduled" type="number" min="0" value="${report.attendanceScheduled??''}" required></label>
      <div class="attendance-preview"><span>Recorded Attendance</span><strong>${report.attendancePresent!==''&&report.attendancePresent!=null?report.attendancePresent:'—'} present / ${report.attendanceScheduled!==''&&report.attendanceScheduled!=null?report.attendanceScheduled:'—'} scheduled</strong></div>
    </div></fieldset>
    <label>Operations — Checklist Complete<select id="dailyChecklistComplete"><option value="" disabled ${report.checklistComplete?'':'selected'}>Select status</option><option ${report.checklistComplete==='Yes'?'selected':''}>Yes</option><option ${report.checklistComplete==='No'?'selected':''}>No</option></select></label>
    <label>Manager Note<textarea id="dailyManagerNote" rows="5" required>${escapeStoreHtml(report.managerNote)}</textarea></label>
  </div>`; }
  if(type==='operational-log'){ const entries=operationalLog.filter(entry=>entry.branchId===myBranch.branchId).sort((a,b)=>a.time<b.time?-1:1); return `<div class="post-launch-form operational-log-form">
    <div class="operational-log-heading"><div><strong>${formatWhen({toDate:()=>new Date()})} — ${escapeStoreHtml(myBranch.branchName)}</strong><span>Encode the time, activity, outcome, and evidence reference for each operating-day update.</span></div><button type="button" class="text-btn" data-add-log-row>${icon('plus')} Add Entry</button></div>
    <div class="operational-log-editor">${entries.map((entry,index)=>`<article class="operational-log-entry" data-log-id="${escapeStoreHtml(entry.id)}" data-log-index="${index}">
      <div class="log-entry-number">${String(index+1).padStart(2,'0')}</div>
      <div class="log-entry-fields">
        <label>Time<input data-log-field="time" type="time" value="${escapeStoreHtml(entry.time)}" required></label>
        <label>Operational Activity<textarea data-log-field="activity" rows="2" required>${escapeStoreHtml(entry.activity)}</textarea></label>
        <label>Status<select data-log-field="status">${['Complete','Normal','Resolved','Compliant','Action Required'].map(status=>`<option ${entry.status===status?'selected':''}>${status}</option>`).join('')}</select></label>
        <label>Evidence Reference<input data-log-field="evidence" value="${escapeStoreHtml(entry.evidence)}" required></label>
      </div>
    </article>`).join('')}</div>
  </div>`; }
  if(type==='corrective-action'){ const action=data?.issue?data:correctiveAction(); return `<div class="post-launch-form corrective-action-form">
    <div class="corrective-form-intro"><span>${icon('clipboard-check')}</span><div><strong>${escapeStoreHtml(myBranch.branchName)} Corrective Action Record</strong><p>Document the identified finding, accountable owner, target resolution, and supporting progress details.</p></div></div>
    <label class="corrective-field full"><span>Issue / Finding <em>Required</em></span><textarea id="correctiveIssue" rows="3" placeholder="Describe the identified issue..." required>${escapeStoreHtml(action.issue)}</textarea></label>
    <label class="corrective-field full"><span>Corrective Action <em>Required</em></span><textarea id="correctiveActionText" rows="3" placeholder="Describe the action that will be taken..." required>${escapeStoreHtml(action.action)}</textarea></label>
    <div class="form-grid corrective-grid">
      <label class="corrective-field"><span>Person Responsible <em>Required</em></span><input id="correctiveResponsible" list="correctiveResponsibleOptions" value="${escapeStoreHtml(action.responsible)}" placeholder="Select or enter a person" required><datalist id="correctiveResponsibleOptions"><option value="${escapeStoreHtml(accountDisplayName)} — Store Manager"><option value="IT Team"><option value="Technical Team"><option value="Supply Chain Officer"><option value="Contractor"></datalist></label>
      <label class="corrective-field"><span>Target Completion Date <em>Required</em></span><input id="correctiveTargetDate" type="date" value="${escapeStoreHtml(action.targetDate)}" required></label>
      <label class="corrective-field"><span>Priority <em>Required</em></span><select id="correctivePriority"><option ${action.priority==='Low'?'selected':''}>Low</option><option ${action.priority==='Medium'?'selected':''}>Medium</option><option ${action.priority==='High'?'selected':''}>High</option><option ${action.priority==='Critical'?'selected':''}>Critical</option></select></label>
      <label class="corrective-field"><span>Status <em>Required</em></span><select id="correctiveStatus"><option ${action.status==='Open'?'selected':''}>Open</option><option ${action.status==='In Progress'?'selected':''}>In Progress</option><option ${action.status==='Monitoring'?'selected':''}>Monitoring</option><option ${action.status==='Completed'?'selected':''}>Completed</option></select></label>
    </div>
    <label class="corrective-field full"><span>Remarks / Evidence <small>Optional</small></span><textarea id="correctiveRemarks" rows="3" placeholder="Add progress updates or supporting details...">${escapeStoreHtml(action.remarks)}</textarea></label>
  </div>`; }
  return '';
}
function openModal(type, id=null, title='Update Record'){
  const collection={readiness:readinessItems, task:tasks, issue:issues, incident:incidents,'corrective-action':STORES.storeCorrectiveActions.records}[type];
  const data=collection&&id?collection.find(item=>item.id===id):{};
  const isPostLaunch=['daily-report','operational-log','corrective-action'].includes(type);
  activeModal={type,id};
  modalOpener=document.activeElement;
  modalEyebrow.textContent=MODAL_EYEBROW[type]||'STORE UPDATE';
  modalTitle.textContent=title;
  modalDescription.textContent=MODAL_DESCRIPTION[type]||'Update the selected store record and save your changes.';
  document.getElementById('modalError').textContent='';
  modalBody.innerHTML=modalFields(type,data);
  modalInitialDraft=modalDraftSnapshot();
  modal.classList.toggle('post-launch-report-modal',isPostLaunch);
  saveButton.textContent=type==='corrective-action'?'Save Corrective Action':type==='daily-report'?'Save Report':type==='operational-log'?'Save Operational Log':type==='incident'?'Save Incident Report':'Save Update';
  modal.classList.add('open');
  modal.setAttribute('aria-hidden','false');
  setTimeout(()=>modalBody.querySelector('input,select,textarea')?.focus(),0);
  initIcons();
}
function modalDraftSnapshot(){
  return JSON.stringify([...modalBody.querySelectorAll('input,select,textarea')].map((field,index)=>[field.id||`${field.dataset.logField||'field'}-${index}`,field.type==='checkbox'?field.checked:field.value]));
}
function closeModal(force=false){
  if(savingModal && !force) return;
  if(!force && activeModal && modalDraftSnapshot()!==modalInitialDraft && !window.confirm('Discard the unsaved changes in this form?')) return;
  modal.classList.remove('open','post-launch-report-modal');
  modal.setAttribute('aria-hidden','true');
  activeModal=null;
  if(modalOpener && document.body.contains(modalOpener) && typeof modalOpener.focus==='function') modalOpener.focus();
  else pageContent.focus();
  modalOpener=null;
  modalInitialDraft='';
}

function value(id){ return document.getElementById(id)?.value.trim()||''; }
function findRecord(records,id,label){ const record=records.find(item=>item.id===id); if(!record) throw new ValidationError(`${label} ${id} no longer exists. Refresh and try again.`); return record; }

async function persistModal(){
  const {type,id}=activeModal;
  if(type==='readiness'){
    const fields={requirement:requiredText(value('modalName'),'Requirement',160), status:oneOf(value('modalStatus'),['Pending','In Progress','Complete'],'Status'), evidence:optionalText(value('modalEvidence'),'Evidence',200)||'Pending evidence', remarks:optionalText(value('modalRemarks'),'Remarks',1000), branchId:myBranch.branchId};
    if(id){ const existing=findRecord(readinessItems,id,'Requirement'); await saveRecord('storeReadiness',id,{...fields,category:existing.category,owner:existing.owner,mandatory:existing.mandatory},session); return 'Readiness requirement updated successfully.'; }
    const newId=await createWithSequence('storeReadiness',{counter:'storeReadiness',start:highestNumber(readinessItems,/^RDY-(\d+)$/)+1,format:n=>`RDY-${String(n).padStart(3,'0')}`},{...fields,category:'Other',owner:accountDisplayName,mandatory:false},session);
    return `${newId} added successfully.`;
  }
  if(type==='task'){
    const fields={task:requiredText(value('modalName'),'Task',160), owner:requiredText(value('modalOwner'),'Owner',80), due:isoDate(value('modalDue'),'Due date',{required:false})||todayIso(), status:oneOf(value('modalStatus'),['Pending','In Progress','Complete'],'Status'), priority:oneOf(value('modalPriority'),['Low','Medium','High'],'Priority'), branchId:myBranch.branchId};
    if(id){ const existing=findRecord(tasks,id,'Task'); await saveRecord('storeTasks',id,{...fields,category:existing.category},session); return 'Readiness task updated successfully.'; }
    const newId=await createWithSequence('storeTasks',{counter:'storeTasks',start:highestNumber(tasks,/^TSK-(\d+)$/)+1,format:n=>`TSK-${String(n).padStart(3,'0')}`},{...fields,category:'Operations'},session);
    return `${newId} added successfully.`;
  }
  if(type==='issue'){
    const fields={title:requiredText(value('modalName'),'Issue',160), owner:requiredText(value('modalOwner'),'Responsible team',80), priority:oneOf(value('modalPriority'),['Medium','High','Critical'],'Priority'), status:oneOf(value('modalStatus'),['Open','In Progress','Resolved'],'Status'), details:optionalText(value('modalRemarks'),'Resolution notes',1000), branchId:myBranch.branchId};
    if(id){ const existing=findRecord(issues,id,'Issue'); await saveRecord('storeIssues',id,{...fields,category:existing.category,reported:existing.reported},session); return 'Launch issue updated successfully.'; }
    const newId=await createWithSequence('storeIssues',{counter:'storeIssues',start:highestNumber(issues,/^ISS-(\d+)$/)+1,format:n=>`ISS-${String(n).padStart(3,'0')}`},{...fields,category:'Other',reported:todayIso()},session);
    return `${newId} reported successfully.`;
  }
  if(type==='incident'){
    const fields={title:requiredText(value('modalName'),'Incident',160), owner:requiredText(value('modalOwner'),'Responsible team',80), priority:oneOf(value('modalPriority'),['Medium','High','Critical'],'Priority'), status:oneOf(value('modalStatus'),['Reported','Acknowledged','Resolved'],'Status'), details:requiredText(value('modalRemarks'),'Incident details',1000), branchId:myBranch.branchId};
    if(id){ const existing=findRecord(incidents,id,'Incident'); await saveRecord('storeIncidents',id,{...fields,category:existing.category,reported:existing.reported},session); return 'Incident report updated successfully.'; }
    const newId=await createWithSequence('storeIncidents',{counter:'storeIncidents',start:highestNumber(incidents,/^INC-\d{4}-(\d+)$/)+1,format:n=>`INC-${new Date().getFullYear()}-${String(n).padStart(4,'0')}`},{...fields,category:'Operations',reported:todayIso()},session);
    return `${newId} reported successfully.`;
  }
  if(type==='daily-report'){
    const reportingDate=isoDate(value('dailyReportingDate'),'Reporting date');
    const fields={
      branchId:myBranch.branchId, branch:`${myBranch.branchId} — ${myBranch.branchName}`, reportingDate,
      submissionTime:requiredText(value('dailySubmissionTime'),'Submission time'),
      salesStatus:oneOf(value('dailySalesStatus'),['Above Target','On Target','Below Target'],'Sales status'),
      salesSummary:requiredText(value('dailySalesSummary'),'Sales summary',60),
      attendancePresent:wholeNumber(value('dailyAttendancePresent'),'Attendance present',0,500),
      attendanceScheduled:wholeNumber(value('dailyAttendanceScheduled'),'Attendance scheduled',0,500),
      checklistComplete:oneOf(value('dailyChecklistComplete'),['Yes','No'],'Checklist complete'),
      managerNote:requiredText(value('dailyManagerNote'),'Manager note',1000)
    };
    const reportId=`DOR-${myBranch.branchId}-${reportingDate.replace(/-/g,'')}`;
    await saveRecord('storeDailyReports',reportId,fields,session);
    return 'Daily Operations Report updated successfully.';
  }
  if(type==='operational-log'){
    const rows=Array.from(modalBody.querySelectorAll('.operational-log-entry'));
    if(!rows.length) throw new ValidationError('Add at least one operational log entry before saving.');
    const writes=rows.map(async (row,index)=>{
      const fields={branchId:myBranch.branchId, date:todayIso()};
      row.querySelectorAll('[data-log-field]').forEach(field=>{ fields[field.dataset.logField]=field.value.trim(); });
      requiredText(fields.time,'Entry time'); requiredText(fields.activity,'Entry activity',500); requiredText(fields.evidence,'Entry evidence reference',80);
      const existingId=row.dataset.logId;
      if(existingId) return saveRecord('storeOperationalLogs',existingId,fields,session);
      const id=await createWithSequence('storeOperationalLogs',{counter:'storeOperationalLogs',start:highestNumber(operationalLog,/^LOG-(\d+)$/)+1+index,format:n=>`LOG-${String(n).padStart(5,'0')}`},fields,session);
      row.dataset.logId=id;
      return id;
    });
    const results=await Promise.allSettled(writes);
    const failedWrite=results.find(result=>result.status==='rejected');
    if(failedWrite) throw failedWrite.reason;
    return 'Operational Log updated successfully.';
  }
  if(type==='corrective-action'){
    const fields={
      issue:requiredText(value('correctiveIssue'),'Issue / finding',1000),
      action:requiredText(value('correctiveActionText'),'Corrective action',1000),
      responsible:requiredText(value('correctiveResponsible'),'Person responsible',80),
      targetDate:isoDate(value('correctiveTargetDate'),'Target completion date'),
      priority:oneOf(value('correctivePriority'),['Low','Medium','High','Critical'],'Priority'),
      status:oneOf(value('correctiveStatus'),['Open','In Progress','Monitoring','Completed'],'Status'),
      remarks:optionalText(value('correctiveRemarks'),'Remarks',1000),
      branchId:myBranch.branchId
    };
    await saveRecord('storeCorrectiveActions',id||myBranch.branchId,fields,session);
    return 'Corrective action saved successfully.';
  }
  throw new ValidationError('This action cannot be saved.');
}

function setBusy(button,busy,label='Saving…'){
  if(!button) return;
  if(busy){ button.dataset.label=button.textContent; button.textContent=label; }
  else if(button.dataset.label){ button.textContent=button.dataset.label; }
  button.disabled=busy;
}
function ensureConnected(){ if(session) return true; showToast('Connecting to Firestore. Try again in a moment.'); return false; }

// Icon/section shown in the notification bell for each modal type, once its
// save has actually succeeded (see saveModal() below).
const MODAL_NOTIFY = {
  readiness:{icon:'clipboard-check',section:'readiness'},
  task:{icon:'list-checks',section:'tasks'},
  issue:{icon:'triangle-alert',section:'issues'},
  incident:{icon:'shield-alert',section:'postlaunch'},
  'daily-report':{icon:'file-up',section:'postlaunch'},
  'operational-log':{icon:'notebook-pen',section:'postlaunch'},
  'corrective-action':{icon:'clipboard-list',section:'postlaunch'}
};

async function saveModal(){
  if(!activeModal||saveButton.disabled||!ensureConnected()) return;
  const modalType=activeModal.type;
  const inlineError=document.getElementById('modalError');
  inlineError.textContent='';
  savingModal=true;
  setBusy(saveButton,true);
  try{
    const message=await persistModal();
    closeModal(true);
    showToast(message);
    const meta=MODAL_NOTIFY[modalType]||{};
    if(typeof window!=='undefined'&&window.B2BNotify)window.B2BNotify({title:message,icon:meta.icon,section:meta.section});
  }catch(error){
    if(!(error instanceof ValidationError)) console.error('Could not save store update:',error);
    const message=describeError(error,'save this update');
    inlineError.textContent=message;
    showToast(message,'error');
    if(error instanceof ValidationError) modalBody.querySelector('input:not([disabled]),select,textarea')?.focus();
  }finally{
    savingModal=false;
    setBusy(saveButton,false);
  }
}

function applySearch(value){ const query=value.trim().toLowerCase(); document.querySelectorAll('[data-search]').forEach(item=>item.classList.toggle('hidden-by-search',query&&!item.dataset.search.toLowerCase().includes(query))); }

document.getElementById('menuBtn').addEventListener('click',()=>sidebar.classList.toggle('open'));
document.querySelectorAll('.nav-item[data-section]').forEach(item=>item.addEventListener('click',event=>{
  if(item.dataset.section!==activeSection && (savingClearance||savingSettings)){ event.preventDefault(); return; }
  if(item.dataset.section!==activeSection && sectionDraftIsDirty() && !window.confirm('Discard unsaved changes before leaving this section?')){ event.preventDefault(); return; }
  sidebar.classList.remove('open'); renderSection(item.dataset.section);
}));
document.addEventListener('click',event=>{
  const opener=event.target.closest('[data-open-section]'); if(opener){document.querySelector(`.nav-item[data-section="${opener.dataset.openSection}"]`)?.click();return;}
  const editReadiness=event.target.closest('[data-edit-readiness]'); if(editReadiness){openModal('readiness',editReadiness.dataset.editReadiness,'Update Readiness Requirement');return;}
  const editTask=event.target.closest('[data-edit-task]'); if(editTask){openModal('task',editTask.dataset.editTask,'Update Readiness Task');return;}
  const editIssue=event.target.closest('[data-edit-issue]'); if(editIssue){openModal('issue',editIssue.dataset.editIssue,'Update Launch Issue');return;}
  const editCorrective=event.target.closest('[data-edit-corrective]'); if(editCorrective){openModal('corrective-action',editCorrective.dataset.editCorrective,'Review Corrective Action');return;}
  if(event.target.closest('[data-add-readiness]')){openModal('readiness',null,'Add Readiness Requirement');return;}
  if(event.target.closest('[data-add-task]')){openModal('task',null,'Add Readiness Task');return;}
  if(event.target.closest('[data-add-issue]')){openModal('issue',null,'Report Launch Issue');return;}
  const attentionReview=event.target.closest('[data-attention-review]');
  if(attentionReview){
    const [reviewType,refId]=attentionReview.dataset.attentionReview.split('::');
    if(reviewType==='issue') openModal('issue',refId,'Update Launch Issue');
    else if(reviewType==='incident') openModal('incident',refId,'Update Incident Report');
    else if(reviewType==='readiness') openModal('readiness',refId,'Update Readiness Requirement');
    else if(reviewType==='task') openModal('task',refId,'Update Readiness Task');
    else if(reviewType==='corrective-action') openModal('corrective-action',null,'Edit Corrective Action');
    else if(reviewType==='daily-report') openModal('daily-report',null,'Daily Operations Report');
    return;
  }
  if(event.target.closest('[data-add-log-row]')){
    const editor=modalBody.querySelector('.operational-log-editor');
    const index=editor.children.length;
    const row=document.createElement('article');
    row.className='operational-log-entry'; row.dataset.logIndex=String(index);
    row.innerHTML=`<div class="log-entry-number">${String(index+1).padStart(2,'0')}</div><div class="log-entry-fields"><label>Time<input data-log-field="time" type="time" required></label><label>Operational Activity<textarea data-log-field="activity" rows="2" required></textarea></label><label>Status<select data-log-field="status">${['Complete','Normal','Resolved','Compliant','Action Required'].map(status=>`<option>${status}</option>`).join('')}</select></label><label>Evidence Reference<input data-log-field="evidence" required></label></div><button type="button" class="icon-btn" data-remove-log-row aria-label="Remove entry">${icon('x')}</button>`;
    editor.appendChild(row); initIcons();
    return;
  }
  const removeLogRow=event.target.closest('[data-remove-log-row]'); if(removeLogRow){ removeLogRow.closest('.operational-log-entry')?.remove(); return; }
  if(event.target.closest('#useClearanceSummary')){
    const remarksField=document.getElementById('clearanceRemarks');
    if(remarksField){remarksField.value=buildClearanceSummary();remarksField.dispatchEvent(new Event('input',{bubbles:true}));remarksField.focus();}
    return;
  }
  const postAction=event.target.closest('[data-post-action]');
  if(postAction){
    const action=Number(postAction.dataset.postAction);
    if(action===0)openModal('daily-report',null,'Daily Operations Report');
    if(action===1)openModal('operational-log',null,'Operational Log');
    if(action===2)openModal('incident',null,'Report Incident');
    if(action===3)openModal('corrective-action',null,correctiveAction().issue?'Edit Corrective Action':'Corrective Action');
    return;
  }
  if(event.target.closest('#requestClearance')){
    if(!ensureConnected()) return;
    const remarksField=document.getElementById('clearanceRemarks');
    const dateField=document.getElementById('proposedOpeningDate');
    const button=event.target.closest('#requestClearance');
    if(button.disabled || savingClearance) return;
    const inlineError=document.getElementById('clearanceError');
    if(inlineError) inlineError.textContent='';
    (async()=>{
      try{
        const remarks=requiredText(remarksField?.value,'Store Manager rationale',500);
        if(remarks.length<20) throw new ValidationError('Add a clear Store Manager rationale (at least 20 characters) before saving.');
        const proposedOpeningDate=isoDate(dateField?.value,'Proposed opening date');
        savingClearance=true;
        setBusy(button,true);
        const status=canRequestClearance()?'Full Clearance Requested':'Conditional Clearance';
        await saveRecord('storeClearance',myBranch.branchId,{branchId:myBranch.branchId,status,remarks,proposedOpeningDate,reviewUpdatedAt:status==='Full Clearance Requested'?'':formatWhen({toDate:()=>new Date()})},session);
        renderSection('clearance');
        sectionDraftBaseline=sectionDraftSnapshot();
        const clearanceMessage=status==='Full Clearance Requested'?`Full opening clearance request submitted for ${myBranch.branchName}.`:'Conditional Clearance review saved with Store Manager remarks.';
        showToast(clearanceMessage);
        if(typeof window!=='undefined'&&window.B2BNotify)window.B2BNotify({title:clearanceMessage,icon:'badge-check',section:'clearance'});
      }catch(error){
        if(!(error instanceof ValidationError)) console.error('Could not save clearance review:',error);
        const message=describeError(error,'save this clearance review');
        if(inlineError) inlineError.textContent=message;
        showToast(message,'error');
        (error.message?.includes('rationale')?remarksField:dateField)?.focus();
      }finally{
        savingClearance=false;
        setBusy(button,false);
        const currentButton=document.getElementById('requestClearance');
        if(currentButton){ currentButton.disabled=false; currentButton.textContent=actionLabel; }
      }
    })();
    return;
  }
  if(event.target.closest('.save-settings')) saveSettingsSection();
});
document.getElementById('closeModal').addEventListener('click',closeModal);
document.getElementById('cancelModal').addEventListener('click',closeModal);
saveButton.addEventListener('click',saveModal);
modal.addEventListener('click',event=>{if(event.target===modal)closeModal();});
// Escape closes the dialog; Tab/Shift+Tab stay trapped inside it while open,
// and focus returns to whatever opened it (see openModal/closeModal above).
document.addEventListener('keydown',event=>{
  if(!modal.classList.contains('open')) return;
  if(event.key==='Escape'){ event.preventDefault(); closeModal(); return; }
  if(event.key!=='Tab') return;
  const controls=[...modal.querySelectorAll('button,input,select,textarea,a[href],[tabindex="0"]')].filter(node=>!node.disabled && node.offsetParent!==null);
  if(!controls.length) return;
  const first=controls[0], last=controls[controls.length-1];
  if(event.shiftKey && (document.activeElement===first || !modal.contains(document.activeElement))){ event.preventDefault(); last.focus(); }
  else if(!event.shiftKey && (document.activeElement===last || !modal.contains(document.activeElement))){ event.preventDefault(); first.focus(); }
});
document.getElementById('globalSearch').addEventListener('input',event=>applySearch(event.target.value));
// Fallback only: once requireRole() resolves, role-backend.js handles logout and also ends the Firebase session.
document.getElementById('logoutBtn').addEventListener('click',()=>{ localStorage.removeItem('loggedInUser'); localStorage.removeItem('b2bUserRole'); localStorage.removeItem('b2bUserName'); window.location.href='index.html'; });
document.addEventListener('input',event=>{
  if(event.target.id==='clearanceRemarks'){
    const counter=document.getElementById('clearanceRemarksCount');
    if(counter)counter.textContent=`${event.target.value.length}/500`;
  }
});

async function saveSettingsSection(){
  if(!ensureConnected()) return;
  if(savingSettings) return;
  const buttons=[...pageContent.querySelectorAll('.save-settings')];
  if(buttons.some(button=>button.disabled)) return;
  const activeButton=document.activeElement?.closest('.save-settings');
  const errorNode=activeButton?.closest('.settings-form')?.querySelector('.settings-error') || pageContent.querySelector('.settings-error');
  if(errorNode) errorNode.textContent='';
  buttons.forEach(button=>setBusy(button,true));
  savingSettings=true;
  try{
    const settings=readSettingsForm(pageContent);
    await saveSettings(session,settings);
    savedSettings=settings;
    sectionDraftBaseline=sectionDraftSnapshot();
    showToast('Settings updated successfully.');
  }catch(error){
    if(!(error instanceof ValidationError)) console.error('Could not save settings:',error);
    const message=describeError(error,'save your settings');
    if(errorNode) errorNode.textContent=message;
    showToast(message,'error');
  }finally{
    savingSettings=false;
    buttons.forEach(button=>setBusy(button,false));
  }
}

// Exposes just enough live, already-authorized state for store-manager-report.js
// (a classic script with no access to this module's closures) to build CSV and
// printable exports. It never reaches past this manager's own branch.
window.storeManagerData = {
  get loaded(){ return loaded(); },
  get loadMessage(){ return loadMessage(); },
  get branch(){ return myBranch; },
  get session(){ return session; },
  buildReport: buildStoreReport,
  escape: escapeStoreHtml
};

renderSection('overview');

async function connectBackend(){
  session=await requireRole('Store Manager');
  // Firebase Auth is authoritative; browser storage may belong to a previous
  // manager on a shared device. Resolve branch before subscribing or saving.
  myBranch = {...(BRANCH_BY_EMAIL[session.email] || DEFAULT_BRANCH)};
  accountDisplayName = myBranch.name || session.name;
  accountFirstName = accountDisplayName.split(' ')[0];
  const profile = document.querySelector('.user-profile');
  if(profile?.querySelector('strong')) profile.querySelector('strong').textContent = accountDisplayName;
  if(profile?.querySelector('.avatar')) profile.querySelector('.avatar').textContent = accountDisplayName.split(/\s+/).filter(Boolean).map(part=>part[0]).slice(0,2).join('').toUpperCase() || 'SM';
  rerender();
  loadSettings(session).then(settings=>{ savedSettings=settings; if(activeSection==='settings') rerender(); }).catch(error=>console.error('Could not load settings:',error));

  Object.entries(STORES).forEach(([name,store])=>{
    watchCollection(name,[],records=>{
      rawStoreRecords[name]=records;
      applyBranchFilter(name);
      loadState[name]=true;
      delete loadState.errors[name];
      updateBadges();
      if(activeSection!=='settings' && !(activeSection==='clearance' && savingClearance)) rerender();
    },error=>{
      console.error(`Firestore ${name} listener failed:`,error);
      loadState.errors[name]=describeError(error,'load Store Manager records');
      updateBadges();
      if(activeSection!=='settings' && !(activeSection==='clearance' && savingClearance)) rerender();
    });
  });

  // Pre-launch accounts don't run a fixed branch -- the branch being opened
  // is whichever site application Business Development most recently
  // created. Re-point myBranch there and re-filter every store above by the
  // new branchId (post-launch accounts keep their fixed, established branch).
  if(myBranch.stage==='pre-launch'){
    watchCollection('siteApplications',[],records=>{
      const sortKey=record=>record.createdAt||record.submittedAt||record.submittedDate||'';
      const latest=[...records].sort((a,b)=>sortKey(b).localeCompare(sortKey(a)))[0];
      if(latest){
        const branchName=[latest.municipality,latest.province].filter(Boolean).join(', ') || latest.formattedAddress || latest.siteName || latest.location || latest.id;
        myBranch={...myBranch,branchId:latest.id,branchName,siteName:latest.siteName||latest.location||''};
      }
      Object.keys(STORES).forEach(applyBranchFilter);
      updateBadges();
      if(activeSection!=='settings' && !(activeSection==='clearance' && savingClearance)) rerender();
    },error=>console.error('Firestore siteApplications listener failed:',error));
  }

  // Supply Chain owns supplyDeliveries/supplyLaunchConfirmations; Store
  // Manager only reads them (no write access, see firestore.rules). This is
  // best-effort: it never joins loadState, so a Supply Chain load failure
  // cannot block this branch's own readiness data.
  watchCollection('supplyDeliveries',[],records=>{
    rawSupplyDeliveries=records;
    supplyLoadState.deliveries=true;
    delete supplyLoadState.errors.deliveries;
    if(activeSection==='readiness') rerender();
  },error=>{
    console.error('Firestore supplyDeliveries listener failed:',error);
    supplyLoadState.deliveries=true;
    supplyLoadState.errors.deliveries=describeError(error,'load Supply Chain delivery records');
    if(activeSection==='readiness') rerender();
  });
  watchCollection('supplyLaunchConfirmations',[],records=>{
    rawSupplyLaunchConfirmations=records;
    supplyLoadState.launch=true;
    delete supplyLoadState.errors.launch;
    if(activeSection==='readiness') rerender();
  },error=>{
    console.error('Firestore supplyLaunchConfirmations listener failed:',error);
    supplyLoadState.launch=true;
    supplyLoadState.errors.launch=describeError(error,'load Supply Chain confirmation records');
    if(activeSection==='readiness') rerender();
  });
}

connectBackend().catch(error=>{
  console.error('Could not connect the Store Manager dashboard to Firebase:',error);
  loadState.errors.connection=describeError(error,'connect to Firebase');
  rerender();
});
