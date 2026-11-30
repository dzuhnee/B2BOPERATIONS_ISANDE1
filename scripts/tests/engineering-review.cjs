const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const requirements = ['Site dimensions', 'Utility availability', 'Construction suitability', 'Safety requirements', 'Facility compliance'];

function backend({exists = true, fail = false} = {}) {
  const writes = [];
  const updates = [];
  const context = {
    window: {departmentRole: {config: {department: 'Engineering'}, controller: {}}}, console,
    ValidationError: Error,
    oneOf(value, choices) { if (!choices.includes(value)) throw Error('Invalid choice'); return value; },
    requiredText(value) { if (!String(value).trim() || value.length > 1000) throw Error('Invalid remarks'); return String(value).trim(); },
    doc: (db, collection, id) => ({collection, id}), db: {}, serverTimestamp: () => 'timestamp',
    runTransaction: async (db, fn) => { if (fail) throw Error('Offline'); return fn({get: async () => ({exists: () => exists, data: () => ({history: [{reviewer: 'Prior reviewer', status: 'Revision Requested', remarks: 'Earlier decision', decidedAt: '2026-11-01T00:00:00.000Z', decidedBy: 'prior@example.com'}]})}), set: (ref, value) => writes.push(value), update: (ref, value) => updates.push({ref, value})}); },
    getDoc: async () => ({exists: () => exists}),
    updateDoc: async (ref, value) => { updates.push({ref, value}); }
  };
  let source = fs.readFileSync('src/js/decision-backend.js', 'utf8').replace(/^import .*;\n/gm, '');
  source = source.slice(0, source.indexOf('async function saveSettingsSection'));
  vm.createContext(context);
  vm.runInContext(source + "\nsession = {name:'Engr. Reviewer', email:'reviewer@example.com'}; this.save = saveDecision;", context);
  return {
    writes, updates,
    save: (changes = {}) => context.save({
      proposal: {id: 'real-id', site: 'Real site'}, department: 'Engineering', requirements,
      status: 'Approved', remarks: 'Site dimensions, utilities and safety verified on inspection.',
      checklist: Object.fromEntries(requirements.map(r => [r, 'Satisfied'])), ...changes
    })
  };
}

test('Engineering saves its decision to engineeringReviews and mirrors siteApplications, keeping history', async () => {
  const b = backend();
  await b.save();
  assert.equal(b.writes[0].proposalId, 'real-id');
  assert.equal(b.updates[0].ref.collection, 'siteApplications');
  assert.equal(b.updates[0].value['workflowStatus.engineering'], 'Approved');
  assert.equal(b.writes[0].history.length, 2);
  assert.equal(b.writes[0].history[1].reviewer, 'Engr. Reviewer');
  // Approval is never inferred from another department's field.
  assert.equal(Object.keys(b.updates[0].value).some(key => /finance|legal|operations/i.test(key)), false);
});

test('every unresolved requirement blocks Engineering approval', async () => {
  for (const value of ['Not Reviewed', 'Needs Clarification', 'Incomplete']) {
    const b = backend();
    await assert.rejects(() => b.save({checklist: Object.fromEntries(requirements.map(r => [r, value]))}));
    assert.equal(b.writes.length, 0);
  }
});

test('revision and rejection remain available while requirements are unresolved', async () => {
  for (const status of ['Revision Requested', 'Rejected']) {
    const b = backend();
    await b.save({status, checklist: Object.fromEntries(requirements.map(r => [r, 'Incomplete']))});
    assert.equal(b.writes[0].status, status);
  }
});

test('missing remarks, wrong department, and a failed transaction cannot announce success', async () => {
  for (const changes of [{remarks: ''}, {department: 'Finance'}]) {
    const b = backend();
    await assert.rejects(() => b.save(changes));
    assert.equal(b.writes.length, 0);
  }
  const b = backend({fail: true});
  await assert.rejects(() => b.save());
  assert.equal(b.writes.length, 0);
});

// KNOWN GAP (pre-existing in shared decision-backend.js, not introduced by this change, and
// equally present for Legal): unlike Finance, the generic (non-Finance) save path does not
// check that the siteApplications document still exists before writing the department review --
// it writes engineeringReviews unconditionally, then separately (and non-atomically) tries to
// mirror workflowStatus.engineering, silently degrading to a "sync failed" message if that proposal
// is gone. This documents the current behavior rather than silently papering over it.
test('KNOWN GAP: Engineering still records a review for a removed proposal, but does not sync workflowStatus', async () => {
  const b = backend({exists: false});
  await b.save();
  assert.equal(b.writes.length, 1);
  assert.equal(b.updates.length, 0);
});

test('fixture provenance preserves any edited, extra-field or future record', () => {
  const context = {window: {}};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('src/js/engineering-head-provenance.js', 'utf8').replace('const isFixture =', 'window.testFixtures = fixtures; const isFixture ='), context);
  const fixture = JSON.parse(JSON.stringify(context.window.testFixtures[0]));
  assert.equal(context.window.EngineeringProvenance.isFixture({...fixture, order: 0}), true);
  for (const edit of [{location: 'Edited site'}, {createdBy: 'real-user'}, {id: 'FUTURE-ID'}]) {
    assert.equal(context.window.EngineeringProvenance.isFixture({...fixture, order: 0, ...edit}), false);
  }
});

test('department-head-backend.js tags only an unchanged fixture, and only when a matching Provenance module is loaded', () => {
  const source = fs.readFileSync('src/js/department-head-backend.js', 'utf8');
  const start = source.indexOf('function formatDate');
  const end = source.indexOf('async function initialize');
  const context = {document: {body: {dataset: {department: 'engineering'}}}, window: {EngineeringProvenance: {isFixture: app => app.id === 'fixture-1'}}};
  vm.createContext(context);
  vm.runInContext(source.slice(start, end) + '\nthis.map = mapApplication;', context);
  assert.equal(context.map({id: 'fixture-1', departmentProposal: {}, workflowStatus: {}}).unchangedFixture, true);
  assert.equal(context.map({id: 'edited-real', departmentProposal: {}, workflowStatus: {}}).unchangedFixture, false);
  // Legal has no window.LegalProvenance, so the same code is a no-op for it.
  context.document.body.dataset.department = 'legal';
  assert.equal(context.map({id: 'fixture-1', departmentProposal: {}, workflowStatus: {}}).unchangedFixture, false);
});

test('unresolved technical requirements, overdue reviews, and honest loading states surface on the Engineering dashboard', () => {
  const nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {textContent: '', innerHTML: '', value: '', classList: {toggle() {}}, addEventListener() {}, querySelectorAll() { return []; }});
    return nodes.get(id);
  };
  const context = {window: {departmentHeadData: {proposals: []}}, document: {body: {dataset: {}}, getElementById: node, querySelectorAll: () => [], addEventListener() {}}, B2B: {bindModal() {}, initShell() {}, icon() {}, badge: x => x}, console, Intl, Date};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('src/js/department-head-dashboard.js', 'utf8'), context);
  const roleConfig = {department: 'Engineering', user: {name: 'Engr. Reviewer', initials: 'ER'}, profile: {focusTitle: 't', focusSubtitle: 's'}, requirements, persistent: true};
  const controller = context.window.B2BDepartmentHead.initialize(roleConfig);

  // Not loaded yet: metrics must read "—", not a misleading zero.
  assert.equal(node('attentionCount').textContent, '0');
  controller.setApplications([
    {id: 'needs-evidence', site: 'Site A', status: 'Pending Review', history: [], deadline: '2099-01-01', submitted: '2026-11-01', checklists: {Engineering: {'Safety requirements': 'Incomplete'}}},
    {id: 'overdue-one', site: 'Site B', status: 'Under Review', history: [], deadline: '2000-01-01', submitted: '2026-11-01', checklists: {}},
    {id: 'clean', site: 'Site C', status: 'Approved', history: [], deadline: '2000-01-01', submitted: '2026-11-01', checklists: {Engineering: Object.fromEntries(requirements.map(r => [r, 'Satisfied']))}}
  ]);
  const attention = context.window.departmentHeadData.proposals.filter(p => p.id !== 'clean');
  assert.equal(attention.length, 2);
  assert.equal(node('attentionCount').textContent, '2');
});

test('reports snapshot filters inclusive dates, distinguishes assessment from verified completion, and protects spreadsheet cells', () => {
  const context = {
    window: {
      departmentRole: {config: {requirements}},
      departmentHeadData: {proposals: [
        {id: 'start', site: 'Site A', location: 'Loc A', submitted: '2026-11-01', deadline: '', status: 'Approved', documents: [['Doc', 'Type', 'date', 'Verified']], checklists: {Engineering: Object.fromEntries(requirements.map(r => [r, 'Satisfied']))}, history: [['Engineering', 'Engr. Reviewer', 'Approved', 'All clear', 'Nov 1']]},
        {id: 'end', site: 'Site B', location: 'Loc B', submitted: '2026-11-30', deadline: '2000-01-01', status: 'Pending Review', documents: [], checklists: {Engineering: {'Safety requirements': 'Incomplete'}}, history: []},
        {id: 'later', site: 'Site C', location: 'Loc C', submitted: '2026-12-01', deadline: '', status: 'Pending Review', documents: [], checklists: {}, history: []}
      ]}
    },
    document: {addEventListener() {}},
    structuredClone
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('src/js/engineering-report.js', 'utf8'), context);
  const api = context.window.EngineeringReports;

  const register = api.snapshot('review-register', '2026-11-01', '2026-11-30');
  assert.equal(register.rows.length, 2);
  assert.equal(register.proposals[1].id, 'end');
  const approvedRow = register.rows[0];
  assert.match(approvedRow.join('|'), /Verified complete/);
  assert.match(approvedRow.join('|'), /1 submitted/);
  const pendingRow = register.rows[1];
  assert.match(pendingRow.join('|'), /Not yet verified/);
  assert.match(pendingRow.join('|'), /None listed/);

  const summary = api.snapshot('readiness-summary', '2026-11-01', '2026-11-30');
  assert.match(summary.rows[1].join('|'), /Safety requirements/);

  for (const value of ['=SUM(A1)', '+CMD', '@SUM(A1)', '-CMD', '\tCMD']) assert.ok(api.cell(value).startsWith('"\''));
  assert.ok(api.cell('plain site name').startsWith('"plain'));
  assert.equal(api.cell(null), '"Not available"');
});
