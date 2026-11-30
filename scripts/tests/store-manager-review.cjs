const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

/** Slices the pure report-model section out of store-manager.js, stubbing
 * just enough module state to exercise withinPeriod/buildStoreReport without
 * pulling in Firebase or the DOM. */
function reportModel({issues = [], incidents = [], operationalLog = [], readinessItems = [], tasks = [], clearance, dailyReport, loaded = true} = {}) {
  const source = fs.readFileSync('src/js/store-manager.js', 'utf8');
  const start = source.indexOf('/* ---------- Report model:');
  const end = source.indexOf('/* ---------- Modal ---------- */');
  const context = {
    ValidationError: class ValidationError extends Error {},
    myBranch: {branchId: 'BR-001', branchName: 'Pulilan, Bulacan', stage: 'pre-launch'},
    issues, incidents, operationalLog, readinessItems, tasks,
    openIssues: () => issues.filter(i => i.status !== 'Resolved'),
    readinessPercent: () => { const total = readinessItems.length; return total ? Math.round(readinessItems.filter(i => i.status === 'Complete').length / total * 100) : 0; },
    clearance: () => clearance || {status: 'Conditional Clearance'},
    dailyReport: () => dailyReport || {id: ''},
    loaded: () => loaded
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end), context);
  return context.buildStoreReport;
}

test('Branch Operations Summary and Incident & Compliance Register filter by the correct date field, inclusively', () => {
  const operationalLog = [
    {date: '2026-10-31', time: '07:00', activity: 'before', status: 'Complete', evidence: 'EV-1'},
    {date: '2026-11-01', time: '08:00', activity: 'start', status: 'Complete', evidence: 'EV-2'},
    {date: '2026-11-30', time: '09:00', activity: 'end', status: 'Normal', evidence: 'EV-3'},
    {date: '2026-12-01', time: '10:00', activity: 'after', status: 'Normal', evidence: 'EV-4'}
  ];
  const issues = [{id: 'ISS-001', title: 'Issue in range', category: 'Systems', owner: 'IT', priority: 'High', status: 'Open', reported: '2026-11-15 09:00', details: 'x'}];
  const incidents = [{id: 'INC-2026-0001', title: 'Incident in range', category: 'Equipment', owner: 'Tech', priority: 'Medium', status: 'Resolved', reported: '2026-11-20 10:00', details: 'y'}];
  const buildStoreReport = reportModel({operationalLog, issues, incidents});

  const operations = buildStoreReport('operations', '2026-11-01', '2026-11-30');
  assert.deepEqual(Array.from(operations.rows, r => r[2]), ['start', 'end']);
  assert.equal(operations.dateField, 'Operational log date');

  const incidentReport = buildStoreReport('incident', '2026-11-01', '2026-11-30');
  // Newest reported date first.
  assert.deepEqual(Array.from(incidentReport.rows, r => r[0]), ['INC-2026-0001', 'ISS-001']);
  assert.equal(incidentReport.summary.find(([label]) => label === 'Unresolved')[1], '1');

  assert.throws(() => buildStoreReport('operations', '2026-12-01', '2026-11-01'), /on or after/);
  assert.throws(() => buildStoreReport('unknown-type', '', ''), /Unknown report type/);
});

test('Branch report summary says "Not available" instead of a fabricated statistic while records are still loading', () => {
  const buildStoreReport = reportModel({loaded: false});
  const operations = buildStoreReport('operations', '', '');
  assert.equal(operations.summary.find(([label]) => label === 'Launch Readiness')[1], 'Not available');
  assert.equal(operations.summary.find(([label]) => label === 'Opening Clearance Status')[1], 'Not available');
});

test('Undated records remain in an all-dates export and are excluded from dated ranges', () => {
  const incidents = [{id:'INC-1',title:'Undated legacy record',category:'Operations',owner:'Store',priority:'Low',status:'Reported',details:''}];
  const buildStoreReport = reportModel({incidents});
  assert.equal(buildStoreReport('incident','','').rows.length, 1);
  assert.equal(buildStoreReport('incident','2026-11-01','2026-11-30').rows.length, 0);
});

test('Store Manager CSV export escapes quotes and neutralizes spreadsheet formulas', () => {
  const source = fs.readFileSync('src/js/store-manager-report.js', 'utf8');
  const start = source.indexOf('const csvCell');
  const end = source.indexOf('};', start) + 2;
  // vm.runInContext only attaches `var`/function bindings to the context
  // object, not `const` -- swap the keyword so the slice is inspectable.
  const snippet = source.slice(start, end).replace('const csvCell', 'var csvCell');
  const context = {};
  vm.createContext(context);
  vm.runInContext(snippet, context);
  assert.equal(context.csvCell(' =HYPERLINK("x")'), '"\' =HYPERLINK(""x"")"');
  assert.equal(context.csvCell('A,"B"'), '"A,""B"""');
  assert.equal(context.csvCell(-5), '"-5"');
  assert.equal(context.csvCell(undefined), '"Not available"');
});

test('Incident status vocabulary distinguishes reported, acknowledged, and resolved states', () => {
  const source = fs.readFileSync('src/js/store-manager.js', 'utf8');
  const incidentFields = source.slice(source.indexOf("if(type==='incident') return"), source.indexOf("if(type==='daily-report')"));
  assert.match(incidentFields, />Reported<\/option>/);
  assert.match(incidentFields, />Acknowledged<\/option>/);
  assert.match(incidentFields, />Resolved<\/option>/);
});

test('Store Manager no longer auto-seeds Firestore on an empty collection', () => {
  const source = fs.readFileSync('src/js/store-manager.js', 'utf8');
  assert.doesNotMatch(source, /readinessSeed|tasksSeed|issuesSeed|incidentsSeed|clearanceSeed|correctiveActionSeed|dailyReportSeed|operationalLogSeed/);
  assert.doesNotMatch(source, /seededFor/);
  const legacyBackend = fs.readFileSync('src/js/store-manager-backend.js', 'utf8');
  assert.doesNotMatch(legacyBackend, /seedReadinessIfEmpty|seedTasksIfEmpty|seedIssuesIfEmpty|seedPostLaunchSamplesIfEmpty|SAMPLE_READINESS|SAMPLE_TASKS/);
});

test('Store Manager reads Supply Chain\'s real deliveries/launch confirmation for its own branch, never another branch, and never fabricates a confirmation', () => {
  const source = fs.readFileSync('src/js/store-manager.js', 'utf8');
  const dataStart = source.indexOf("// Read-only view of Supply Chain's real delivery");
  const dataEnd = source.indexOf('/* ---------- Honest load state');
  const panelStart = source.indexOf('function supplyReadinessPanel(){');
  const panelEnd = source.indexOf('function readinessTemplate(){');
  // let/const top-level bindings inside a vm script aren't visible as
  // context properties, so expose a setter closure plus the function
  // declarations this test needs onto `this` from inside the same script.
  const exposed = source.slice(dataStart, dataEnd) + source.slice(panelStart, panelEnd) + `
    this.supplyLoadState = supplyLoadState;
    this.supplyDeliveriesForBranch = supplyDeliveriesForBranch;
    this.supplyLaunchConfirmationForBranch = supplyLaunchConfirmationForBranch;
    this.supplyReadinessPanel = supplyReadinessPanel;
    this.setSupplyData = (deliveries, confirmations) => { rawSupplyDeliveries = deliveries; rawSupplyLaunchConfirmations = confirmations; };
  `;
  const context = {
    myBranch: {branchId: 'BR-001', branchName: 'Pulilan, Bulacan'},
    icon: name => `<i data-lucide="${name}"></i>`,
    escapeStoreHtml: value => String(value ?? ''),
    statusClass: () => 'strong',
    formatWhen: () => '2026-12-01'
  };
  vm.createContext(context);
  vm.runInContext(exposed, context);

  // Nothing loaded yet: honest loading state, no confirmation fabricated.
  assert.equal(context.supplyDeliveriesForBranch().length, 0);
  assert.equal(context.supplyLaunchConfirmationForBranch(), null);
  assert.match(context.supplyReadinessPanel(), /Loading…/);

  context.setSupplyData(
    [
      {item:'POS Terminals', branch:'Pulilan, Bulacan', supplier:'TechPro Systems', expected:4, received:2, status:'Incomplete'},
      {item:'Kitchen Equipment', branch:'Mexico, Pampanga', supplier:'Other Supplier', expected:1, received:1, status:'Received'}
    ],
    [{branch:'Pulilan, Bulacan', readiness:94, confirmedByName:'Carlos Ibarra', updatedAt:{}}]
  );
  context.supplyLoadState.deliveries = true;
  context.supplyLoadState.launch = true;

  const forBranch = context.supplyDeliveriesForBranch();
  assert.equal(forBranch.length, 1, 'only this branch\'s own deliveries are shown, never another branch\'s');
  assert.equal(forBranch[0].item, 'POS Terminals');
  assert.equal(context.supplyLaunchConfirmationForBranch().confirmedByName, 'Carlos Ibarra');

  const panel = context.supplyReadinessPanel();
  assert.match(panel, /POS Terminals/);
  assert.doesNotMatch(panel, /Kitchen Equipment/, 'another branch\'s delivery must never leak into this panel');
  assert.match(panel, /Carlos Ibarra/);

  // A branch Supply Chain has no records for at all gets an honest empty
  // state, never an invented delivery or confirmation.
  context.myBranch = {branchId: 'BR-008', branchName: 'Paombong, Bulacan'};
  const untracked = context.supplyReadinessPanel();
  assert.match(untracked, /no delivery records for this branch yet/);
  assert.doesNotMatch(untracked, /Carlos Ibarra/);
});

test('Only unchanged, explicitly seeded Store Manager fixtures are omitted', () => {
  const source = fs.readFileSync('src/js/store-manager-provenance.js', 'utf8')
    .replace('export function isUnchangedStoreFixture', 'function isUnchangedStoreFixture') + '\nglobalThis.isUnchangedStoreFixture = isUnchangedStoreFixture;';
  const context = {};
  vm.createContext(context);
  vm.runInContext(source, context);
  const fixture = {
    id:'RDY-001', order:1, requirement:'Equipment installation', category:'Equipment',
    owner:'Technical Team', mandatory:true, evidence:'Installation report', status:'Complete',
    remarks:'All major equipment installed and tested.', branchId:'BR-001',
    seededAt:{seconds:1}, updatedAt:{seconds:1}, updatedBy:'ruth.reyes@5joys.com'
  };
  assert.equal(context.isUnchangedStoreFixture('storeReadiness', fixture), true);
  assert.equal(context.isUnchangedStoreFixture('storeReadiness', {...fixture, status:'In Progress'}), false);
  assert.equal(context.isUnchangedStoreFixture('storeReadiness', {...fixture, branchId:'BR-006'}), false);
  assert.equal(context.isUnchangedStoreFixture('storeReadiness', {...fixture, seededAt:undefined}), false);
});
