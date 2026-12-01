const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const requirements = ['Ownership verification', 'Lease agreement validity', 'Zoning compliance', 'Permit requirements', 'Contractual risks'];
const satisfiedChecklist = Object.fromEntries(requirements.map(r => [r, 'Satisfied']));

function backend({applicationExists = true, siteMatches = true} = {}) {
  const writes = [];
  const updates = [];
  const proposals = [{id: 'real-id', site: 'Real site', location: 'Bulacan, Philippines'}];
  const context = {
    window: {legalHead: {controller: {refresh() {}}}, departmentHeadData: {proposals}},
    console, structuredClone,
    ValidationError: Error,
    oneOf(value, choices, label) { assert.ok(choices.includes(value), `${label}: "${value}" is not one of ${choices.join(', ')}`); return value; },
    requiredText(value, label) { assert.ok(value && value.trim(), `${label} is required`); return value.trim(); },
    doc: (db, collection, id) => ({collection, id}),
    db: {}, firestoreDb: {},
    serverTimestamp: () => 'timestamp',
    runTransaction: async (db, fn) => fn({
      get: async () => ({exists: () => applicationExists, data: () => ({history: []})}),
      set: (ref, value) => writes.push(value)
    }),
    realDoc: (db, collection, id) => ({collection, id}),
    realGetDoc: async () => ({
      exists: () => applicationExists,
      data: () => (siteMatches ? {location: proposals[0].site, municipality: proposals[0].site} : {location: 'A different site', municipality: 'A different site'})
    }),
    realUpdateDoc: (ref, value) => updates.push({ref, value}),
    realServerTimestamp: () => 'timestamp',
    describeError: (error, action) => `Could not ${action}.`
  };
  let source = fs.readFileSync('src/js/legal-head-backend.js', 'utf8');
  source = source.slice(source.indexOf('const REVIEWS'), source.indexOf('async function initialize()'));
  vm.createContext(context);
  vm.runInContext(source + "\nsession = {name:'Atty. Maya Santos', email:'atty.maya.santos@5joys.com'}; this.save = saveDecision; this.validate = validateDecision;", context);
  const decision = overrides => ({
    proposal: proposals[0], department: 'Legal', requirements,
    status: 'Approved', remarks: 'Ownership, lease, zoning, and permit evidence verified.',
    checklist: satisfiedChecklist, ...overrides
  });
  return {
    save: overrides => context.save(decision(overrides)),
    validate: overrides => context.validate(decision(overrides)),
    writes, updates
  };
}

test('Legal blocks approval while any requirement is Not Reviewed, Needs Clarification, or Incomplete', async () => {
  for (const blockingValue of ['Not Reviewed', 'Needs Clarification', 'Incomplete']) {
    const b = backend();
    await assert.rejects(
      () => b.save({checklist: {...satisfiedChecklist, 'Ownership verification': blockingValue}}),
      /Resolve these requirements before approving/
    );
    assert.equal(b.writes.length, 0, `a proposal with "${blockingValue}" must not be approved`);
  }
});

test('Legal approves once every requirement is Satisfied or Not Applicable', async () => {
  const b = backend();
  const result = await b.save({checklist: {...satisfiedChecklist, 'Contractual risks': 'Not Applicable'}});
  assert.equal(b.writes.length, 1);
  assert.equal(b.writes[0].status, 'Approved');
  assert.equal(b.writes[0].checklist['Contractual risks'], 'Not Applicable');
  assert.match(result.message, /Legal decision saved: Real site is approved/);
});

test('Revision Requested and Rejected also require stated remarks, unlike a silent default', async () => {
  for (const status of ['Revision Requested', 'Rejected']) {
    const b = backend();
    await assert.rejects(() => b.save({status, remarks: '   '}));
    assert.equal(b.writes.length, 0);
  }
});

test('an unrecognized checklist value is rejected instead of silently accepted', async () => {
  const b = backend();
  await assert.rejects(() => b.save({checklist: {...satisfiedChecklist, 'Ownership verification': 'Looks fine'}}));
  assert.equal(b.writes.length, 0);
});

test('Legal rejects a decision for a proposal that is no longer in the loaded list', async () => {
  const b = backend();
  await assert.rejects(() => b.save({proposal: {id: 'removed-id', site: 'Gone'}}), /no longer exists/);
  assert.equal(b.writes.length, 0);
});

test('Legal only reports the Executive Management sync as successful when the site genuinely matches', async () => {
  const matched = backend({siteMatches: true});
  const matchedResult = await matched.save({});
  assert.match(matchedResult.message, /Executive Management is updated/);
  assert.equal(matched.updates.length, 1);
  assert.equal(matched.updates[0].value['workflowStatus.legal'], 'Approved');

  const unmatched = backend({siteMatches: false});
  const unmatchedResult = await unmatched.save({});
  assert.doesNotMatch(unmatchedResult.message, /Executive Management is updated/);
  assert.equal(unmatched.updates.length, 0);
});

test('decision saving prevents duplicates, preserves a failed draft, and permits retry (shared controller, Legal department)', async () => {
  const nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {textContent: 'Confirm Submission', disabled: false, setAttribute() {}});
    return nodes.get(id);
  };
  let finish;
  let calls = 0;
  const backendStub = {saveDecision: () => {calls++; return new Promise((resolve, reject) => {finish = {resolve, reject};});}};
  const context = {
    roleConfig: {backend: backendStub}, savingDecision: false,
    pendingDecision: {status: 'Approved', checklist: satisfiedChecklist},
    selectedProposal: {id: 'real-id'}, department: 'Legal', roleRequirements: requirements,
    document: {getElementById: node}, console: {error() {}},
    updateApproveGate() {}, money: String, B2B: {toast() {}, closeModal() {}}
  };
  const source = fs.readFileSync('src/js/department-head-dashboard.js', 'utf8');
  const start = source.indexOf('async function saveDecisionToBackend()');
  const end = source.indexOf('function saveDecision()', start);
  vm.createContext(context);
  vm.runInContext(source.slice(start, end) + '\nthis.save = saveDecisionToBackend;', context);
  const draft = context.pendingDecision;
  const first = context.save();
  await context.save();
  assert.equal(calls, 1, 'a second click while saving must not start a second write');
  assert.equal(node('confirmDecision').disabled, true);
  finish.reject(new Error('offline'));
  await first;
  assert.equal(context.pendingDecision, draft, 'the draft decision must survive a failed save');
  assert.equal(node('confirmDecision').disabled, false);
  assert.match(node('confirmError').textContent, /entries are preserved/);
  const retry = context.save();
  assert.equal(calls, 2);
  finish.resolve({});
  await retry;
  assert.equal(context.pendingDecision, null);
  assert.equal(context.savingDecision, false);
});

test('Legal excludes the same identified demo records as Finance and retains the Bocaue reference proposal and new submissions', () => {
  const nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {textContent: '', innerHTML: '', value: '', classList: {toggle() {}}, addEventListener() {}, querySelectorAll() { return []; }});
    return nodes.get(id);
  };
  const context = {window: {departmentHeadData: {proposals: []}}, document: {body: {dataset: {}}, getElementById: node, querySelectorAll: () => [], addEventListener() {}}, B2B: {bindModal() {}, initShell() {}, icon() {}, badge: x => x}, console, Intl, Date};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('src/js/department-head-dashboard.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('src/js/legal-head.js', 'utf8').replace('initializeLegalHeadDashboard();', ''), context);
  const config = vm.runInContext('legalHeadConfig', context);
  const controller = context.window.B2BDepartmentHead.initialize(config);
  const proposal = id => ({id, site: 'Philippines', location: 'Bocaue, Bulacan', status: 'Pending Review', history: [], deadline: '', submitted: '2026-11-28'});
  controller.setApplications([...config.excludedProposalIds.map(proposal), proposal('SP-2026-80966'), proposal('new-real-proposal')]);
  const visible = context.window.departmentHeadData.proposals;
  assert.equal(visible.length, 2);
  assert.equal(visible[0].id, 'SP-2026-80966');
  assert.equal(visible[0].site, 'Bocaue Municipal Hall reference site');
  assert.equal(visible[0].referenceLocation, true);
  assert.equal(visible[1].id, 'new-real-proposal');
  assert.equal(node('proposalCount').textContent, '2');
});
