const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const AREA_JS = fs.readFileSync('src/js/area-manager.js', 'utf8');
const REPORT_JS = fs.readFileSync('src/js/area-manager-report.js', 'utf8');
const HTML = fs.readFileSync('src/area-manager.html', 'utf8');

function slice(source, start, end) {
  const from = source.indexOf(start);
  if (from === -1) throw new Error(`marker not found: ${start}`);
  const to = end ? source.indexOf(end, from) : source.length;
  if (end && to === -1) throw new Error(`marker not found: ${end}`);
  return source.slice(from, to === -1 ? undefined : to);
}

function reportApi(areaManagerData) {
  const context = {window: {areaManagerData, areaManagerState: {session: {name: 'Bea Hernandez'}}}, Intl, Date, JSON, crypto: {getRandomValues: arr => arr}};
  vm.createContext(context);
  const body = REPORT_JS.slice(REPORT_JS.indexOf('(() => {') + '(() => {'.length, REPORT_JS.indexOf("let busy"));
  const api = vm.runInContext(`(function(){${body} return {operationsSummary, visitRegister, buildModel, cell, escape};})()`, context);
  return api;
}

test('Area Manager merges Store Manager\'s real reports/incidents for assigned branches, overlaid with its own review, and keeps its own standalone record for an unconnected branch', () => {
  const branches = [{id:'BR-001', name:'Pulilan, Bulacan'}, {id:'BR-008', name:'Paombong, Bulacan'}];
  const reportDate = '2026-12-01';
  const dailyReports = [];
  const incidents = [];
  const rawAreaDailyReports = [
    // Area's own review overlay for a real Store report (keyed by the real id).
    {id:'DOR-BR-001-20261201', status:'Reviewed', managerNote:'Looks fine, acknowledged.'},
    // Area's own standalone legacy record for a branch with no Store Manager account.
    {id:'DR-LEGACY-008', date:reportDate, branch:'Paombong, Bulacan', sales:'On target', operations:'No issues', note:'Store note.', status:'For Review', managerNote:''}
  ];
  const rawStoreDailyReports = [
    {id:'DOR-BR-001-20261201', branchId:'BR-001', reportingDate:reportDate, submissionTime:'08:40', salesStatus:'On Target', salesSummary:'₱96,200.00', checklistComplete:'Yes', managerNote:'Normal day.'}
  ];
  const rawAreaIncidents = [];
  const rawStoreIncidents = [
    {id:'INC-2026-0001', branchId:'BR-001', title:'POS reboot', reported:'2026-12-01 09:00', priority:'Medium', status:'Reported', owner:'IT Team', details:'Terminal rebooted twice.'}
  ];
  const context = {branches, reportDate, dailyReports, incidents, rawAreaDailyReports, rawStoreDailyReports, rawAreaIncidents, rawStoreIncidents};
  vm.createContext(context);
  const reportDateOfFn = "const reportDateOf = report => report.date || '2026-07-20';";
  const fn = slice(AREA_JS, 'function recomputeMergedViews', '\n\n// Per-collection load status');
  vm.runInContext(reportDateOfFn + fn + ';this.recomputeMergedViews=recomputeMergedViews;', context);
  context.recomputeMergedViews();

  assert.equal(dailyReports.length, 2);
  const pulilan = dailyReports.find(r => r.branchId === 'BR-001');
  assert.equal(pulilan.sales, 'On Target (₱96,200.00)');
  assert.equal(pulilan.status, 'Reviewed'); // Area's own review overlay, not invented
  assert.equal(pulilan.managerNote, 'Looks fine, acknowledged.');
  assert.equal(pulilan.note, 'Normal day.'); // Store Manager's own note, never fabricated
  const paombong = dailyReports.find(r => r.id === 'DR-LEGACY-008');
  assert.equal(paombong.branch, 'Paombong, Bulacan'); // unconnected branch: standalone record preserved untouched

  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].owner, 'IT Team'); // no Area review saved yet -- Store's value carried over
  assert.equal(incidents[0].status, 'Under Investigation'); // Store's "Reported" is not Area's vocabulary; never passed through raw
});

test('isDemoFixture only matches a byte-for-byte unchanged bundled record', () => {
  const context = {JSON};
  vm.createContext(context);
  const fn = slice(AREA_JS, 'function isDemoFixture', '\n\n// Per-collection load status');
  vm.runInContext(fn, context);
  const fixtures = [{id: 'BR-001', name: 'Pulilan, Bulacan', score: 96, status: 'Strong', note: ''}];
  assert.equal(context.isDemoFixture({...fixtures[0], updatedAt: 'anything'}, fixtures), true, 'unchanged fixture plus audit fields is still demo');
  assert.equal(context.isDemoFixture({...fixtures[0], note: 'Visited 2026-11-30, coaching plan issued.'}, fixtures), false, 'an edited record is never treated as demo');
  assert.equal(context.isDemoFixture({id: 'BR-NEW', name: 'New Branch', score: 80, status: 'Good', note: ''}, fixtures), false, 'a genuinely new record is never treated as demo');
});
test('Area Manager merges local samples with live records and keeps samples read-only', () => {
  const context={STORES:{areaBranches:{seed:[{id:'BUNDLED',name:'Bundled'}]}},demoRows:()=>[{id:'SAMPLE',name:'Generated'},{id:'LIVE',name:'Shadowed'}],structuredClone,todayISO:()=> '2026-12-01',ValidationError:class extends Error {}};
  vm.createContext(context);
  vm.runInContext(slice(AREA_JS,'function mergeAreaSamples','\n// The branch roster'),context);
  const rows=context.mergeAreaSamples('areaBranches',[{id:'LIVE',name:'Firestore'}]);
  assert.deepEqual(Array.from(rows,row=>row.id),['LIVE','BUNDLED','SAMPLE']);
  assert.equal(rows[0]._sample,undefined);
  assert.equal(rows[1]._sample,true);
  assert.equal(rows[2]._sample,true);
  const guard=vm.runInContext(`(function(records,id){${slice(AREA_JS,'function findRecord','\nfunction actionFields')}return findRecord(records,id,'Record')})`,context);
  assert.throws(()=>guard(rows,'SAMPLE'),/read-only/);
  assert.equal(guard(rows,'LIVE').name,'Firestore');
});

test('Area Manager report models period on the correct date field per report type and never invent totals', () => {
  const {operationsSummary, visitRegister, buildModel} = reportApi({
    branches: [
      {id: 'BR-001', name: 'Pulilan, Bulacan', region: 'Bulacan', manager: 'Andrea Cruz'},
      {id: 'BR-008', name: 'Paombong, Bulacan', region: 'Bulacan', manager: 'Marco Lim'}
    ],
    dailyReports: [
      {id: 'DR-1', branch: 'Pulilan, Bulacan', date: '2026-11-05', submitted: '8:40 AM', sales: 'On target', operations: 'No issues', status: 'Reviewed'},
      {id: 'DR-2', branch: 'Pulilan, Bulacan', date: '2026-11-20', submitted: '9:00 AM', sales: 'Above target', operations: 'No issues', status: 'For Review'},
      {id: 'DR-3', branch: 'Paombong, Bulacan', date: '2026-12-01', submitted: 'Pending', sales: '-', operations: '-', status: 'Pending'}
    ],
    incidents: [
      {id: 'INC-1', branch: 'Paombong, Bulacan', priority: 'High', status: 'Under Investigation', owner: 'Marco Lim', note: 'Freezer issue', createdAt: {toDate: () => new Date('2026-11-10T00:00:00Z')}},
      {id: 'INC-2', branch: 'Pulilan, Bulacan', priority: 'Medium', status: 'Resolved', owner: 'Andrea Cruz', note: 'POS', createdAt: {toDate: () => new Date('2026-12-02T00:00:00Z')}}
    ],
    correctiveActions: [
      {id: 'CA-1', branch: 'Paombong, Bulacan', owner: 'Marco Lim', due: '2026-10-18', progress: 40, status: 'Overdue', note: 'Recalibrate sensors'}
    ]
  });

  const ops = operationsSummary('2026-11-01', '2026-11-30');
  assert.deepEqual(Array.from(ops.rows, r => r[0]), ['BR-001', 'BR-001'], 'only daily reports dated inside November are included, by branch');
  assert.equal(Object.fromEntries(ops.summary)['Daily reports in period'], 2);
  assert.equal(ops.dateField.includes('dailyReports.date'), true, 'the Operations Summary explicitly names its period field');

  const visits = visitRegister('2026-11-01', '2026-11-30');
  assert.deepEqual(Array.from(visits.rows, r => r[0]), ['INC-1'], 'incidents are periodized on their Firestore createdAt date');
  assert.equal(visits.rows.some(r => r[0] === 'CA-1'), false, 'the corrective action due date (2026-10-18) is outside the period, so it is excluded');
  const summary = Object.fromEntries(visits.summary);
  assert.equal(summary['Overdue corrective actions (any period)'], 1, 'unbounded totals are computed from real records, never invented');

  assert.throws(() => buildModel('operations', '2026-12-01', '2026-11-01'), /on or after/);
});

test('Area Manager CSV cells escape markup, quotes, and spreadsheet formulas', () => {
  const {cell, escape} = reportApi({branches: []});
  assert.equal(escape('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(cell(' =HYPERLINK("x")'), '"\' =HYPERLINK(""x"")"');
  assert.equal(cell('A,"B"'), '"A,""B"""');
  assert.equal(cell(null), '"Not available"');
});

test('Dashboard markup carries the accessibility and reporting contract', () => {
  assert.match(HTML, /class="area-skip-link"/);
  assert.match(HTML, /id="reviewModal"[^>]*role="dialog"/);
  assert.match(HTML, /id="toast"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(HTML, /id="modalError"[^>]*role="alert"/);
  assert.match(HTML, /data-section="attention"/);
  assert.match(HTML, /data-section="area-reports"/);
  assert.doesNotMatch(HTML, /report-export\.js/, 'the legacy fabricated-data report module must not be loaded for this persona');
  assert.match(HTML, /area-manager-report\.js/);
  assert.match(HTML, /css\/area-manager\.css/);
});

test('Firestore collections are never auto-seeded from this dashboard', () => {
  assert.match(AREA_JS, /watchCollection\(name,\[\],/, 'the seed argument must be an empty list so no collection is auto-seeded');
  assert.doesNotMatch(AREA_JS, /watchCollection\(name,\s*store\.seed/, 'seed records must never be handed to watchCollection');
});
