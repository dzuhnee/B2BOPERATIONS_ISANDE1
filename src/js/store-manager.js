/* Store Manager dashboard. Records persist in Firestore (see role-backend.js):
   storeReadiness, storeTasks, storeIssues, storeIncidents, plus the
   per-branch singleton collections storeClearance, storeCorrectiveActions,
   storeDailyReports, storeOperationalLogs, and userSettings/{uid}.

   Two real accounts share this page because they run two different real
   branches at two different lifecycle stages, not because one is a demo of
   the other -- BRANCH_BY_EMAIL is the single place that distinguishes them. */
import {
  ValidationError, applySettingsForm, createWithSequence, describeError, formatWhen,
  highestNumber, isoDate, loadSettings, oneOf, optionalText, readSettingsForm,
  requireRole, requiredText, saveRecord, saveSettings, watchCollection, wholeNumber
} from './role-backend.js';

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
const BRANCH_BY_EMAIL = {
  'ruth.reyes@5joys.com': { branchId:'BR-001', branchName:'Pulilan, Bulacan', stage:'pre-launch', name:'Ruth Reyes' },
  'ruth.torres@5joys.com': { branchId:'BR-006', branchName:'Mexico, Pampanga', stage:'post-launch', name:'Ruth Torres' }
};
const DEFAULT_BRANCH = { branchId:'BR-001', branchName:'Pulilan, Bulacan', stage:'pre-launch', name:'Store Manager' };

let signedInAccount = {};
try{ signedInAccount = JSON.parse(localStorage.getItem('loggedInUser') || '{}'); }catch{ /* ignore */ }
const myBranch = BRANCH_BY_EMAIL[(signedInAccount.email || '').toLowerCase()] || DEFAULT_BRANCH;
const accountDisplayName = signedInAccount.name || myBranch.name;
const accountFirstName = accountDisplayName.split(' ')[0];
const todayIso = () => new Date().toISOString().slice(0,10);
const todayLabel = () => new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric'}).format(new Date());

/* ---------- Seed data (used once to populate an empty Firestore) ---------- */

const readinessSeed = myBranch.branchId === 'BR-001' ? [
  {id:'RDY-001', branchId:'BR-001', requirement:'Equipment installation', category:'Equipment', owner:'Technical Team', mandatory:true, evidence:'Installation report', status:'Complete', remarks:'All major equipment installed and tested.'},
  {id:'RDY-002', branchId:'BR-001', requirement:'POS installation and testing', category:'Systems', owner:'IT Team', mandatory:true, evidence:'Test confirmation', status:'In Progress', remarks:'Terminal installed; final transaction test pending.'},
  {id:'RDY-003', branchId:'BR-001', requirement:'Facility preparation', category:'Facility', owner:'Contractor', mandatory:true, evidence:'Inspection photos', status:'Complete', remarks:'Dining, counter, utilities, and sanitation areas cleared.'},
  {id:'RDY-004', branchId:'BR-001', requirement:'Certified crew assignment', category:'Staffing', owner:'Store Trainer', mandatory:true, evidence:'Certification roster', status:'Complete', remarks:'Required deployment-ready crew have been certified and assigned.'},
  {id:'RDY-005', branchId:'BR-001', requirement:'Initial supply delivery confirmation', category:'Logistics', owner:'Logistics Team', mandatory:false, evidence:'Delivery receipt', status:'Complete', remarks:'Initial supplies delivered and acknowledged.'},
  {id:'RDY-006', branchId:'BR-001', requirement:'Exterior signage installation', category:'Facility', owner:'Contractor', mandatory:false, evidence:'Completion photo', status:'Pending', remarks:'Non-mandatory installation delayed; opening clearance is not blocked.'}
] : [
  {id:'RDY-101', branchId:'BR-006', requirement:'Equipment installation', category:'Equipment', owner:'Technical Team', mandatory:true, evidence:'Installation report', status:'Complete', remarks:'Branch has been operating since launch; equipment verified.'},
  {id:'RDY-102', branchId:'BR-006', requirement:'POS installation and testing', category:'Systems', owner:'IT Team', mandatory:true, evidence:'Test confirmation', status:'Complete', remarks:'POS stable; monitored per Area Manager note on intermittent reboots.'},
  {id:'RDY-103', branchId:'BR-006', requirement:'Facility preparation', category:'Facility', owner:'Contractor', mandatory:true, evidence:'Inspection photos', status:'Complete', remarks:'Facility passed inspection prior to opening.'},
  {id:'RDY-104', branchId:'BR-006', requirement:'Certified crew assignment', category:'Staffing', owner:'Store Trainer', mandatory:true, evidence:'Certification roster', status:'Complete', remarks:'Crew certified and deployed.'},
  {id:'RDY-105', branchId:'BR-006', requirement:'Initial supply delivery confirmation', category:'Logistics', owner:'Logistics Team', mandatory:false, evidence:'Delivery receipt', status:'Complete', remarks:'Initial supplies delivered and acknowledged.'},
  {id:'RDY-106', branchId:'BR-006', requirement:'Exterior signage installation', category:'Facility', owner:'Contractor', mandatory:false, evidence:'Completion photo', status:'Complete', remarks:'Signage installed at opening.'}
];

const tasksSeed = myBranch.branchId === 'BR-001' ? [
  {id:'TSK-001', branchId:'BR-001', task:'Complete final POS transaction test', category:'Systems', owner:'IT Team', due:'2026-07-22', priority:'High', status:'In Progress'},
  {id:'TSK-002', branchId:'BR-001', task:'Upload certified crew roster', category:'Staffing', owner:'Store Trainer', due:'2026-07-22', priority:'High', status:'Complete'},
  {id:'TSK-003', branchId:'BR-001', task:'Install exterior branch signage', category:'Facility', owner:'Contractor', due:'2026-07-22', priority:'Medium', status:'Pending'},
  {id:'TSK-004', branchId:'BR-001', task:'Confirm utilities and internet stability', category:'Facility', owner:'Store Manager', due:'2026-07-22', priority:'Medium', status:'Complete'},
  {id:'TSK-005', branchId:'BR-001', task:'Prepare opening-day coordination brief', category:'Operations', owner:'Store Manager', due:'2026-07-23', priority:'Low', status:'In Progress'}
] : [];

const issuesSeed = myBranch.branchId === 'BR-001' ? [
  {id:'ISS-001', branchId:'BR-001', title:'POS activation delayed', category:'Systems', owner:'IT Team', priority:'Critical', reported:'2026-07-21 09:10', status:'In Progress', details:'Activation credentials have not yet been released.'},
  {id:'ISS-002', branchId:'BR-001', title:'Exterior signage installation delayed', category:'Facility', owner:'Contractor', priority:'High', reported:'2026-07-20 15:30', status:'Open', details:'Installer rescheduled due to material delivery delay.'},
  {id:'ISS-003', branchId:'BR-001', title:'Air-conditioning test produced abnormal noise', category:'Equipment', owner:'Technical Team', priority:'Medium', reported:'2026-07-19 11:40', status:'Resolved', details:'Loose panel was secured and the unit was retested.'}
] : [];

const incidentsSeed = myBranch.branchId === 'BR-006' ? [
  {id:'INC-2026-0001', branchId:'BR-006', title:'POS terminal intermittent reboot during peak hours', category:'Systems', owner:'IT Team', priority:'Medium', reported:'2026-07-18 13:20', status:'Resolved', details:'Terminal firmware updated; monitored for recurrence per Area Manager note.'}
] : [];

const clearanceSeed = myBranch.branchId === 'BR-001'
  ? [{id:'BR-001', branchId:'BR-001', status:'Conditional Clearance', remarks:'Pulilan is not yet fully complete. Full opening clearance remains conditional until the remaining POS terminal is received and activation is verified. Exterior signage is non-mandatory and continues to be monitored.', proposedOpeningDate:'2026-08-01', reviewUpdatedAt:''}]
  : [{id:'BR-006', branchId:'BR-006', status:'Full Clearance Requested', remarks:'Mexico, Pampanga completed all mandatory readiness requirements and opened on schedule.', proposedOpeningDate:'2026-05-02', reviewUpdatedAt:'on record'}];

const correctiveActionSeed = myBranch.branchId === 'BR-006'
  ? [{id:'BR-006', branchId:'BR-006', issue:'POS terminal intermittent reboot under peak load', action:'Monitor POS stability and escalate to IT if reboots recur.', responsible:'IT Team', targetDate:'2026-08-15', priority:'Medium', status:'Monitoring', remarks:'Raised by Area Manager; tracked here for visibility.'}]
  : [];

const dailyReportSeed = myBranch.branchId === 'BR-006'
  ? [{id:`DOR-BR-006-${todayIso().replace(/-/g,'')}`, branchId:'BR-006', branch:'BR-006 — Mexico, Pampanga', reportingDate:todayIso(), submissionTime:'08:40', salesStatus:'On Target', salesSummary:'₱96,200.00', attendancePresent:14, attendanceScheduled:14, checklistComplete:'Yes', managerNote:'Normal operating day. No open exceptions.'}]
  : [];

const operationalLogSeed = myBranch.branchId === 'BR-006' ? [
  {id:'LOG-00001', branchId:'BR-006', date:todayIso(), time:'07:00', activity:'Opening checklist and food-safety controls completed.', status:'Complete', evidence:'EV-OPEN-001'},
  {id:'LOG-00002', branchId:'BR-006', date:todayIso(), time:'12:30', activity:'Peak service period completed within target ticket time.', status:'Normal', evidence:'LOG-PEAK-001'}
] : [];

/* ---------- Live Firestore-backed stores ---------- */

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
const SEEDS = {
  storeReadiness:readinessSeed, storeTasks:tasksSeed, storeIssues:issuesSeed, storeIncidents:incidentsSeed,
  storeClearance:clearanceSeed, storeCorrectiveActions:correctiveActionSeed,
  storeDailyReports:dailyReportSeed, storeOperationalLogs:operationalLogSeed
};

const readinessItems = STORES.storeReadiness.records;
const tasks = STORES.storeTasks.records;
const issues = STORES.storeIssues.records;
const incidents = STORES.storeIncidents.records;
const operationalLog = STORES.storeOperationalLogs.records;
const clearance = () => STORES.storeClearance.records.find(item=>item.branchId===myBranch.branchId) || {id:myBranch.branchId, branchId:myBranch.branchId, status:'Conditional Clearance', remarks:'', proposedOpeningDate:'', reviewUpdatedAt:''};
const correctiveAction = () => STORES.storeCorrectiveActions.records.find(item=>item.branchId===myBranch.branchId) || {id:myBranch.branchId, branchId:myBranch.branchId, issue:'', action:'', responsible:'', targetDate:'', priority:'High', status:'Open', remarks:''};
const dailyReport = () => {
  const reports = STORES.storeDailyReports.records.filter(item=>item.branchId===myBranch.branchId).sort((a,b)=>(a.reportingDate<b.reportingDate?1:-1));
  return reports[0] || {id:'', branchId:myBranch.branchId, branch:`${myBranch.branchId} — ${myBranch.branchName}`, reportingDate:todayIso(), submissionTime:'', salesStatus:'On Target', salesSummary:'', attendancePresent:0, attendanceScheduled:0, checklistComplete:'Yes', managerNote:''};
};

let session = null;
let activeSection = 'overview';
let activeModal = null;

const icon = name => `<i data-lucide="${name}"></i>`;
const escapeStoreHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[character]));
const statusClass = status => ({Complete:'strong', Resolved:'strong', 'Full Clearance Requested':'strong', 'In Progress':'good', Pending:'attention', Open:'attention', 'Conditional Clearance':'attention'}[status] || 'attention');
const priorityClass = priority => ({Critical:'high', High:'high', Medium:'medium', Low:'low'}[priority] || 'medium');
const readinessPercent = () => { const total = readinessItems.length; return total ? Math.round(readinessItems.filter(i=>i.status==='Complete').length / total * 100) : 0; };
const mandatoryComplete = () => readinessItems.filter(item => item.mandatory && item.status === 'Complete').length;
const mandatoryTotal = () => readinessItems.filter(item => item.mandatory).length;
const openIssues = () => issues.filter(issue => issue.status !== 'Resolved');
const canRequestClearance = () => mandatoryTotal() > 0 && mandatoryComplete() === mandatoryTotal() && !issues.some(issue => issue.priority === 'Critical' && issue.status !== 'Resolved');
const buildClearanceSummary = () => canRequestClearance()
  ? `${myBranch.branchName} has completed all mandatory readiness requirements and has no unresolved critical launch issues. I recommend submitting the branch for full opening clearance while any non-mandatory items continue to be monitored.`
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
function updateBadges(){ document.getElementById('readinessBadge').textContent = readinessItems.filter(item => item.status !== 'Complete').length; document.getElementById('issueBadge').textContent = openIssues().length; }
function header(eyebrow, title, description, action=''){ return `<div class="welcome-row"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p>${description}</p></div>${action}</div>`; }
function rerender(){ renderSection(activeSection); }

function overviewTemplate(){
  const percent = readinessPercent();
  return `${header(`${myBranch.branchName.toUpperCase()} • ${myBranch.stage === 'post-launch' ? 'OPERATING BRANCH' : 'LAUNCH PREPARATION'}`,`Good day, ${escapeStoreHtml(accountFirstName)}!`,'Monitor branch readiness, resolve launch issues, and prepare the store for opening.','<div class="date-control">'+icon('calendar-days')+`<span>${todayLabel()}</span></div>`)}
  <div class="alert-banner"><div class="alert-icon">${icon('triangle-alert')}</div><div><strong>${readinessItems.filter(i=>i.status!=='Complete').length} launch requirements still need attention</strong><span>Complete all mandatory requirements and resolve critical issues before requesting opening clearance.</span></div><button data-open-section="readiness">Review readiness ${icon('arrow-right')}</button></div>
  <div class="stats-grid">
    <article class="stat-card"><div class="stat-icon green">${icon('clipboard-check')}</div><div><span>Launch Readiness</span><strong>${percent}%</strong><small><b>${readinessItems.filter(i=>i.status==='Complete').length} of ${readinessItems.length}</b> requirements complete</small></div></article>
    <article class="stat-card"><div class="stat-icon yellow">${icon('list-checks')}</div><div><span>Remaining Tasks</span><strong>${tasks.filter(t=>t.status!=='Complete').length}</strong><small>${tasks.filter(t=>t.priority==='High'&&t.status!=='Complete').length} high-priority task${tasks.filter(t=>t.priority==='High'&&t.status!=='Complete').length===1?'':'s'}</small></div></article>
    <article class="stat-card"><div class="stat-icon orange">${icon('triangle-alert')}</div><div><span>Open Issues</span><strong>${openIssues().length}</strong><small>${issues.filter(i=>i.priority==='Critical'&&i.status!=='Resolved').length} critical issue${issues.filter(i=>i.priority==='Critical'&&i.status!=='Resolved').length===1?'':'s'}</small></div></article>
    <article class="stat-card"><div class="stat-icon red">${icon('badge-check')}</div><div><span>Clearance Status</span><strong style="font-size:1.35rem">${clearance().status}</strong><small>${canRequestClearance()?'Ready for submission':'Requirements incomplete'}</small></div></article>
  </div>
  <div class="dashboard-grid">
    <section class="panel branch-panel"><div class="panel-heading"><div><h2>Launch Timeline</h2><p>Current progress toward opening approval</p></div><button class="text-btn" data-open-section="clearance">View clearance ${icon('arrow-up-right')}</button></div><div class="branch-list">
      ${['Site turnover|Complete','Equipment installation|Complete','Certified staff assignment|Complete','Final facility verification|Complete','Opening clearance|'+clearance().status].map((entry,index)=>{const [name,status]=entry.split('|');return `<article class="branch-row" data-search="${name} ${status}"><div class="branch-rank">${status==='Complete'?icon('check'):index+1}</div><div class="branch-name"><strong>${name}</strong><span>${status==='Complete'?'Verified and recorded':'Requires follow-up before opening'}</span></div><span class="status ${statusClass(status)}">${status}</span></article>`}).join('')}
    </div></section>
    <section class="panel activity-panel"><div class="panel-heading"><div><h2>Today's Priorities</h2><p>Tasks that may affect the opening schedule</p></div><button class="text-btn" data-open-section="tasks">View all ${icon('arrow-right')}</button></div><div class="timeline">
      ${tasks.filter(t=>t.status!=='Complete').slice(0,4).map(t=>`<div class="timeline-item" data-search="${escapeStoreHtml(t.task)} ${escapeStoreHtml(t.owner)}"><span class="dot ${t.priority==='High'?'red':'yellow'}">${icon(t.priority==='High'?'alert-circle':'clock-3')}</span><div><strong>${escapeStoreHtml(t.task)}</strong><p>${escapeStoreHtml(t.owner)} • ${t.status}</p><small>Due ${t.due}</small></div></div>`).join('') || '<p class="list-empty">No open tasks for this branch.</p>'}
    </div></section>
  </div>
  <section class="panel incident-panel"><div class="panel-heading"><div><h2>Launch Issues Requiring Attention</h2><p>Coordinate with responsible teams and track each issue until resolved</p></div><button class="text-btn" data-open-section="issues">View issue register ${icon('arrow-right')}</button></div>${issueTable(openIssues().slice(0,3))}</section>`;
}

function readinessTemplate(){ return `${header('PRE-OPENING CHECKLIST','Launch Readiness','Verify equipment, systems, facilities, staffing, and other branch requirements.','<button class="primary-btn" data-add-readiness>'+icon('plus')+' Add Requirement</button>')}
<div class="stats-grid"><article class="stat-card"><div class="stat-icon green">${icon('circle-check-big')}</div><div><span>Overall Completion</span><strong>${readinessPercent()}%</strong><small>${readinessItems.filter(i=>i.status==='Complete').length} of ${readinessItems.length} verified</small></div></article><article class="stat-card"><div class="stat-icon yellow">${icon('asterisk')}</div><div><span>Mandatory Complete</span><strong>${mandatoryComplete()}<span>/${mandatoryTotal()}</span></strong><small>Required before clearance</small></div></article><article class="stat-card"><div class="stat-icon orange">${icon('clock-3')}</div><div><span>Pending Verification</span><strong>${readinessItems.filter(i=>i.status!=='Complete').length}</strong><small>Needs status or evidence</small></div></article><article class="stat-card"><div class="stat-icon red">${icon('shield-alert')}</div><div><span>Critical Blockers</span><strong>${issues.filter(i=>i.priority==='Critical'&&i.status!=='Resolved').length}</strong><small>Must be resolved first</small></div></article></div>
<section class="panel"><div class="panel-heading"><div><h2>Digital Pre-Opening Checklist</h2><p>Update requirement status, evidence, and remarks</p></div></div><div class="table-wrap"><table><thead><tr><th>Requirement</th><th>Category</th><th>Responsible Team</th><th>Evidence</th><th>Status</th><th></th></tr></thead><tbody>${readinessItems.map(item=>`<tr data-search="${escapeStoreHtml(item.requirement)} ${escapeStoreHtml(item.category)} ${escapeStoreHtml(item.owner)} ${item.status}"><td><strong>${escapeStoreHtml(item.requirement)}</strong><span>${item.mandatory?'Mandatory requirement':'Supporting requirement'}</span></td><td>${escapeStoreHtml(item.category)}</td><td>${escapeStoreHtml(item.owner)}</td><td>${escapeStoreHtml(item.evidence)}</td><td><span class="table-status ${statusClass(item.status)}">${item.status}</span></td><td><button class="review-btn" data-edit-readiness="${item.id}">Update</button></td></tr>`).join('') || '<tr><td colspan="6" class="list-empty">No readiness requirements recorded.</td></tr>'}</tbody></table></div></section>`; }

function tasksTemplate(){ return `${header('LAUNCH COORDINATION','Readiness Tasks','Track preparation activities, assigned teams, due dates, and completion progress.','<button class="primary-btn" data-add-task>'+icon('plus')+' Add Task</button>')}<section class="panel"><div class="panel-heading"><div><h2>Assigned Launch Tasks</h2><p>Coordinate work without replacing specialist team systems</p></div></div><div class="table-wrap"><table><thead><tr><th>Task</th><th>Category</th><th>Owner</th><th>Due</th><th>Priority</th><th>Status</th><th></th></tr></thead><tbody>${tasks.map(task=>`<tr data-search="${escapeStoreHtml(task.task)} ${escapeStoreHtml(task.category)} ${escapeStoreHtml(task.owner)} ${task.status}"><td><strong>${escapeStoreHtml(task.task)}</strong><span>${task.id}</span></td><td>${escapeStoreHtml(task.category)}</td><td>${escapeStoreHtml(task.owner)}</td><td>${task.due}</td><td><span class="priority ${priorityClass(task.priority)}">${task.priority}</span></td><td><span class="table-status ${statusClass(task.status)}">${task.status}</span></td><td><button class="review-btn" data-edit-task="${task.id}">Update</button></td></tr>`).join('') || '<tr><td colspan="7" class="list-empty">No launch tasks recorded for this branch.</td></tr>'}</tbody></table></div></section>`; }

function issueTable(list){ return `<div class="table-wrap"><table><thead><tr><th>Issue</th><th>Category</th><th>Responsible Team</th><th>Priority</th><th>Status</th><th></th></tr></thead><tbody>${list.map(issue=>`<tr data-search="${escapeStoreHtml(issue.title)} ${escapeStoreHtml(issue.category)} ${escapeStoreHtml(issue.owner)} ${issue.status}"><td><strong>${escapeStoreHtml(issue.title)}</strong><span>${issue.reported}</span></td><td>${escapeStoreHtml(issue.category)}</td><td>${escapeStoreHtml(issue.owner)}</td><td><span class="priority ${priorityClass(issue.priority)}">${issue.priority}</span></td><td><span class="table-status ${statusClass(issue.status)}">${issue.status}</span></td><td><button class="review-btn" data-edit-issue="${issue.id}">Update</button></td></tr>`).join('') || '<tr><td colspan="6" class="list-empty">No issues to show.</td></tr>'}</tbody></table></div>`; }
function issuesTemplate(){ return `${header('ISSUE RESOLUTION','Launch Issues','Report launch blockers, assign follow-ups, and monitor resolution before opening.','<button class="primary-btn" data-add-issue>'+icon('plus')+' Report Issue</button>')}<div class="alert-banner"><div class="alert-icon">${icon('shield-alert')}</div><div><strong>${openIssues().length} unresolved launch issues</strong><span>Critical issues prevent the opening clearance request from being submitted.</span></div></div><section class="panel"><div class="panel-heading"><div><h2>Launch Issue Register</h2><p>Open, monitored, and resolved pre-opening concerns</p></div></div>${issueTable(issues)}</section>`; }

function clearanceTemplate(){
  const current=clearance();
  const allowed=canRequestClearance();
  const mandatoryPassed=mandatoryTotal()>0 && mandatoryComplete()===mandatoryTotal();
  const criticalPassed=!issues.some(issue=>issue.priority==='Critical'&&issue.status!=='Resolved');
  const actionLabel=allowed
    ? (current.status==='Full Clearance Requested'?'Update Clearance Request':'Request Full Opening Clearance')
    : (current.reviewUpdatedAt?'Update Conditional Review':'Save Conditional Clearance Review');
  const categoryPercent=(categories)=>{ const inCategory=readinessItems.filter(i=>categories.includes(i.category)); return inCategory.length ? Math.round(inCategory.filter(i=>i.status==='Complete').length/inCategory.length*100) : 0; };
  return `${header('FINAL APPROVAL','Opening Clearance',`Review the ${escapeStoreHtml(myBranch.branchName)} readiness summary, record the Store Manager assessment, and submit the appropriate clearance state.`,'')}
  <div class="stats-grid">
    <article class="stat-card"><div class="stat-icon green">${icon('wrench')}</div><div><span>Equipment & Systems</span><strong>${categoryPercent(['Equipment','Systems'])}%</strong><small>Installation and testing</small></div></article>
    <article class="stat-card"><div class="stat-icon yellow">${icon('building-2')}</div><div><span>Facility</span><strong>${categoryPercent(['Facility'])}%</strong><small>Signage is non-mandatory</small></div></article>
    <article class="stat-card"><div class="stat-icon orange">${icon('users')}</div><div><span>Staffing</span><strong>${categoryPercent(['Staffing'])}%</strong><small>Certified crew assigned</small></div></article>
    <article class="stat-card"><div class="stat-icon red">${icon('triangle-alert')}</div><div><span>Unresolved Issues</span><strong>${openIssues().length}</strong><small>${issues.filter(i=>i.priority==='Critical'&&i.status!=='Resolved').length} critical blocker${issues.filter(i=>i.priority==='Critical'&&i.status!=='Resolved').length===1?'':'s'}</small></div></article>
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
        <button class="primary-btn clearance-submit-btn" id="requestClearance">${icon(allowed?'send':'save')} ${actionLabel}</button>
        <small class="clearance-submit-help">${allowed?'This sends the branch for full opening-clearance approval.':'This records the Store Manager review while retaining Conditional Clearance.'}</small>
      </div>
    </section>
  </div>`;
}

function postLaunchTemplate(){
  const unlocked=postLaunchUnlocked();
  const report=dailyReport();
  const action=correctiveAction();
  const logEntries=operationalLog.filter(entry=>entry.branchId===myBranch.branchId).sort((a,b)=>a.time<b.time?-1:1);
  const actions=[
    {title:'Daily Operations Report',description:`Encode ${myBranch.branchName} sales, attendance, operational controls, and the Store Manager note.`,icon:'file-up',button:report.id?'Edit':'Open'},
    {title:'Operational Log',description:`Maintain today's timestamped ${myBranch.branchName} operating-day entries and evidence references.`,icon:'notebook-pen',button:'Open'},
    {title:'Incident Report',description:incidents.length?`${incidents.length} incident${incidents.length===1?'':'s'} on record for this branch.`:'No incident has been reported for this branch.',icon:'shield-check',button:'Open'},
    {title:'Corrective Actions',description:action.issue?`${escapeStoreHtml(action.issue)} • ${escapeStoreHtml(action.responsible)} • ${action.status}`:'Record the issue, corrective response, owner, target date, priority, and progress evidence.',icon:'clipboard-check',button:action.issue?'Edit':'Open'}
  ];

  return `${header('AFTER OPENING','Post-Launch Reports','Submit operational information required by the Area Manager without duplicating POS or ERP functions.','')}
    ${unlocked?'':`<div class="alert-banner"><div class="alert-icon">${icon('lock-keyhole')}</div><div><strong>Post-launch reporting is currently locked</strong><span>This section becomes available once ${escapeStoreHtml(myBranch.branchName)} receives full opening clearance.</span></div><button data-open-section="clearance">Review clearance ${icon('arrow-right')}</button></div>`}
    <div class="stats-grid">
      <article class="stat-card"><div class="stat-icon green">${icon('file-text')}</div><div><span>Daily Operations Report</span><strong>${unlocked?(report.id?'Updated':'Draft'):'Locked'}</strong><small>${report.id||'Not yet submitted'}</small></div></article>
      <article class="stat-card"><div class="stat-icon yellow">${icon('notebook-tabs')}</div><div><span>Operational Log</span><strong>${unlocked?logEntries.length:'—'}</strong><small>Entries recorded today</small></div></article>
      <article class="stat-card"><div class="stat-icon orange">${icon('shield-check')}</div><div><span>Incident Reports</span><strong>${unlocked?incidents.length:'—'}</strong><small>${incidents.length?'On record':'No incident recorded'}</small></div></article>
      <article class="stat-card"><div class="stat-icon red">${icon('clipboard-list')}</div><div><span>Corrective Actions</span><strong>${unlocked?(action.issue?'1 Saved':'0'):'—'}</strong><small>${action.issue?`${action.priority} priority • ${action.status}`:'No action encoded yet'}</small></div></article>
    </div>
    <section class="panel"><div class="panel-heading"><div><h2>Reporting Actions</h2><p>Lightweight workflows connected to Area Manager review</p></div></div><div class="branch-list">
      ${actions.map((item,index)=>`<article class="branch-row"><div class="branch-rank">${icon(item.icon)}</div><div class="branch-name"><strong>${item.title}</strong><span>${item.description}</span></div><button class="review-btn" data-post-action="${index}" ${unlocked?'':'disabled'}>${item.button}</button></article>`).join('')}
    </div></section>`;
}

function settingsTemplate(){ return `${header('ACCOUNT PREFERENCES','Settings',`Manage ${escapeStoreHtml(accountDisplayName)}’s Store Manager dashboard preferences.`,'')}<div class="settings-grid"><section class="panel settings-card"><div class="panel-heading"><div><h2>Profile Information</h2><p>Displayed in readiness and clearance records</p></div></div><div class="settings-form"><label>Full Name<input value="${escapeStoreHtml(accountDisplayName)}"></label><label>Role<input value="Store Manager" disabled></label><label>Assigned Branch<input value="${escapeStoreHtml(myBranch.branchId)} — ${escapeStoreHtml(myBranch.branchName)}" disabled></label><label>Email Address<input value="${escapeStoreHtml(signedInAccount.email || '')}"></label><button class="primary-btn compact save-settings">Save Changes</button></div></section><section class="panel settings-card"><div class="panel-heading"><div><h2>Notifications</h2><p>Select the launch updates you want to receive</p></div></div><div class="settings-form toggles"><label><input type="checkbox" checked> Pending and overdue readiness tasks</label><label><input type="checkbox" checked> Critical launch issue alerts</label><label><input type="checkbox" checked> Staff certification updates</label><label><input type="checkbox" checked> Opening clearance decisions</label><label><input type="checkbox"> Daily launch summary email</label><button class="primary-btn compact save-settings">Update Preferences</button></div></section></div>`; }

const templates = {overview:overviewTemplate, readiness:readinessTemplate, tasks:tasksTemplate, issues:issuesTemplate, clearance:clearanceTemplate, postlaunch:postLaunchTemplate, settings:settingsTemplate};
function renderSection(section=activeSection){ activeSection=section; pageContent.innerHTML=templates[section](); pageContent.dataset.currentSection=section; updateBadges(); initIcons(); applySearch(document.getElementById('globalSearch').value); if(section==='settings') applySettingsForm(pageContent, savedSettings); window.scrollTo({top:0,behavior:'smooth'}); }

let savedSettings = null;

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
  if(type==='issue'||type==='incident') return `<label>${type==='incident'?'Incident':'Issue'}</label><input id="modalName" value="${escapeStoreHtml(data.title||'')}"><label>Responsible Team</label><input id="modalOwner" value="${escapeStoreHtml(data.owner||'')}"><label>Priority</label><select id="modalPriority"><option ${data.priority==='Medium'?'selected':''}>Medium</option><option ${data.priority==='High'?'selected':''}>High</option><option ${data.priority==='Critical'?'selected':''}>Critical</option></select><label>Status</label><select id="modalStatus"><option ${data.status==='Open'?'selected':''}>Open</option><option ${data.status==='In Progress'?'selected':''}>In Progress</option><option ${data.status==='Resolved'?'selected':''}>Resolved</option></select><label>${type==='incident'?'Incident Details':'Resolution Notes'}</label><textarea id="modalRemarks" rows="4" placeholder="Describe what happened and the response so far...">${escapeStoreHtml(data.details||'')}</textarea>`;
  if(type==='daily-report'){ const report=dailyReport(); return `<div class="post-launch-form daily-report-form">
    <div class="form-grid">
      <label>Branch<input id="dailyBranch" value="${escapeStoreHtml(report.branch)}" disabled></label>
      <label>Reporting Date<input id="dailyReportingDate" type="date" value="${escapeStoreHtml(report.reportingDate||todayIso())}" required></label>
      <label>Submission Time<input id="dailySubmissionTime" type="time" value="${escapeStoreHtml(report.submissionTime)}" required></label>
      <label>Sales Status<select id="dailySalesStatus"><option ${report.salesStatus==='Above Target'?'selected':''}>Above Target</option><option ${report.salesStatus==='On Target'?'selected':''}>On Target</option><option ${report.salesStatus==='Below Target'?'selected':''}>Below Target</option></select></label>
      <label>Sales Summary<input id="dailySalesSummary" value="${escapeStoreHtml(report.salesSummary)}" placeholder="e.g., ₱96,200.00" required></label>
    </div>
    <fieldset class="report-fieldset"><legend>Attendance</legend><div class="attendance-grid">
      <label>Present<input id="dailyAttendancePresent" type="number" min="0" value="${report.attendancePresent||0}" required></label>
      <label>Scheduled<input id="dailyAttendanceScheduled" type="number" min="0" value="${report.attendanceScheduled||0}" required></label>
      <div class="attendance-preview"><span>Recorded Attendance</span><strong>${report.attendancePresent||0} present / ${report.attendanceScheduled||0} scheduled</strong></div>
    </div></fieldset>
    <label>Operations — Checklist Complete<select id="dailyChecklistComplete"><option ${report.checklistComplete==='Yes'?'selected':''}>Yes</option><option ${report.checklistComplete==='No'?'selected':''}>No</option></select></label>
    <label>Manager Note<textarea id="dailyManagerNote" rows="5" required>${escapeStoreHtml(report.managerNote)}</textarea></label>
  </div>`; }
  if(type==='operational-log'){ const entries=operationalLog.filter(entry=>entry.branchId===myBranch.branchId).sort((a,b)=>a.time<b.time?-1:1); return `<div class="post-launch-form operational-log-form">
    <div class="operational-log-heading"><div><strong>${formatWhen({toDate:()=>new Date()})} — ${escapeStoreHtml(myBranch.branchName)}</strong><span>Encode the time, activity, outcome, and evidence reference for each operating-day update.</span></div><button type="button" class="text-btn" data-add-log-row>${icon('plus')} Add Entry</button></div>
    <div class="operational-log-editor">${entries.map((entry,index)=>`<article class="operational-log-entry" data-log-id="${entry.id}" data-log-index="${index}">
      <div class="log-entry-number">${String(index+1).padStart(2,'0')}</div>
      <div class="log-entry-fields">
        <label>Time<input data-log-field="time" type="time" value="${escapeStoreHtml(entry.time)}" required></label>
        <label>Operational Activity<textarea data-log-field="activity" rows="2" required>${escapeStoreHtml(entry.activity)}</textarea></label>
        <label>Status<select data-log-field="status">${['Complete','Normal','Resolved','Compliant','Action Required'].map(status=>`<option ${entry.status===status?'selected':''}>${status}</option>`).join('')}</select></label>
        <label>Evidence Reference<input data-log-field="evidence" value="${escapeStoreHtml(entry.evidence)}" required></label>
      </div>
    </article>`).join('')}</div>
  </div>`; }
  if(type==='corrective-action'){ const action=correctiveAction(); return `<div class="post-launch-form corrective-action-form">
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
  const collection={readiness:readinessItems, task:tasks, issue:issues, incident:incidents}[type];
  const data=collection&&id?collection.find(item=>item.id===id):{};
  const isPostLaunch=['daily-report','operational-log','corrective-action'].includes(type);
  activeModal={type,id};
  modalEyebrow.textContent=MODAL_EYEBROW[type]||'STORE UPDATE';
  modalTitle.textContent=title;
  modalDescription.textContent=MODAL_DESCRIPTION[type]||'Update the selected store record and save your changes.';
  modalBody.innerHTML=modalFields(type,data);
  modal.classList.toggle('post-launch-report-modal',isPostLaunch);
  saveButton.textContent=type==='corrective-action'?'Save Corrective Action':type==='daily-report'?'Save Report':type==='operational-log'?'Save Operational Log':type==='incident'?'Save Incident Report':'Save Update';
  modal.classList.add('open');
  modal.setAttribute('aria-hidden','false');
  setTimeout(()=>modalBody.querySelector('input,select,textarea')?.focus(),0);
  initIcons();
}
function closeModal(){ modal.classList.remove('open','post-launch-report-modal'); modal.setAttribute('aria-hidden','true'); activeModal=null; }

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
    const newId=await createWithSequence('storeIssues',{counter:'storeIssues',start:highestNumber(issues,/^ISS-(\d+)$/)+1,format:n=>`ISS-${String(n).padStart(3,'0')}`},{...fields,category:'Other',reported:formatWhen({toDate:()=>new Date()})},session);
    return `${newId} reported successfully.`;
  }
  if(type==='incident'){
    const fields={title:requiredText(value('modalName'),'Incident',160), owner:requiredText(value('modalOwner'),'Responsible team',80), priority:oneOf(value('modalPriority'),['Medium','High','Critical'],'Priority'), status:oneOf(value('modalStatus'),['Open','In Progress','Resolved'],'Status'), details:requiredText(value('modalRemarks'),'Incident details',1000), branchId:myBranch.branchId};
    if(id){ const existing=findRecord(incidents,id,'Incident'); await saveRecord('storeIncidents',id,{...fields,category:existing.category,reported:existing.reported},session); return 'Incident report updated successfully.'; }
    const newId=await createWithSequence('storeIncidents',{counter:'storeIncidents',start:highestNumber(incidents,/^INC-\d{4}-(\d+)$/)+1,format:n=>`INC-${new Date().getFullYear()}-${String(n).padStart(4,'0')}`},{...fields,category:'Operations',reported:formatWhen({toDate:()=>new Date()})},session);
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
    const writes=rows.map(row=>{
      const fields={branchId:myBranch.branchId, date:todayIso()};
      row.querySelectorAll('[data-log-field]').forEach(field=>{ fields[field.dataset.logField]=field.value.trim(); });
      requiredText(fields.time,'Entry time'); requiredText(fields.activity,'Entry activity',500); requiredText(fields.evidence,'Entry evidence reference',80);
      const existingId=row.dataset.logId;
      return existingId ? saveRecord('storeOperationalLogs',existingId,fields,session)
        : createWithSequence('storeOperationalLogs',{counter:'storeOperationalLogs',start:highestNumber(operationalLog,/^LOG-(\d+)$/)+1,format:n=>`LOG-${String(n).padStart(5,'0')}`},fields,session);
    });
    await Promise.all(writes);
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
    await saveRecord('storeCorrectiveActions',myBranch.branchId,fields,session);
    return 'Corrective Action saved successfully.';
  }
  throw new ValidationError('This action cannot be saved.');
}

function setBusy(button,busy,label='Saving…'){
  if(!button) return;
  if(busy){ button.dataset.label=button.textContent; button.textContent=label; }
  else if(button.dataset.label){ button.textContent=button.dataset.label; }
  button.disabled=busy;
}
function ensureConnected(){ if(session) return true; showToast('Still connecting to Firebase. Try again in a moment.'); return false; }

async function saveModal(){
  if(!activeModal||!ensureConnected()) return;
  setBusy(saveButton,true);
  try{
    const message=await persistModal();
    closeModal();
    showToast(message);
  }catch(error){
    if(!(error instanceof ValidationError)) console.error('Could not save store update:',error);
    showToast(describeError(error,'save this update'),'error');
  }finally{
    setBusy(saveButton,false);
  }
}

function applySearch(value){ const query=value.trim().toLowerCase(); document.querySelectorAll('[data-search]').forEach(item=>item.classList.toggle('hidden-by-search',query&&!item.dataset.search.toLowerCase().includes(query))); }

document.getElementById('menuBtn').addEventListener('click',()=>sidebar.classList.toggle('open'));
document.querySelectorAll('.nav-item[data-section]').forEach(item=>item.addEventListener('click',()=>{document.querySelectorAll('.nav-item[data-section]').forEach(nav=>nav.classList.remove('active'));item.classList.add('active');sidebar.classList.remove('open');renderSection(item.dataset.section);}));
document.addEventListener('click',event=>{
  const opener=event.target.closest('[data-open-section]'); if(opener){document.querySelector(`.nav-item[data-section="${opener.dataset.openSection}"]`)?.click();return;}
  const editReadiness=event.target.closest('[data-edit-readiness]'); if(editReadiness){openModal('readiness',editReadiness.dataset.editReadiness,'Update Readiness Requirement');return;}
  const editTask=event.target.closest('[data-edit-task]'); if(editTask){openModal('task',editTask.dataset.editTask,'Update Readiness Task');return;}
  const editIssue=event.target.closest('[data-edit-issue]'); if(editIssue){openModal('issue',editIssue.dataset.editIssue,'Update Launch Issue');return;}
  if(event.target.closest('[data-add-readiness]')){openModal('readiness',null,'Add Readiness Requirement');return;}
  if(event.target.closest('[data-add-task]')){openModal('task',null,'Add Readiness Task');return;}
  if(event.target.closest('[data-add-issue]')){openModal('issue',null,'Report Launch Issue');return;}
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
    (async()=>{
      try{
        const remarks=requiredText(remarksField?.value,'Store Manager rationale',500);
        if(remarks.length<20) throw new ValidationError('Add a clear Store Manager rationale (at least 20 characters) before saving.');
        const proposedOpeningDate=isoDate(dateField?.value,'Proposed opening date');
        setBusy(button,true);
        const status=canRequestClearance()?'Full Clearance Requested':'Conditional Clearance';
        await saveRecord('storeClearance',myBranch.branchId,{branchId:myBranch.branchId,status,remarks,proposedOpeningDate,reviewUpdatedAt:status==='Full Clearance Requested'?'':formatWhen({toDate:()=>new Date()})},session);
        renderSection('clearance');
        showToast(status==='Full Clearance Requested'?`Full opening clearance request submitted for ${myBranch.branchName}.`:'Conditional Clearance review saved with Store Manager remarks.');
      }catch(error){
        if(!(error instanceof ValidationError)) console.error('Could not save clearance review:',error);
        showToast(describeError(error,'save this clearance review'),'error');
        (error.message?.includes('rationale')?remarksField:dateField)?.focus();
      }finally{
        setBusy(button,false);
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
document.addEventListener('keydown',event=>{ if(event.key==='Escape'&&modal.classList.contains('open')) closeModal(); });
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
  try{
    const settings=readSettingsForm(pageContent);
    await saveSettings(session,settings);
    savedSettings=settings;
    showToast('Settings updated successfully.');
  }catch(error){
    if(!(error instanceof ValidationError)) console.error('Could not save settings:',error);
    showToast(describeError(error,'save your settings'),'error');
  }
}

renderSection('overview');

async function connectBackend(){
  session=await requireRole('Store Manager');
  rerender();
  loadSettings(session).then(settings=>{ savedSettings=settings; if(activeSection==='settings') rerender(); }).catch(error=>console.error('Could not load settings:',error));

  let lastError=0;
  const reportError=name=>error=>{
    console.error(`Firestore ${name} listener failed:`,error);
    if(Date.now()-lastError>3000){ lastError=Date.now(); showToast(describeError(error,'load Store Manager records'),'error'); }
  };
  // These collections are shared by both branches (BR-001 and BR-006), so
  // watchCollection's own "whole collection is empty" seeding would only ever
  // fire for whichever branch happens to connect first. Each branch seeds
  // its own rows exactly once instead, scoped to its own branchId.
  const seededFor = {};
  Object.entries(STORES).forEach(([name,store])=>{
    watchCollection(name,[],records=>{
      const mine = records.filter(record=>record.branchId===myBranch.branchId);
      if(!seededFor[name] && !mine.length && SEEDS[name].length){
        seededFor[name]=true;
        Promise.all(SEEDS[name].map(record=>saveRecord(name,record.id,record,session)))
          .catch(error=>{ seededFor[name]=false; console.error(`Could not seed ${name}:`,error); });
        return; // the seeded documents arrive in the next snapshot
      }
      store.records.splice(0,store.records.length,...mine);
      updateBadges();
      if(activeSection!=='settings') rerender();
    },reportError(name));
  });
}

connectBackend().catch(error=>{
  console.error('Could not connect the Store Manager dashboard to Firebase:',error);
  showToast('Could not connect to Firebase. Changes will not be saved.');
});
