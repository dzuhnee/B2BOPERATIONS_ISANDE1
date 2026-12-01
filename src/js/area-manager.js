/* Area Manager dashboard. Records persist in Firestore (see role-backend.js):
   areaBranches, areaDailyReports, areaIncidents, areaCorrectiveActions,
   areaPerformance, areaActivity, plus userSettings/{uid}. The arrays below are
   fixtures used only (a) to shape a brand-new collection's first document and
   (b) to recognize an already-seeded, never-edited demo row so it can be kept
   out of the live view. Firestore is never auto-seeded from this file anymore
   (watchCollection() is called with an empty seed list below) and nothing here
   deletes a database record. */
import {
  ValidationError, applySettingsForm, createWithSequence, describeError, formatWhen,
  highestNumber, isoDate, loadSettings, logActivity, oneOf, optionalText, readSettingsForm,
  requireRole, requiredText, saveRecord, saveSettings, watchCollection, wholeNumber
} from './role-backend.js';
import { db } from './firebase.js?v=20261201-firestore';
import { doc, runTransaction, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { demoRows } from './demo-data.js';

const sidebar = document.getElementById('sidebar');
const modal = document.getElementById('reviewModal');
const modalTitle = document.getElementById('modalTitle');
const modalEyebrow = document.getElementById('modalEyebrow');
const modalDescription = document.getElementById('modalDescription');
const modalFields = document.getElementById('modalFields');
const modalError = document.getElementById('modalError');
const saveButton = document.getElementById('saveReview');
const cancelButton = document.getElementById('cancelModal');
const toast = document.getElementById('toast');
const pageContent = document.querySelector('.page-content');
// Seeded reports and performance rows have no date/period field; they belong to these.
const SEED_REPORT_DATE = '2026-07-20';
const SEED_PERIOD = '2026-07';

const branches = [
  {id:'BR-001',name:'Pulilan, Bulacan',region:'Bulacan',manager:'Andrea Cruz',report:'Submitted 8:42 AM',score:96,status:'Strong',note:''},
  {id:'BR-003',name:'Pandi, Bulacan',region:'Bulacan',manager:'Luis Santos',report:'Submitted 9:05 AM',score:94,status:'Strong',note:''},
  {id:'BR-006',name:'Mexico, Pampanga',region:'Pampanga',manager:'Camille Reyes',report:'Submitted 10:10 AM',score:91,status:'Good',note:''},
  {id:'BR-008',name:'Paombong, Bulacan',region:'Bulacan',manager:'Marco Lim',report:'Pending',score:78,status:'Needs Attention',note:''},
  {id:'BR-004',name:'Malolos, Bulacan',region:'Bulacan',manager:'Nina Flores',report:'Pending',score:87,status:'Good',note:''}
];
const siteApplications = [];
let siteApplicationsState = 'pending';
let siteApplicationsError = '';

const dailyReports = [
  {id:'DR-0720-001',branch:'Pulilan, Bulacan',date:SEED_REPORT_DATE,submitted:'8:42 AM',sales:'Above target',operations:'No issues',status:'Reviewed',note:'Operations remained stable. The staffing gap was resolved before the evening peak.',managerNote:'Reviewed and acknowledged.'},
  {id:'DR-0720-003',branch:'Pandi, Bulacan',date:SEED_REPORT_DATE,submitted:'9:05 AM',sales:'On target',operations:'Minor staffing note',status:'For Review',note:'Reliever assigned to the afternoon shift.',managerNote:''},
  {id:'DR-0720-006',branch:'Mexico, Pampanga',date:SEED_REPORT_DATE,submitted:'10:10 AM',sales:'On target',operations:'POS issue monitored',status:'For Review',note:'Backup terminal remained available during diagnostics.',managerNote:''},
  {id:'DR-0720-008',branch:'Paombong, Bulacan',date:SEED_REPORT_DATE,submitted:'Pending',sales:'—',operations:'—',status:'Pending',note:'',managerNote:'',reminderSent:false}
];

const incidents = [
  {id:'INC-2026-0719',title:'Freezer temperature fluctuation',branch:'Paombong, Bulacan',reported:'Today, 9:12 AM',priority:'High',status:'Under Investigation',owner:'Marco Lim',note:''},
  {id:'INC-2026-0718',title:'Delayed opening due to staffing',branch:'Malolos, Bulacan',reported:'Yesterday, 7:45 AM',priority:'High',status:'Action Required',owner:'Nina Flores',note:''},
  {id:'INC-2026-0716',title:'POS terminal intermittent error',branch:'Mexico, Pampanga',reported:'July 18, 2026',priority:'Medium',status:'Monitoring',owner:'Camille Reyes',note:''}
];

const correctiveActions = [
  {id:'CA-2026-041',title:'Inspect and recalibrate freezer sensors',branch:'Paombong, Bulacan',owner:'Marco Lim',due:'2026-07-20',progress:40,status:'Overdue',note:''},
  {id:'CA-2026-039',title:'Submit opening-shift staffing contingency plan',branch:'Malolos, Bulacan',owner:'Nina Flores',due:'2026-07-21',progress:70,status:'In Progress',note:''},
  {id:'CA-2026-037',title:'Complete POS terminal diagnostics',branch:'Mexico, Pampanga',owner:'Camille Reyes',due:'2026-07-22',progress:85,status:'Monitoring',note:''}
];

const performanceRows = [
  {id:'BR-001',branch:'Pulilan, Bulacan',summary:'Excellent operational consistency',score:96,status:'Strong',reports:'7 / 7',incidents:0,compliance:'98%',trend:'Improving',note:''},
  {id:'BR-003',branch:'Pandi, Bulacan',summary:'Stable month-on-month results',score:94,status:'Strong',reports:'7 / 7',incidents:1,compliance:'95%',trend:'Stable',note:''},
  {id:'BR-006',branch:'Mexico, Pampanga',summary:'Highest monthly improvement',score:91,status:'Good',reports:'7 / 7',incidents:1,compliance:'92%',trend:'Improving',note:''},
  {id:'BR-008',branch:'Paombong, Bulacan',summary:'Incident resolution needs attention',score:78,status:'Needs Attention',reports:'6 / 7',incidents:3,compliance:'84%',trend:'Declining',note:''}
];

const activityHistory = [
  {id:'ACT-SEED-01',title:'Daily report submitted',description:'Pulilan, Bulacan completed its operations report.',when:'12 minutes ago',tone:'green'},
  {id:'ACT-SEED-02',title:'New incident reported',description:'Equipment issue logged by Paombong, Bulacan.',when:'38 minutes ago',tone:'red'},
  {id:'ACT-SEED-03',title:'Corrective action updated',description:'Pandi, Bulacan submitted improvement evidence.',when:'1 hour ago',tone:'yellow'},
  {id:'ACT-SEED-04',title:'Branch manager comment',description:'Mexico, Pampanga responded to your review note.',when:'2 hours ago',tone:'gray'},
  {id:'ACT-SEED-05',title:'Daily report reviewed',description:'Pandi’s July 19 report was accepted.',when:'Yesterday, 4:35 PM',tone:'green'},
  {id:'ACT-SEED-06',title:'Reminder sent',description:'Malolos received a missing-report reminder.',when:'Yesterday, 3:10 PM',tone:'yellow'}
];

const REPORT_STATUSES = ['For Review','Reviewed','Action Required'];
const PRIORITIES = ['High','Medium','Low'];
const NEW_INCIDENT_STATUSES = ['Under Investigation','Action Required','Monitoring'];
const INCIDENT_STATUSES = [...NEW_INCIDENT_STATUSES,'Resolved'];
const ACTION_STATUSES = ['In Progress','Monitoring','Overdue','Completed'];

// Firestore collection -> in-memory array it fills. `seed` keeps a frozen copy of the
// bundled fixture (by id) purely to recognize an unedited demo row later; it is never
// handed to watchCollection, so no collection is auto-seeded from this dashboard.
//
// areaDailyReports/areaIncidents hold Area Manager's OWN records: either a
// full standalone entry for a branch with no connected Store Manager account
// yet, or -- once a real storeDailyReports/storeIncidents document exists for
// a branch -- just this Area Manager's review fields (status, managerNote),
// saved under that SAME document id. `dailyReports`/`incidents` (below) are
// the merged, rendered view; `rawAreaDailyReports`/`rawAreaIncidents` are what
// Firestore actually returns for Area's own collection.
const rawAreaDailyReports = [];
const rawAreaIncidents = [];
const rawStoreDailyReports = []; // read-only mirror of Store Manager's real storeDailyReports
const rawStoreIncidents = [];    // read-only mirror of Store Manager's real storeIncidents
const STORES = {
  areaBranches:{records:branches},
  areaDailyReports:{records:rawAreaDailyReports},
  areaIncidents:{records:rawAreaIncidents},
  areaCorrectiveActions:{records:correctiveActions},
  areaPerformance:{records:performanceRows},
  areaActivity:{records:activityHistory}
};
Object.values(STORES).forEach(store=>{ store.seed=structuredClone(store.records); store.records.length=0; });
function mergeAreaSamples(name,live){
  const liveIds=new Set(live.map(record=>record.id));
  const samples=new Map();
  for(const record of [...STORES[name].seed,...demoRows(name)]){
    if(!liveIds.has(record.id)) samples.set(record.id,{
      ...structuredClone(record),
      ...(name==='areaDailyReports'&&record._demo?{date:todayISO()}:{}),
      ...(name==='areaPerformance'&&!record.period?{period:todayISO().slice(0,7)}:{}),
      _sample:true
    });
  }
  return [...live,...samples.values()];
}
// The branch roster defines this Area Manager's authorized access scope rather than a
// "submission" that can be fake vs. genuine, so it is shown as Firestore returns it.
const DEMO_FILTERED = new Set(['areaDailyReports','areaIncidents','areaCorrectiveActions','areaPerformance','areaActivity']);
function isDemoFixture(record,fixtures){
  const fixture=fixtures.find(item=>item.id===record.id);
  return Boolean(fixture) && Object.keys(fixture).every(key=>JSON.stringify(record[key])===JSON.stringify(fixture[key]));
}

/** Merges Store Manager's real, live submissions into this Area Manager's
 * view: a real report/incident for one of this Area Manager's assigned
 * branches takes precedence (overlaid with this Area Manager's own review
 * fields, if any were saved under that same id); a branch with no connected
 * Store Manager account keeps showing Area's own standalone record exactly
 * as before. Never fabricates a branch, sale figure, or incident detail --
 * only Store Manager's own submission is ever shown as the submission. */
function recomputeMergedViews(){
  const assignedBranchIds = new Set(branches.filter(branch=>!branch._sample).map(branch=>branch.id));
  const reviewById = new Map(rawAreaDailyReports.map(record=>[record.id,record]));
  const realReports = rawStoreDailyReports
    .filter(report=>assignedBranchIds.has(report.branchId) && report.reportingDate===reportDate)
    .map(report=>{
      const branchMeta=branches.find(branch=>branch.id===report.branchId);
      const review=reviewById.get(report.id)||{};
      return {
        id:report.id, branch:branchMeta?branchMeta.name:report.branchId, branchId:report.branchId,
        date:report.reportingDate, submitted:report.submissionTime||'—',
        sales:`${report.salesStatus||'Not available'}${report.salesSummary?` (${report.salesSummary})`:''}`,
        operations:report.checklistComplete==='No'?'Opening checklist incomplete':'Opening checklist complete',
        note:report.managerNote||'',
        status:review.status||'For Review', managerNote:review.managerNote||'',
        reminderSent:false, fromStoreManager:true
      };
    });
  // rawAreaDailyReports/rawAreaIncidents already had unedited demo fixtures
  // filtered out in connectBackend() before reaching here.
  const realReportBranchNames=new Set(realReports.map(report=>report.branch));
  const fallbackReports=rawAreaDailyReports.filter(record=>reportDateOf(record)===reportDate && !realReportBranchNames.has(record.branch));
  const coveredBranchNames=new Set([...realReportBranchNames,...fallbackReports.map(record=>record.branch)]);
  // Only operational branches with neither a real nor a standalone report are
  // pending. Sample roster entries have no real submission obligation.
  const pendingReports=branches.filter(branch=>!branch._demo && !coveredBranchNames.has(branch.name)).map(branch=>{
    const pendingId=`PENDING-${branch.id}-${reportDate}`;
    const review=reviewById.get(pendingId)||{};
    return {id:pendingId, branch:branch.name, branchId:branch.id, date:reportDate, submitted:'Pending',
      sales:'—', operations:'—', note:'', status:'Pending', managerNote:'',
      reminderSent:Boolean(review.reminderSent)};
  });
  dailyReports.splice(0,dailyReports.length,...realReports,...fallbackReports,...pendingReports);

  const incidentReviewById = new Map(rawAreaIncidents.map(record=>[record.id,record]));
  const realIncidents = rawStoreIncidents
    .filter(item=>assignedBranchIds.has(item.branchId))
    .map(item=>{
      const branchMeta=branches.find(branch=>branch.id===item.branchId);
      const review=incidentReviewById.get(item.id)||{};
      // Store Manager's own vocabulary (Reported/Acknowledged/Resolved, or the
      // older Open/In Progress) is preserved unless this Area Manager recorded
      // their own review status on top of it.
      return {
        id:item.id, title:item.title, branch:branchMeta?branchMeta.name:item.branchId, branchId:item.branchId,
        reported:item.reported, priority:review.priority||item.priority,
        // Area's own review status uses its own vocabulary (see INCIDENT_STATUSES),
        // not Store Manager's Reported/Acknowledged/Resolved -- only "Resolved" is
        // shared, so that is the only Store status safe to carry over as a default.
        status:review.status||(item.status==='Resolved'?'Resolved':'Under Investigation'),
        owner:review.owner||item.owner,
        note:review.note||item.areaManagerNote||'', storeDetails:item.details||'', fromStoreManager:true
      };
    });
  const realIncidentIds=new Set(realIncidents.map(item=>item.id));
  incidents.splice(0,incidents.length,...realIncidents,
    ...rawAreaIncidents.filter(record=>!realIncidentIds.has(record.id)));
}

// Per-collection load status: 'pending' | 'loaded' | 'error'. Drives the "—" placeholders
// and loading/failure copy so nothing displays a fabricated zero before Firestore responds.
const loadState = {};
const loadErrors = {};
Object.keys(STORES).forEach(name=>{ loadState[name]='pending'; });
const allLoaded = () => Object.values(loadState).every(state=>state==='loaded');
const anyLoadError = () => Object.keys(loadErrors).length>0;
const dataReady = () => allLoaded() && !anyLoadError();
const firstLoadError = () => Object.values(loadErrors)[0] || 'Could not load Area Manager records.';
const metric = value => dataReady() ? value : '—';

let session = null;
let savedSettings = null;

let currentSection = 'overview';
let activeWorkflow = null;
let lastFocused = null;
const todayISO = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila'}).format(new Date());
let reportDate = todayISO();
let performancePeriod = todayISO().slice(0,7);

// Read by area-manager-report.js. The arrays are the same live references STORES
// mutates in place, so this stays current without re-assigning it on every update.
window.areaManagerData = {branches, dailyReports, incidents, correctiveActions, performanceRows, activityHistory};
window.areaManagerState = {
  get ready(){ return dataReady(); },
  get error(){ return dataReady() ? '' : (anyLoadError() ? firstLoadError() : 'Area Manager records are still loading.'); },
  get session(){ return session ? {name:session.name, email:session.email} : null; }
};

const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]));
const icon = name => `<i data-lucide="${name}"></i>`;
const branchOptions = selected => branches.map(branch => `<option value="${branch.id}" ${branch.id===selected?'selected':''} ${branch._sample?'disabled':''}>${escapeHtml(branch.name)}</option>`).join('');
const statusClass = status => ({'Strong':'strong','Good':'good','Needs Attention':'attention'}[status] || 'good');
const tableStatusClass = status => ['Action Required','Overdue','Pending'].includes(status) ? 'action' : ['Under Investigation','For Review','In Progress'].includes(status) ? 'investigating' : 'monitoring';
const formatDate = value => new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric'}).format(new Date(`${value}T00:00:00`));
const formatMonth = value => new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric'}).format(new Date(`${value}-01T00:00:00`));

/* ---------- Derived figures (all computed from the live Firestore records) ---------- */
const reportDateOf = report => report.date || SEED_REPORT_DATE;
const periodOf = row => row.period || SEED_PERIOD;
const reportsForDate = () => dailyReports.filter(report => reportDateOf(report) === reportDate);
const performanceForPeriod = () => performanceRows.filter(row => periodOf(row) === performancePeriod);
const openIncidents = () => incidents.filter(item => item.status !== 'Resolved');
const average = values => values.length ? Math.round(values.reduce((sum, value) => sum + Number(value || 0), 0) / values.length) : 0;
const userFirstName = () => (session?.name || 'Bea Hernandez').replace(/^(Engr\.|Atty\.)\s*/, '').split(/\s+/)[0];
const greeting = () => { const hour = new Date().getHours(); return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'; };
const todayLabel = () => new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric'}).format(new Date());
const activityWhen = item => item.createdAt ? formatWhen(item.createdAt) : item.when;
const emptyRow = (columns, text) => `<tr><td colspan="${columns}">${escapeHtml(text)}</td></tr>`;
const stateRow = columns => emptyRow(columns, anyLoadError() ? `${firstLoadError()} Reload the page to retry.` : 'Loading records from Firebase…');
const stateNote = () => `<p>${anyLoadError() ? `${escapeHtml(firstLoadError())} Reload the page to retry.` : 'Loading records from Firebase…'}</p>`;

/** Unresolved exceptions and required follow-ups -- never a canned recommendation. */
function attentionItems(){
  const items=[];
  openIncidents().filter(item=>item.priority==='High').forEach(item=>items.push({
    icon:'triangle-alert', branch:item.branch, title:item.title, status:item.status,
    description:`High-priority incident reported ${item.reported}. Owner: ${item.owner||'Unassigned'}.`,
    action:'incident-review', id:item.id
  }));
  correctiveActions.filter(item=>item.status==='Overdue').forEach(item=>items.push({
    icon:'clipboard-check', branch:item.branch, title:item.title, status:'Overdue',
    description:`Overdue corrective action. Owner: ${item.owner}. Due ${formatDate(item.due)}.`,
    action:'action-edit', id:item.id
  }));
  reportsForDate().filter(report=>report.status==='Pending').forEach(report=>items.push({
    icon:'hourglass', branch:report.branch, title:'Daily report not yet submitted', status:'Pending',
    description:`No operations report received for ${formatDate(reportDate)}.`,
    action:'send-reminder', id:report.id
  }));
  return items;
}

function attentionCard(item){
  const badgeClass = item.status==='Overdue' ? 'action' : item.status==='Pending' ? 'action' : tableStatusClass(item.status);
  const isReminder = item.action==='send-reminder';
  const report = isReminder ? dailyReports.find(r=>r.id===item.id) : null;
  const label = isReminder ? (report?.reminderSent ? 'Reminder Sent' : 'Send Reminder') : 'Review Item';
  const disabled = isReminder && report?.reminderSent ? 'disabled' : '';
  const buttonAttrs = isReminder
    ? `data-area-action="send-reminder" data-id="${escapeHtml(item.id)}" ${disabled}`
    : `data-area-action="${escapeHtml(item.action)}" data-id="${escapeHtml(item.id)}"`;
  return `<article class="attention-card" data-search="${escapeHtml(`${item.branch} ${item.title} ${item.status}`)}"><div class="focus-card-top">${icon(item.icon)}<span class="table-status ${badgeClass}">${escapeHtml(item.status)}</span></div><h3>${escapeHtml(item.branch)} — ${escapeHtml(item.title)}</h3><p>${escapeHtml(item.description)}</p><button class="review-btn" type="button" ${buttonAttrs}>${icon(isReminder?'bell':'eye')} ${escapeHtml(label)}</button></article>`;
}

function attentionTemplate(){
  const items=attentionItems();
  return `<div class="welcome-row"><div><h1>Needs Attention</h1><p>Unresolved exceptions and required follow-ups across your assigned branches.</p></div></div>
  <section class="panel focus-panel"><div class="panel-heading"><div><h2>Open items</h2><p>High-priority incidents, overdue corrective actions, and missing daily reports</p></div><span class="focus-count">${dataReady()?`${items.length} open item${items.length===1?'':'s'}`:'Not yet available'}</span></div>
  <div class="attention-grid focus-grid">
    ${!dataReady() ? `<div class="area-state" role="status"><strong>${anyLoadError()?'Could not check items needing attention':'Checking items needing attention…'}</strong><p>${anyLoadError()?`${escapeHtml(firstLoadError())} Reload the page to retry.`:'Your branch records must load before follow-ups can be identified.'}</p></div>`
      : items.length ? items.map(attentionCard).join('')
      : `<div class="area-state"><strong>No open items need attention</strong><p>All incidents are resolved, no corrective actions are overdue, and today's reports are complete.</p></div>`}
  </div></section>`;
}

function incidentRow(item){
  return `<tr data-search="${escapeHtml(`${item.title} ${item.branch} ${item.priority} ${item.status}`)}"><td><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.id)}</span></td><td>${escapeHtml(item.branch)}</td><td>${escapeHtml(item.reported)}</td><td><span class="priority ${escapeHtml(String(item.priority).toLowerCase())}">${escapeHtml(item.priority)}</span></td><td><span class="table-status ${tableStatusClass(item.status)}">${escapeHtml(item.status)}</span></td><td><button class="review-btn" type="button" data-area-action="incident-review" data-id="${escapeHtml(item.id)}">Review</button></td></tr>`;
}

function overviewTemplate(){
  const open = openIncidents();
  const high = open.filter(item => item.priority === 'High');
  const overdue = correctiveActions.filter(item => item.status === 'Overdue');
  const todays = reportsForDate();
  const submitted = todays.filter(report => report.status !== 'Pending').length;
  const ranked = [...branches].sort((left, right) => right.score - left.score);
  const attentionCount = high.length + overdue.length;
  const banner = !dataReady()
    ? `<div class="alert-banner"><div class="alert-icon">${icon('triangle-alert')}</div><div><strong>${anyLoadError()?'Branch records are unavailable':'Loading branch records…'}</strong><span>${anyLoadError()?`${escapeHtml(firstLoadError())} Reload the page to retry.`:'Checking incidents, reports, and corrective actions for your branches.'}</span></div></div>`
    : attentionCount
      ? `<div class="alert-banner"><div class="alert-icon">${icon('triangle-alert')}</div><div><strong>${attentionCount} ${attentionCount === 1 ? 'item requires' : 'items require'} your attention</strong><span>${high.length} high-priority ${high.length === 1 ? 'incident' : 'incidents'} and ${overdue.length} overdue corrective ${overdue.length === 1 ? 'action' : 'actions'} need review.</span></div><button data-open-section="attention">Review now ${icon('arrow-right')}</button></div>`
      : `<div class="alert-banner"><div class="alert-icon">${icon('circle-check')}</div><div><strong>No open items need your attention</strong><span>All reported incidents and corrective actions are on track.</span></div></div>`;
  return `<div class="welcome-row"><div><p class="eyebrow">AREA OPERATIONS</p><h1>${greeting()}, ${escapeHtml(userFirstName())}!</h1><p>Here is the current performance overview for your assigned franchise branches.</p></div><div class="date-control">${icon('calendar-days')}<span>${todayLabel()}</span></div></div>
  ${banner}
  <div class="stats-grid">
    <article class="stat-card"><div class="stat-icon red">${icon('store')}</div><div><span>Branches Monitored</span><strong>${metric(branches.length)}</strong></div></article>
    <article class="stat-card"><div class="stat-icon yellow">${icon('file-check-2')}</div><div><span>Reports Submitted Today</span><strong>${dataReady()?`${submitted}/${todays.length}`:'—'}</strong></div></article>
    <article class="stat-card"><div class="stat-icon orange">${icon('triangle-alert')}</div><div><span>Open Incidents</span><strong>${metric(open.length)}</strong></div></article>
    <article class="stat-card"><div class="stat-icon green">${icon('trending-up')}</div><div><span>Average Performance</span><strong>${dataReady()&&branches.length?`${average(branches.map(branch=>branch.score))}%`:'—'}</strong></div></article>
  </div>
  <div class="dashboard-grid">
    <section class="panel branch-panel"><div class="panel-heading"><div><h2>Branch Performance</h2><p>Current operational standing of assigned branches</p></div><button class="text-btn" data-open-section="branches">View all ${icon('arrow-up-right')}</button></div><div class="branch-list">
      ${!dataReady() ? stateNote() : ranked.length ? ranked.slice(0, 4).map((branch, index) => `<article class="branch-row" data-search="${escapeHtml(`${branch.name} ${branch.status} ${branch.score}`)}"><div class="branch-rank">${index + 1}</div><div class="branch-name"><strong>${escapeHtml(branch.name)}</strong><span>${escapeHtml(branch.id)} • ${escapeHtml(branch.region)}</span></div><div class="score"><strong>${branch.score}%</strong><div><span style="width:${Math.max(0, Math.min(100, Number(branch.score) || 0))}%"></span></div></div><span class="status ${statusClass(branch.status)}">${escapeHtml(branch.status)}</span></article>`).join('') : '<p>No branches are currently assigned to your account.</p>'}
    </div></section>
    <section class="panel activity-panel"><div class="panel-heading"><div><h2>Recent Activity</h2><p>Latest branch updates</p></div><button class="icon-btn" type="button" data-area-action="activity-history" aria-label="View activity history">${icon('more-horizontal')}</button></div><div class="timeline">
      ${!dataReady() ? stateNote() : activityHistory.length ? activityHistory.slice(0, 4).map(item => `<div class="timeline-item"><span class="dot ${escapeHtml(item.tone)}">${icon(item.tone === 'red' ? 'alert-triangle' : item.tone === 'green' ? 'check' : item.tone === 'yellow' ? 'clipboard-check' : 'message-square')}</span><div><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.description)}</p><small>${escapeHtml(activityWhen(item))}</small></div></div>`).join('') : '<p>No activity yet.</p>'}
    </div></section>
  </div>
  <section class="panel incident-panel"><div class="panel-heading"><div><h2>Incidents Requiring Review</h2><p>Open items that may affect branch operations</p></div><button class="text-btn" data-open-section="incidents">View incident log ${icon('arrow-right')}</button></div><div class="table-wrap" tabindex="0" role="region" aria-label="Open incidents table"><table><thead><tr><th>Incident</th><th>Branch</th><th>Reported</th><th>Priority</th><th>Status</th><th></th></tr></thead><tbody>
    ${!dataReady() ? stateRow(6) : open.slice(0, 5).map(incidentRow).join('') || emptyRow(6, 'No open incidents. All reported incidents are resolved.')}
  </tbody></table></div></section>`;
}

function branchesTemplate(){
  const sorted = [...branches].sort((left, right) => right.score - left.score);
  const applications = [...siteApplications].sort((a,b)=>String(b.submittedAt||b.submittedDate||'').localeCompare(String(a.submittedAt||a.submittedDate||'')));
  const strong = branches.filter(branch => Number(branch.score) >= 90);
  const attention = branches.filter(branch => branch.status === 'Needs Attention');
  const pending = reportsForDate().filter(report => report.status === 'Pending').length;
  return `<div class="welcome-row"><div><p class="eyebrow">BRANCH NETWORK</p><h1>Branches</h1><p>Monitor all franchise branches assigned to ${escapeHtml(session?.name || 'Bea Hernandez')}.</p></div><button class="primary-btn compact" type="button" data-area-action="branch-note">${icon('message-square-plus')} Add Branch Note</button></div>
  <div class="stats-grid">
    <article class="stat-card"><div class="stat-icon red">${icon('store')}</div><div><span>Total Branches</span><strong>${metric(branches.length)}</strong></div></article>
    <article class="stat-card"><div class="stat-icon green">${icon('badge-check')}</div><div><span>Strong Performing (≥90%)</span><strong>${metric(strong.length)}</strong></div></article>
    <article class="stat-card"><div class="stat-icon yellow">${icon('clock-3')}</div><div><span>Reports Pending Today</span><strong>${metric(pending)}</strong></div></article>
    <article class="stat-card"><div class="stat-icon orange">${icon('circle-alert')}</div><div><span>Needs Attention</span><strong>${metric(attention.length)}</strong></div></article>
  </div>
  <section class="panel"><div class="panel-heading"><div><h2>Assigned Franchise Branches</h2><p>Ranked by current performance score</p></div></div><div class="table-wrap" tabindex="0" role="region" aria-label="Branch roster table"><table><thead><tr><th>Branch</th><th>Branch Manager</th><th>Daily Report</th><th>Performance</th><th>Status</th><th></th></tr></thead><tbody>
    ${!dataReady() ? stateRow(6) : sorted.length ? sorted.map(branch=>`<tr data-search="${escapeHtml(`${branch.name} ${branch.region} ${branch.manager} ${branch.status}`)}"><td><strong>${escapeHtml(branch.name)}</strong><span>${branch.id} • ${escapeHtml(branch.region)}</span></td><td>${escapeHtml(branch.manager)}</td><td>${escapeHtml(branch.report)}</td><td>${branch.score}%</td><td><span class="status ${statusClass(branch.status)}">${escapeHtml(branch.status)}</span></td><td><button class="review-btn" type="button" data-area-action="branch-detail" data-id="${branch.id}">View</button></td></tr>`).join('') : emptyRow(6, 'No branches are currently assigned to your account.')}
  </tbody></table></div></section>
  <section class="panel"><div class="panel-heading"><div><h2>Business Development Site Applications</h2><p>Live proposals from Business Development. Fully approved sites enter the branch roster above.</p></div></div><div class="table-wrap" tabindex="0" role="region" aria-label="Site applications table"><table><thead><tr><th>Site</th><th>Location</th><th>Submitted</th><th>Legal</th><th>Engineering</th><th>Finance</th><th>Operations</th></tr></thead><tbody>
    ${siteApplicationsState==='pending'?stateRow(7):siteApplicationsState==='error'?`<tr><td colspan="7">${escapeHtml(siteApplicationsError)} Reload to retry.</td></tr>`:applications.length?applications.map(app=>`<tr data-search="${escapeHtml(`${app.id} ${app.siteName||''} ${app.location||''} ${app.municipality||''} ${app.province||''}`)}"><td><strong>${escapeHtml(app.siteName||app.id)}</strong><span>${escapeHtml(app.id)}</span></td><td>${escapeHtml([app.municipality,app.province].filter(Boolean).join(', ')||app.location||'—')}</td><td>${escapeHtml(String(app.submittedDate||app.submittedAt||'—').slice(0,10))}</td>${['legal','engineering','finance','operations'].map(dept=>`<td>${escapeHtml(app.workflowStatus?.[dept]||'Pending Review')}</td>`).join('')}</tr>`).join(''):emptyRow(7,'No site applications have been submitted yet.')}
  </tbody></table></div></section>`;
}

function reportsTemplate(){
  const reports=reportsForDate();
  const reviewed=reports.filter(report=>report.status==='Reviewed').length;
  const pending=reports.filter(report=>report.status==='Pending').length;
  return `<div class="welcome-row"><div><p class="eyebrow">DAILY OPERATIONS</p><h1>Daily Reports</h1><p>Review branch submissions, sales summaries, staffing, and operational notes.</p></div><button class="date-control" type="button" data-area-action="report-date">${icon('calendar-days')}<span>${formatDate(reportDate)}</span></button></div>
  <div class="stats-grid"><article class="stat-card"><div class="stat-icon green">${icon('file-check-2')}</div><div><span>Submitted</span><strong>${metric(reports.length-pending)}</strong></div></article><article class="stat-card"><div class="stat-icon yellow">${icon('hourglass')}</div><div><span>Pending</span><strong>${metric(pending)}</strong></div></article><article class="stat-card"><div class="stat-icon red">${icon('receipt-text')}</div><div><span>For Review</span><strong>${metric(reports.filter(report=>report.status==='For Review').length)}</strong></div></article><article class="stat-card"><div class="stat-icon green">${icon('circle-check-big')}</div><div><span>Reviewed</span><strong>${metric(reviewed)}</strong></div></article></div>
  <section class="panel"><div class="panel-heading"><div><h2>Branch Reports for ${formatDate(reportDate)}</h2><p>Open a submission to inspect and record the management review</p></div></div><div class="table-wrap" tabindex="0" role="region" aria-label="Daily branch reports table"><table><thead><tr><th>Branch</th><th>Submitted</th><th>Sales Status</th><th>Operations</th><th>Review Status</th><th></th></tr></thead><tbody>
  ${!dataReady() ? stateRow(6) : reports.length ? reports.map(report=>`<tr data-search="${escapeHtml(`${report.branch} ${report.status} ${report.sales} ${report.operations}`)}"><td><strong>${escapeHtml(report.branch)}</strong><span>${report.id}</span></td><td>${escapeHtml(report.submitted)}</td><td>${escapeHtml(report.sales)}</td><td>${escapeHtml(report.operations)}</td><td><span class="table-status ${tableStatusClass(report.status)}">${escapeHtml(report.status)}</span></td><td>${report.status==='Pending'?`<button class="review-btn" type="button" data-area-action="send-reminder" data-id="${report.id}" ${report.reminderSent?'disabled':''}>${report.reminderSent?'Reminder Sent':'Send Reminder'}</button>`:`<button class="review-btn" type="button" data-area-action="report-review" data-id="${report.id}">${report.status==='Reviewed'?'Open':'Review'}</button>`}</td></tr>`).join('') : emptyRow(6,`No branch reports were filed for ${formatDate(reportDate)}. Choose another date.`)}
  </tbody></table></div></section>`;
}

function incidentsTemplate(){
  const highOpen = incidents.filter(item=>item.priority==='High'&&item.status!=='Resolved');
  const banner = !dataReady()
    ? `<div class="alert-banner"><div class="alert-icon">${icon('triangle-alert')}</div><div><strong>${anyLoadError()?'Incident records are unavailable':'Loading incident records…'}</strong><span>${anyLoadError()?`${escapeHtml(firstLoadError())} Reload the page to retry.`:'Checking priority and ownership for each branch.'}</span></div></div>`
    : `<div class="alert-banner"><div class="alert-icon">${icon('triangle-alert')}</div><div><strong>${highOpen.length} high-priority incident${highOpen.length===1?'':'s'} need${highOpen.length===1?'s':''} action</strong><span>Review ownership and corrective steps before end of day.</span></div></div>`;
  return `<div class="welcome-row"><div><p class="eyebrow">RISK &amp; COMPLIANCE</p><h1>Incident Logs</h1><p>Track reported operational incidents and management decisions.</p></div><button class="primary-btn compact" type="button" data-area-action="incident-create">${icon('plus')} Log Incident</button></div>
  ${banner}
  <section class="panel"><div class="panel-heading"><div><h2>Incident Register</h2><p>Open, monitored, and recently resolved incidents</p></div></div><div class="table-wrap" tabindex="0" role="region" aria-label="Incident register table"><table><thead><tr><th>Incident</th><th>Branch</th><th>Reported</th><th>Priority</th><th>Status</th><th></th></tr></thead><tbody>
  ${!dataReady() ? stateRow(6) : incidents.length ? incidents.map(item=>`<tr data-search="${escapeHtml(`${item.title} ${item.branch} ${item.priority} ${item.status}`)}"><td><strong>${escapeHtml(item.title)}</strong><span>${item.id}</span></td><td>${escapeHtml(item.branch)}</td><td>${escapeHtml(item.reported)}</td><td><span class="priority ${item.priority.toLowerCase()}">${escapeHtml(item.priority)}</span></td><td><span class="table-status ${tableStatusClass(item.status)}">${escapeHtml(item.status)}</span></td><td><button class="review-btn" type="button" data-area-action="incident-review" data-id="${item.id}">Review</button></td></tr>`).join('') : emptyRow(6,'No incidents have been logged for your branches.')}
  </tbody></table></div></section>`;
}

function actionsTemplate(){
  const open = correctiveActions.filter(item=>item.status!=='Completed');
  const overdue = correctiveActions.filter(item=>item.status==='Overdue');
  const inProgress = correctiveActions.filter(item=>item.status==='In Progress');
  const completed = correctiveActions.filter(item=>item.status==='Completed');
  return `<div class="welcome-row"><div><p class="eyebrow">IMPROVEMENT TRACKING</p><h1>Corrective Actions</h1><p>Follow up action plans assigned after incidents and branch reviews.</p></div><button class="primary-btn compact" type="button" data-area-action="action-create">${icon('plus')} Create Action</button></div>
  <div class="stats-grid"><article class="stat-card"><div class="stat-icon red">${icon('clipboard-list')}</div><div><span>Open Actions</span><strong>${metric(open.length)}</strong></div></article><article class="stat-card"><div class="stat-icon orange">${icon('alarm-clock')}</div><div><span>Overdue</span><strong>${metric(overdue.length)}</strong></div></article><article class="stat-card"><div class="stat-icon yellow">${icon('loader-circle')}</div><div><span>In Progress</span><strong>${metric(inProgress.length)}</strong></div></article><article class="stat-card"><div class="stat-icon green">${icon('badge-check')}</div><div><span>Completed</span><strong>${metric(completed.length)}</strong></div></article></div>
  <section class="panel"><div class="panel-heading"><div><h2>Action Plan Tracker</h2><p>Ownership, due dates, and progress</p></div></div><div class="table-wrap" tabindex="0" role="region" aria-label="Corrective action tracker table"><table><thead><tr><th>Corrective Action</th><th>Branch</th><th>Owner</th><th>Due Date</th><th>Progress</th><th>Status</th><th></th></tr></thead><tbody>
  ${!dataReady() ? stateRow(7) : correctiveActions.length ? correctiveActions.map(item=>`<tr data-search="${escapeHtml(`${item.title} ${item.branch} ${item.owner} ${item.status}`)}"><td><strong>${escapeHtml(item.title)}</strong><span>${item.id}</span></td><td>${escapeHtml(item.branch)}</td><td>${escapeHtml(item.owner)}</td><td>${formatDate(item.due)}</td><td>${item.progress}%</td><td><span class="table-status ${tableStatusClass(item.status)}">${escapeHtml(item.status)}</span></td><td><button class="review-btn" type="button" data-area-action="action-edit" data-id="${item.id}">Update</button></td></tr>`).join('') : emptyRow(7,'No corrective actions have been created for your branches.')}
  </tbody></table></div></section>`;
}

function performanceTemplate(){
  const rows=[...performanceForPeriod()].sort((left,right)=>right.score-left.score);
  const top=rows[0];
  const metTarget=rows.filter(item=>Number(item.score)>=90).length;
  const improving=rows.filter(item=>item.trend==='Improving');
  return `<div class="welcome-row"><div><p class="eyebrow">PERFORMANCE ANALYTICS</p><h1>Performance</h1><p>Compare branch operations and identify improvement opportunities.</p></div><div class="area-heading-actions"><button class="secondary-btn compact" type="button" data-area-action="performance-compare" ${rows.length?'':'disabled'}>Compare Branches</button><button class="date-control" type="button" data-area-action="performance-period">${icon('calendar-range')}<span>${formatMonth(performancePeriod)}</span></button></div></div>
  <div class="stats-grid"><article class="stat-card"><div class="stat-icon green">${icon('trending-up')}</div><div><span>Area Average</span><strong>${dataReady()&&rows.length?`${average(rows.map(item=>item.score))}%`:'—'}</strong></div></article><article class="stat-card"><div class="stat-icon red">${icon('trophy')}</div><div><span>Top Branch${top?` — ${escapeHtml(top.branch)}`:''}</span><strong>${dataReady()?(top?`${top.score}%`:'—'):'—'}</strong></div></article><article class="stat-card"><div class="stat-icon yellow">${icon('star')}</div><div><span>Target Met (≥90%)</span><strong>${dataReady()?`${metTarget}/${rows.length}`:'—'}</strong></div></article><article class="stat-card"><div class="stat-icon orange">${icon('arrow-up-right')}</div><div><span>Improving</span><strong>${metric(improving.length)}</strong></div></article></div>
  <section class="panel"><div class="panel-heading"><div><h2>Branch Ranking</h2><p>Composite score from reports, incidents, and compliance for ${formatMonth(performancePeriod)}</p></div><button class="text-btn" type="button" data-open-section="attention">Needs attention ${icon('arrow-up-right')}</button></div><div class="branch-list">
    ${!dataReady() ? stateNote() : rows.length ? rows.map((item,index)=>`<article class="branch-row performance-branch-row" data-search="${escapeHtml(`${item.branch} ${item.status} ${item.trend}`)}"><div class="branch-rank">${index+1}</div><div class="branch-name"><strong>${escapeHtml(item.branch)}</strong><span>${escapeHtml(item.summary)}</span></div><div class="score"><strong>${item.score}%</strong><div><span style="width:${item.score}%"></span></div></div><span class="status ${statusClass(item.status)}">${escapeHtml(item.status)}</span><button class="review-btn" type="button" data-area-action="performance-detail" data-id="${item.id}">View</button></article>`).join('') : `<p>No performance scores were recorded for ${formatMonth(performancePeriod)}. Choose another period.</p>`}
  </div></section>`;
}

const sectionTemplates = {
  branches:branchesTemplate, reports:reportsTemplate, incidents:incidentsTemplate, actions:actionsTemplate,
  performance:performanceTemplate, attention:attentionTemplate,
  'area-reports':()=>window.AreaReports ? window.AreaReports.render() : '<div class="welcome-row"><div><h1>Reports</h1><p>The reporting module could not load. Reload the page and try again.</p></div></div>',
  settings:()=>`
  <div class="welcome-row"><div><p class="eyebrow">ACCOUNT PREFERENCES</p><h1>Settings</h1><p>Manage ${escapeHtml(session?.name || 'Bea Hernandez')}'s Area Manager dashboard preferences.</p></div></div>
  <div class="settings-grid"><section class="panel settings-card"><div class="panel-heading"><div><h2>Profile Information</h2><p>Displayed in reports and management reviews</p></div></div><div class="settings-form"><label>Full Name<input value="${escapeHtml(session?.name || 'Bea Hernandez')}"></label><label>Role<input value="Area Manager" disabled></label><label>Email Address<input value="${escapeHtml(session?.email || 'bea.hernandez@5joys.com')}"></label><button class="primary-btn compact save-settings" type="button">Save Changes</button></div></section><section class="panel settings-card"><div class="panel-heading"><div><h2>Notifications</h2><p>Select the updates you want to receive</p></div></div><div class="settings-form toggles"><label><input type="checkbox" checked> High-priority incident alerts</label><label><input type="checkbox" checked> Missing daily report reminders</label><label><input type="checkbox" checked> Corrective action due-date alerts</label><label><input type="checkbox"> Weekly performance summary email</label><button class="primary-btn compact save-settings" type="button">Update Preferences</button></div></section></div>`};

function initIcons(){ if(window.lucide) window.lucide.createIcons(); }
const TOAST_ICONS={success:'circle-check',error:'circle-alert',warning:'triangle-alert'};
function showToast(message='Sample change applied for this page only.',type='success'){
  toast.querySelector('span').textContent=message;
  toast.classList.remove('success','error','warning');
  toast.classList.add(type,'show');
  const i=toast.querySelector('i');
  if(i){i.setAttribute('data-lucide',TOAST_ICONS[type]||TOAST_ICONS.success);if(window.lucide)window.lucide.createIcons();}
  window.clearTimeout(toast._timer);
  toast._timer=window.setTimeout(()=>toast.classList.remove('show'),2600);
}
function applySearch(query=document.getElementById('globalSearch').value){
  const normalized=query.trim().toLowerCase();
  document.querySelectorAll('.page-content [data-search]').forEach(item=>item.classList.toggle('hidden-by-search',Boolean(normalized)&&!item.dataset.search.toLowerCase().includes(normalized)));
}
// Reports filters and the search box must survive a live Firestore refresh while the
// section itself doesn't change -- a background update should never erase typed input.
const PRESERVED_FIELD_IDS=['globalSearch','areaReportType','areaReportFrom','areaReportTo'];
function renderSection(section=currentSection,{scroll=true}={}){
  const sameSection=section===currentSection;
  const preserved=sameSection?PRESERVED_FIELD_IDS.map(id=>[id,document.getElementById(id)?.value]).filter(([,value])=>value!==undefined):[];
  currentSection=section;
  pageContent.innerHTML=section==='overview'?overviewTemplate():sectionTemplates[section]();
  pageContent.dataset.currentSection=section;
  document.querySelectorAll('.nav-item[data-section]').forEach(item=>{
    const current=item.dataset.section===section;
    item.classList.toggle('active',current);
    if(current) item.setAttribute('aria-current','page'); else item.removeAttribute('aria-current');
  });
  if(section==='settings') applySettingsForm(pageContent,savedSettings);
  preserved.forEach(([id,fieldValue])=>{ const node=document.getElementById(id); if(node) node.value=fieldValue; });
  applySearch();
  initIcons();
  if(scroll) window.scrollTo({top:0,behavior:'smooth'});
}
function rerender(){ renderSection(currentSection,{scroll:false}); }
function updateBadges(){
  const ready=dataReady();
  const incidentBadge=document.querySelector('.nav-item[data-section="incidents"] em');
  if(incidentBadge) incidentBadge.textContent=ready?openIncidents().length:'—';
  const reportBadge=document.querySelector('.nav-item[data-section="reports"] em');
  if(reportBadge) reportBadge.textContent=ready?reportsForDate().filter(report=>['For Review','Pending'].includes(report.status)).length:'—';
  const attentionBadge=document.querySelector('.nav-item[data-section="attention"] em');
  if(attentionBadge) attentionBadge.textContent=ready?attentionItems().length:'—';
}

function fieldGrid(contents){ return `<div class="area-modal-grid">${contents}</div>`; }
function openDialog(kind,id){
  activeWorkflow={kind,id};
  lastFocused=document.activeElement;
  modalError.textContent='';
  cancelButton.hidden=false;
  saveButton.textContent='Save Update';
  saveButton.disabled=false;
  modalEyebrow.textContent='AREA MANAGEMENT';
  let title='Area Management Update';
  let description='Review the record and save your management update.';
  let fields='';

  if(kind==='activity-history'){
    title='Recent Activity History'; description='Review the latest operational updates across assigned branches.'; saveButton.textContent='Done'; cancelButton.hidden=true;
    fields=activityHistory.length?`<div class="area-activity-list">${activityHistory.map(item=>`<article><span class="dot ${escapeHtml(item.tone)}">${icon(item.tone==='red'?'triangle-alert':item.tone==='green'?'check':'clock-3')}</span><div><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.description)}</p><small>${escapeHtml(item.createdAt?formatWhen(item.createdAt):item.when)}</small></div></article>`).join('')}</div>`:'<p>No activity has been recorded yet.</p>';
  }
  if(kind==='branch-note'){
    title='Add Branch Note'; description='Record a coaching note or operational instruction for an assigned branch.'; saveButton.textContent='Save Note';
    fields=fieldGrid(`<label>Branch<select id="areaBranch" required>${branchOptions('BR-001')}</select></label><label class="full">Area Manager Note<textarea id="areaNote" rows="5" required placeholder="Enter the observation, instruction, or follow-up..."></textarea></label>`);
  }
  if(kind==='branch-detail'){
    const branch=branches.find(item=>item.id===id); title=branch.name; description=`${branch.id} • Update the branch roster details and add a management note.`; saveButton.textContent='Save Branch Details';
    fields=fieldGrid(`<label>Branch Name<input id="areaBranchName" value="${escapeHtml(branch.name)}" required></label><label>Region<input id="areaBranchRegion" value="${escapeHtml(branch.region)}" required></label><label>Branch Manager<input id="areaBranchManager" value="${escapeHtml(branch.manager)}" required></label><label>Daily Report<input id="areaBranchReport" value="${escapeHtml(branch.report)}" required></label><label>Performance Score<input id="areaBranchScore" type="number" min="0" max="100" value="${branch.score}" required></label><label>Status<select id="areaBranchStatus"><option ${branch.status==='Strong'?'selected':''}>Strong</option><option ${branch.status==='Good'?'selected':''}>Good</option><option ${branch.status==='Needs Attention'?'selected':''}>Needs Attention</option></select></label><label class="full">Area Manager Note<textarea id="areaNote" rows="4" placeholder="Add a coaching note or follow-up instruction...">${escapeHtml(branch.note)}</textarea></label>`);
  }
  if(kind==='report-date'){
    title='Select Reporting Date'; description='Choose the operating date displayed in Daily Reports.'; saveButton.textContent='Apply Date';
    fields=fieldGrid(`<label>Reporting Date<input id="areaReportDate" type="date" value="${reportDate}" required></label>`);
  }
  if(kind==='report-review'){
    const report=dailyReports.find(item=>item.id===id); title=`${report.branch} Daily Report`; description=`${report.id} • Submitted ${report.submitted}`; saveButton.textContent='Save Review';
    fields=`<div class="area-detail-summary"><div><span>Sales Status</span><strong>${escapeHtml(report.sales)}</strong></div><div><span>Operations</span><strong>${escapeHtml(report.operations)}</strong></div><div class="wide"><span>Store Manager Note</span><strong>${escapeHtml(report.note)}</strong></div></div>${fieldGrid(`<label>Review Status<select id="areaStatus"><option ${report.status==='For Review'?'selected':''}>For Review</option><option ${report.status==='Reviewed'?'selected':''}>Reviewed</option><option ${report.status==='Action Required'?'selected':''}>Action Required</option></select></label><label class="full">Area Manager Note<textarea id="areaNote" rows="5" required placeholder="Enter your review or instruction...">${escapeHtml(report.managerNote)}</textarea></label>`)}`;
  }
  if(kind==='incident-create'){
    title='Log Incident'; description='Create an incident record and assign the initial review owner.'; saveButton.textContent='Create Incident';
    fields=fieldGrid(`<label class="full">Incident Title<input id="areaTitle" required placeholder="Describe the operational incident"></label><label>Branch<select id="areaBranch" required>${branchOptions('BR-008')}</select></label><label>Priority<select id="areaPriority"><option>High</option><option>Medium</option><option>Low</option></select></label><label>Initial Status<select id="areaStatus"><option>Under Investigation</option><option>Action Required</option><option>Monitoring</option></select></label><label>Assigned Owner<input id="areaOwner" required placeholder="Name or responsible team"></label><label class="full">Incident Details<textarea id="areaNote" rows="5" required placeholder="Record what happened and the immediate controls taken..."></textarea></label>`);
  }
  if(kind==='incident-review'){
    const item=incidents.find(incident=>incident.id===id); title=item.title; description=`${item.id} • ${item.branch} • Reported ${item.reported}`; saveButton.textContent='Save Review';
    const storeSummary=item.fromStoreManager?`<div class="area-detail-summary"><div class="wide"><span>Store Manager's Incident Details</span><strong>${escapeHtml(item.storeDetails||'Not available')}</strong></div></div>`:'';
    fields=`${storeSummary}${fieldGrid(`<label>Priority<select id="areaPriority"><option ${item.priority==='High'?'selected':''}>High</option><option ${item.priority==='Medium'?'selected':''}>Medium</option><option ${item.priority==='Low'?'selected':''}>Low</option></select></label><label>Status<select id="areaStatus"><option ${item.status==='Under Investigation'?'selected':''}>Under Investigation</option><option ${item.status==='Action Required'?'selected':''}>Action Required</option><option ${item.status==='Monitoring'?'selected':''}>Monitoring</option><option ${item.status==='Resolved'?'selected':''}>Resolved</option></select></label><label class="full">Corrective Action Owner<input id="areaOwner" value="${escapeHtml(item.owner)}" required></label><label class="full">Area Manager Note<textarea id="areaNote" rows="5" required placeholder="Enter your review, instruction, or closure basis...">${escapeHtml(item.note)}</textarea></label>`)}`;
  }
  if(kind==='action-create'||kind==='action-edit'){
    const item=kind==='action-edit'?correctiveActions.find(action=>action.id===id):{title:'',branch:'BR-008',owner:'',due:reportDate,progress:0,status:'In Progress',note:''};
    const selectedBranch=branches.find(branch=>branch.name===item.branch)?.id||item.branch;
    title=kind==='action-create'?'Create Corrective Action':item.title; description=kind==='action-create'?'Assign an accountable owner, due date, and expected corrective outcome.':`${item.id} • Update ownership and completion progress.`; saveButton.textContent=kind==='action-create'?'Create Action':'Save Action';
    fields=fieldGrid(`<label class="full">Corrective Action<input id="areaTitle" value="${escapeHtml(item.title)}" required placeholder="Describe the required corrective action"></label><label>Branch<select id="areaBranch" required>${branchOptions(selectedBranch)}</select></label><label>Owner<input id="areaOwner" value="${escapeHtml(item.owner)}" required></label><label>Due Date<input id="areaDue" type="date" value="${item.due}" required></label><label>Progress<input id="areaProgress" type="number" min="0" max="100" value="${item.progress}" required></label><label>Status<select id="areaStatus"><option ${item.status==='In Progress'?'selected':''}>In Progress</option><option ${item.status==='Monitoring'?'selected':''}>Monitoring</option><option ${item.status==='Overdue'?'selected':''}>Overdue</option><option ${item.status==='Completed'?'selected':''}>Completed</option></select></label><label class="full">Follow-up Note<textarea id="areaNote" rows="4" placeholder="Add evidence requirements or follow-up guidance...">${escapeHtml(item.note)}</textarea></label>`);
  }
  if(kind==='performance-period'){
    title='Performance Period'; description='Select the reporting month used by the performance dashboard.'; saveButton.textContent='Apply Period';
    fields=fieldGrid(`<label>Reporting Month<input id="areaPeriod" type="month" value="${performancePeriod}" required></label>`);
  }
  if(kind==='performance-compare'){
    title='Branch Performance Comparison'; description=`Composite operational indicators for ${formatMonth(performancePeriod)}.`; saveButton.textContent='Done'; cancelButton.hidden=true;
    const rows=[...performanceForPeriod()].sort((left,right)=>right.score-left.score);
    fields=rows.length?`<div class="area-comparison">${rows.map(item=>`<article><div><strong>${escapeHtml(item.branch)}</strong><span>${escapeHtml(item.trend)}</span></div><b>${item.score}%</b><div class="area-comparison-bar"><span style="width:${item.score}%"></span></div></article>`).join('')}</div>`:`<p>No performance scores were recorded for ${formatMonth(performancePeriod)}.</p>`;
  }
  if(kind==='performance-detail'){
    const item=performanceRows.find(row=>row.id===id); title=`${item.branch} Performance`; description=`${formatMonth(performancePeriod)} • ${item.summary}`; saveButton.textContent='Save Coaching Note';
    fields=`<div class="area-detail-summary"><div><span>Composite Score</span><strong>${item.score}%</strong></div><div><span>Reports Submitted</span><strong>${item.reports}</strong></div><div><span>Open Incidents</span><strong>${item.incidents}</strong></div><div><span>Compliance</span><strong>${item.compliance}</strong></div><div class="wide"><span>Trend</span><strong>${escapeHtml(item.trend)}</strong></div></div><label>Coaching / Recognition Note<textarea id="areaNote" rows="5" placeholder="Record the next coaching step or recognition note...">${escapeHtml(item.note)}</textarea></label>`;
  }

  modalEyebrow.textContent=kind.includes('incident')?'RISK & COMPLIANCE':kind.includes('report')?'DAILY OPERATIONS':kind.includes('action')?'IMPROVEMENT TRACKING':kind.includes('performance')?'PERFORMANCE ANALYTICS':kind.includes('branch')?'BRANCH NETWORK':'AREA OPERATIONS';
  modalTitle.textContent=title;
  modalDescription.textContent=description;
  modalFields.innerHTML=fields;
  const sampleSource={'branch-detail':branches,'report-review':dailyReports,'incident-review':incidents,'action-edit':correctiveActions,'performance-detail':performanceRows}[kind];
  if(sampleSource?.find(record=>record.id===id)?._sample){
    saveButton.disabled=true;
    modalFields.querySelectorAll('input,select,textarea').forEach(control=>control.disabled=true);
  }
  modal.classList.add('open');
  modal.setAttribute('aria-hidden','false');
  initIcons();
  window.setTimeout(()=>modalFields.querySelector('input:not([disabled]), select, textarea')?.focus(),0);
}

function closeDialog(){
  if(saving) return; // keep the draft and the pending save visible until it settles
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden','true');
  activeWorkflow=null;
  if(lastFocused && document.contains(lastFocused)) lastFocused.focus();
  lastFocused=null;
}
// Keeps Tab/Shift+Tab cycling inside the open modal instead of escaping to the sidebar.
modal.addEventListener('keydown',event=>{
  if(event.key!=='Tab'||!modal.classList.contains('open')) return;
  const focusables=[...modal.querySelectorAll('button, input, select, textarea, [tabindex]')].filter(element=>!element.disabled&&element.offsetParent!==null);
  if(!focusables.length) return;
  const first=focusables[0], last=focusables[focusables.length-1];
  if(event.shiftKey && document.activeElement===first){ event.preventDefault(); last.focus(); }
  else if(!event.shiftKey && document.activeElement===last){ event.preventDefault(); first.focus(); }
});
function value(id){ return document.getElementById(id)?.value.trim()||''; }
function validateDialog(){
  const invalid=[...modalFields.querySelectorAll('[required]')].find(field=>!field.checkValidity());
  if(invalid){ invalid.reportValidity(); invalid.focus(); return false; }
  return true;
}
function recordActivity(title,description,tone='green'){
  // The activity feed is secondary: a failed log must not fail the main save.
  return logActivity('areaActivity',session,{title,description,tone}).catch(error=>console.error('Could not log activity:',error));
}
function selectedBranch(){
  const branch=branches.find(item=>item.id===value('areaBranch'));
  if(!branch) throw new ValidationError('Select one of your assigned branches.');
  if(branch._sample) throw new ValidationError('Sample branches are read-only. Select a saved branch.');
  return branch;
}
function findRecord(records,id,label){
  const record=records.find(item=>item.id===id);
  if(!record) throw new ValidationError(`${label} ${id} no longer exists. Refresh and try again.`);
  if(record._sample) throw new ValidationError('Sample records are read-only. Create a new record to save to Firestore.');
  return record;
}
function actionFields(){
  return {
    title:requiredText(value('areaTitle'),'Corrective action',160),
    branch:selectedBranch().name,
    owner:requiredText(value('areaOwner'),'Owner',80),
    due:isoDate(value('areaDue'),'Due date'),
    progress:wholeNumber(value('areaProgress'),'Progress',0,100),
    status:oneOf(value('areaStatus'),ACTION_STATUSES,'Status'),
    note:optionalText(value('areaNote'),'Follow-up note')
  };
}

/** Validates the open dialog and writes it to Firestore. Returns the success message. */
async function persistWorkflow(kind,id){
  if(kind==='branch-note'){
    const branch=selectedBranch(); const note=requiredText(value('areaNote'),'Area Manager note',1000);
    await saveRecord('areaBranches',branch.id,{note},session);
    recordActivity('Branch note added',`${branch.name}: ${note}`);
    return 'Branch note saved successfully.';
  }
  if(kind==='branch-detail'){
    const branch=findRecord(branches,id,'Branch');
    const update={
      name:requiredText(value('areaBranchName'),'Branch name',120),
      region:requiredText(value('areaBranchRegion'),'Region',120),
      manager:requiredText(value('areaBranchManager'),'Branch manager',80),
      report:requiredText(value('areaBranchReport'),'Daily report',80),
      score:wholeNumber(value('areaBranchScore'),'Performance score',0,100),
      status:oneOf(value('areaBranchStatus'),['Strong','Good','Needs Attention'],'Status'),
      note:optionalText(value('areaNote'),'Area Manager note')
    };
    await saveRecord('areaBranches',branch.id,update,session);
    recordActivity('Branch details updated',`${update.name} details were updated.`);
    return 'Branch details updated successfully.';
  }
  if(kind==='report-review'){
    const report=findRecord(dailyReports,id,'Daily report');
    const status=oneOf(value('areaStatus'),REPORT_STATUSES,'Review status');
    const managerNote=requiredText(value('areaNote'),'Area Manager note',1000);
    await saveRecord('areaDailyReports',report.id,{status,managerNote},session);
    recordActivity('Daily report reviewed',`${report.branch} was marked ${status}.`,status==='Action Required'?'red':'green');
    return 'Daily report review saved successfully.';
  }
  if(kind==='incident-create'){
    const incident={
      title:requiredText(value('areaTitle'),'Incident title',160),
      branch:selectedBranch().name,
      reported:formatWhen({toDate:()=>new Date()}),
      priority:oneOf(value('areaPriority'),PRIORITIES,'Priority'),
      status:oneOf(value('areaStatus'),NEW_INCIDENT_STATUSES,'Initial status'),
      owner:requiredText(value('areaOwner'),'Assigned owner',80),
      note:requiredText(value('areaNote'),'Incident details',1000)
    };
    const newId=await createWithSequence('areaIncidents',{counter:'areaIncidents',start:highestNumber(incidents,/^INC-2026-(\d+)$/)+1,format:n=>`INC-2026-${String(n).padStart(4,'0')}`},incident,session);
    recordActivity('New incident logged',`${incident.title} — ${incident.branch}.`,'red');
    return `${newId} created successfully.`;
  }
  if(kind==='incident-review'){
    const incident=findRecord(incidents,id,'Incident');
    const update={
      priority:oneOf(value('areaPriority'),PRIORITIES,'Priority'),
      status:oneOf(value('areaStatus'),INCIDENT_STATUSES,'Status'),
      owner:requiredText(value('areaOwner'),'Corrective action owner',80),
      note:requiredText(value('areaNote'),'Area Manager note',1000)
    };
    await saveRecord('areaIncidents',incident.id,update,session);
    recordActivity('Incident review updated',`${incident.id} was marked ${update.status}.`,update.status==='Resolved'?'green':'yellow');
    return 'Incident review saved successfully.';
  }
  if(kind==='action-create'){
    const action=actionFields();
    const newId=await createWithSequence('areaCorrectiveActions',{counter:'areaCorrectiveActions',start:highestNumber(correctiveActions,/^CA-2026-(\d+)$/)+1,format:n=>`CA-2026-${String(n).padStart(3,'0')}`},action,session);
    recordActivity('Corrective action created',`${newId} assigned to ${action.owner}.`,'yellow');
    return `${newId} created successfully.`;
  }
  if(kind==='action-edit'){
    const existing=findRecord(correctiveActions,id,'Corrective action'); const action=actionFields();
    await saveRecord('areaCorrectiveActions',existing.id,action,session);
    recordActivity('Corrective action updated',`${existing.id} is ${action.progress}% complete.`,action.status==='Completed'?'green':'yellow');
    return 'Corrective action updated successfully.';
  }
  if(kind==='performance-detail'){
    const item=findRecord(performanceRows,id,'Performance record'); const note=optionalText(value('areaNote'),'Coaching note');
    await saveRecord('areaPerformance',item.id,{note},session);
    recordActivity('Performance note saved',`${item.branch} received a coaching or recognition note.`);
    return 'Performance note saved successfully.';
  }
  throw new ValidationError('This action cannot be saved.');
}

function setBusy(button,busy,label='Saving…'){
  if(!button) return;
  if(busy){ button.dataset.label=button.textContent; button.textContent=label; }
  else if(button.dataset.label){ button.textContent=button.dataset.label; }
  button.disabled=busy;
}
function ensureConnected(){
  if(session && dataReady()) return true;
  showToast(session ? 'Still loading Area Manager records. Try again in a moment.' : 'Loading records. Try again in a moment.');
  return false;
}

let saving=false;
async function saveDialog(){
  if(!activeWorkflow||!validateDialog()||saving) return;
  const {kind,id}=activeWorkflow;
  if(['activity-history','performance-compare'].includes(kind)){ closeDialog(); return; }
  // Reporting date and period only change what is displayed, so they stay local.
  if(kind==='report-date'){ reportDate=value('areaReportDate'); recomputeMergedViews(); closeDialog(); renderSection(currentSection); updateBadges(); showToast(`Showing reports for ${formatDate(reportDate)}.`); return; }
  if(kind==='performance-period'){ performancePeriod=value('areaPeriod'); closeDialog(); renderSection(currentSection); showToast(`Performance period changed to ${formatMonth(performancePeriod)}.`); return; }
  if(!ensureConnected()) return;

  saving=true;
  setBusy(saveButton,true);
  try{
    const message=await persistWorkflow(kind,id);
    saving=false;
    closeDialog();
    showToast(message);
    const notifySection={'branch-note':'branches','branch-detail':'branches','report-review':'reports','incident-create':'incidents','incident-review':'incidents','action-create':'actions','action-edit':'actions'}[kind];
    if(typeof window!=='undefined'&&window.B2BNotify)window.B2BNotify({title:message,icon:'clipboard-check',section:notifySection});
  }catch(error){
    if(!(error instanceof ValidationError)) console.error(`Could not save ${kind}:`,error);
    // The dialog stays open with the entered values intact so a failed save can be retried.
    const described=describeError(error,'save this update');
    modalError.textContent=described;
    showToast(described,'error');
  }finally{
    saving=false;
    setBusy(saveButton,false);
  }
}

async function sendReminder(button){
  if(!ensureConnected()||button.disabled) return;
  const report=dailyReports.find(item=>item.id===button.dataset.id);
  if(!report) return;
  if(report._sample){ showToast('Sample reports are read-only.','error'); return; }
  setBusy(button,true,'Sending…');
  try{
    await saveRecord('areaDailyReports',report.id,{reminderSent:true},session);
    recordActivity('Report reminder sent',`${report.branch} was reminded to submit ${report.id}.`,'yellow');
    showToast(`Reminder sent to ${report.branch}.`);
    if(typeof window!=='undefined'&&window.B2BNotify)window.B2BNotify({title:`Reminder sent to ${report.branch}.`,icon:'file-clock',section:'reports'});
  }catch(error){
    console.error('Could not record reminder:',error);
    showToast(describeError(error,'send this reminder'),'error');
    setBusy(button,false);
  }
}

let savingSettings=false;
async function saveSettingsSection(button){
  if(!ensureConnected()||savingSettings) return;
  savingSettings=true;
  setBusy(button,true);
  try{
    const settings=readSettingsForm(pageContent);
    await saveSettings(session,settings);
    savedSettings=settings;
    showToast('Settings saved.');
  }catch(error){
    if(!(error instanceof ValidationError)) console.error('Could not save settings:',error);
    // Keep the typed values on screen so a failed save can be corrected and retried.
    showToast(describeError(error,'save your settings'),'error');
  }finally{
    savingSettings=false;
    setBusy(button,false);
  }
}

document.getElementById('menuBtn').addEventListener('click',()=>sidebar.classList.toggle('open'));
document.querySelectorAll('.nav-item[data-section]').forEach(item=>item.addEventListener('click',()=>{
  sidebar.classList.remove('open');
  renderSection(item.dataset.section);
}));

document.addEventListener('click',event=>{
  const opener=event.target.closest('[data-open-section]');
  if(opener){ document.querySelector(`.nav-item[data-section="${opener.dataset.openSection}"]`)?.click(); return; }
  const action=event.target.closest('[data-area-action]');
  if(action){
    if(action.dataset.areaAction==='send-reminder'){ sendReminder(action); return; }
    openDialog(action.dataset.areaAction,action.dataset.id); return;
  }
  const settingsButton=event.target.closest('.save-settings');
  if(settingsButton) saveSettingsSection(settingsButton);
});

document.getElementById('closeModal').addEventListener('click',closeDialog);
cancelButton.addEventListener('click',closeDialog);
saveButton.addEventListener('click',saveDialog);
modal.addEventListener('click',event=>{ if(event.target===modal && !saving) closeDialog(); });
document.addEventListener('keydown',event=>{ if(event.key==='Escape'&&modal.classList.contains('open')&&!saving) closeDialog(); });
document.getElementById('globalSearch').addEventListener('input',event=>applySearch(event.target.value));
// Fallback only: once requireRole() resolves, role-backend.js handles logout and also ends the Firebase session.
document.getElementById('logoutBtn').addEventListener('click',()=>{ localStorage.removeItem('loggedInUser'); localStorage.removeItem('b2bUserRole'); localStorage.removeItem('b2bUserName'); window.location.href='index.html'; });
renderSection('overview',{scroll:false});
updateBadges();

// A site application counts as a live branch once every department has approved it.
// Business Development's workflow never writes a single top-level "Approved" field --
// the only real signal is all four workflowStatus entries reading 'Approved'.
const APPROVAL_DEPTS=['legal','engineering','finance','operations'];
const isFullyApprovedSite=app=>APPROVAL_DEPTS.every(dept=>app.workflowStatus?.[dept]==='Approved');

/** Creates areaBranches/{id} the first time a site clears full approval. Leaves an
 * already-synced branch untouched so an Area Manager's edits are never overwritten. */
async function ensureBranchFromApprovedSite(app){
  const ref=doc(db,'areaBranches',app.id);
  try{
    const created=await runTransaction(db,async transaction=>{
      const existing=await transaction.get(ref);
      if(existing.exists()) return false;
      transaction.set(ref,{
        id:app.id,
        name:app.siteName||app.location||app.id,
        region:app.municipality||app.province||'',
        manager:'Unassigned',
        report:'Pending',
        score:0,
        status:'Needs Attention',
        note:`Synced automatically from approved site application ${app.id}. Add the branch manager and performance details.`,
        order:-Date.now(),
        createdAt:serverTimestamp(),
        createdBy:session.email,
        updatedAt:serverTimestamp(),
        updatedBy:session.email
      });
      return true;
    });
    if(created) recordActivity('New branch added',`${app.siteName||app.location||app.id} was added after clearing full department approval.`,'green');
  }catch(error){
    console.error(`Could not sync branch for approved site ${app.id}:`,error);
  }
}
function watchApprovedSites(){
  watchCollection('siteApplications',[],records=>{
    siteApplications.splice(0,siteApplications.length,...records);
    siteApplicationsState='loaded';
    siteApplicationsError='';
    records.filter(isFullyApprovedSite).forEach(ensureBranchFromApprovedSite);
    if(currentSection==='branches') rerender();
  },error=>{
    siteApplicationsState='error';
    siteApplicationsError=describeError(error,'load site applications');
    console.error('Could not watch site applications for branch sync:',error);
    if(currentSection==='branches') rerender();
  });
}

async function connectBackend(){
  session=await requireRole('Area Manager');
  watchApprovedSites(); // sync areaBranches/{id} the moment a site clears full department approval
  if(currentSection!=='settings') rerender(); // greeting and profile use the signed-in name
  loadSettings(session).then(settings=>{ savedSettings=settings; if(currentSection==='settings') rerender(); })
    .catch(error=>console.error('Could not load settings:',error));

  let lastToast=0;
  const toastError=message=>{
    if(Date.now()-lastToast>3000){ lastToast=Date.now(); showToast(message,'error'); }
  };
  const MERGED_SOURCE=new Set(['areaDailyReports','areaIncidents']);
  Object.entries(STORES).forEach(([name,store])=>{
    // No seed records are passed here: Firestore is never auto-seeded by this dashboard.
    watchCollection(name,[],records=>{
      const incoming=DEMO_FILTERED.has(name)?records.filter(record=>!isDemoFixture(record,store.seed)):records;
      store.records.splice(0,store.records.length,...mergeAreaSamples(name,incoming));
      loadState[name]='loaded';
      delete loadErrors[name];
      if(MERGED_SOURCE.has(name)) recomputeMergedViews();
      updateBadges();
      // Settings may hold unsaved typing, so it is not redrawn.
      if(currentSection!=='settings') rerender();
    },error=>{
      console.error(`Firestore ${name} listener failed:`,error);
      loadState[name]='error';
      loadErrors[name]=describeError(error,'load Area Manager records');
      updateBadges();
      if(currentSection!=='settings') rerender();
      toastError(loadErrors[name]);
    });
  });

  // Read-only mirrors of Store Manager's real submissions -- Store Manager
  // remains the only writer. firestore.rules already allows isAreaManager()
  // to read these; this dashboard only ever displays branches in its own
  // `branches` roster, never every branch in the collection.
  ['storeDailyReports','storeIncidents'].forEach(name=>{
    loadState[name]='pending';
    watchCollection(name,[],records=>{
      (name==='storeDailyReports'?rawStoreDailyReports:rawStoreIncidents).splice(0,Infinity,...records);
      loadState[name]='loaded';
      delete loadErrors[name];
      recomputeMergedViews();
      updateBadges();
      if(currentSection!=='settings') rerender();
    },error=>{
      console.error(`Firestore ${name} listener failed:`,error);
      loadState[name]='error';
      loadErrors[name]=describeError(error,`load Store Manager's ${name==='storeDailyReports'?'daily reports':'incidents'}`);
      updateBadges();
      if(currentSection!=='settings') rerender();
    });
  });
}

connectBackend().catch(error=>{
  console.error('Could not connect the Area Manager dashboard to Firebase:',error);
  Object.keys(loadState).forEach(name=>{ loadState[name]='error'; });
  loadErrors.connection='Could not connect to Firebase. Changes will not be saved.';
  updateBadges();
  rerender();
  showToast(loadErrors.connection,'error');
});

// Safety net: if the auth check never settles (e.g. no network before Firebase's
// persisted session rehydrates), stop hiding the page behind a permanently blank shell.
window.setTimeout(()=>{
  if(document.documentElement.classList.contains('auth-pending')){
    document.documentElement.classList.remove('auth-pending');
    showToast('Could not verify your session. Reload the page to try again.','error');
  }
},9000);
