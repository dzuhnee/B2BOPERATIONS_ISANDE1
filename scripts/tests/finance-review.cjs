const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const requirements = ['Projected investment', 'Expected return', 'Operating cost estimate', 'Financial feasibility', 'Budget availability'];
const valid = {projectedInvestment:1000000, annualNetReturn:200000, monthlyOperatingCost:50000, availableBudget:1200000, hurdleRate:15, evidence:'Budget authorization and forecast, version 2'};
function backend({applicationExists=true}={}) {
  const writes = [];
  const updates = [];
  const context = {window:{departmentRole:{config:{department:'Finance'},controller:{}}}, console,
    ValidationError:Error, oneOf(value, choices) {assert.ok(choices.includes(value)); return value;},
    requiredText(value){assert.ok(value.trim()); return value.trim();},
    doc:(db,collection,id)=>({collection,id}), db:{}, firestoreDb:{}, serverTimestamp:()=> 'timestamp',
    runTransaction:async(db,fn)=>fn({get:async()=>({exists:()=>applicationExists,data:()=>({history:[]})}),set:(ref,value)=>writes.push(value),update:(ref,value)=>updates.push({ref,value})}),
    realDoc:(db,collection,id)=>({collection,id}), realGetDoc:async()=>({exists:()=>applicationExists,data:()=>({})}),
    realUpdateDoc:(ref,value)=>updates.push({ref,value}), realServerTimestamp:()=> 'timestamp'};
  let source = fs.readFileSync('src/js/decision-backend.js','utf8').replace(/^import .*;\n/gm,'');
  source = source.slice(0,source.indexOf('async function saveSettingsSection'));
  vm.createContext(context);
  vm.runInContext(source + "\nsession = {name:'Reviewer', email:'reviewer@example.com'}; this.save = saveDecision;",context);
  return {save: financialAssessment => context.save({proposal:{id:'real-id',site:'Real site'},department:'Finance',requirements,status:'Approved',remarks:'Verified against the cited evidence.',checklist:Object.fromEntries(requirements.map(r=>[r,'Satisfied'])),financialAssessment}), writes, updates};
}
test('Finance saves verified values and a historical financial snapshot',async()=>{
  const b = backend(); await b.save(valid);
  assert.equal(b.writes[0].financialAssessment.projectedInvestment,1000000);
  assert.equal(b.updates[0].ref.collection,'siteApplications');
  assert.equal(b.updates[0].value['workflowStatus.finance'],'Approved');
  assert.equal(b.writes[0].history[0].financialAssessment.evidence,valid.evidence);
});
test('Finance blocks missing, invalid, unfunded and below-hurdle approvals',async()=>{
  for (const changes of [{projectedInvestment:null},{projectedInvestment:0},{monthlyOperatingCost:-1},{annualNetReturn:NaN},{availableBudget:0},{annualNetReturn:100000},{evidence:''}]) {
    const b=backend(); await assert.rejects(()=>b.save({...valid,...changes})); assert.equal(b.writes.length,0);
  }
});
test('review and application streams merge in either arrival order and survive refresh',()=>{
  const nodes = new Map();
  const node = id => {if(!nodes.has(id)) nodes.set(id,{textContent:'',innerHTML:'',value:'',classList:{toggle(){}},addEventListener(){},querySelectorAll(){return []}});return nodes.get(id);};
  const context={window:{departmentHeadData:{proposals:[]}},document:{body:{dataset:{}},getElementById:node,querySelectorAll:()=>[],addEventListener(){}},B2B:{bindModal(){},initShell(){},icon(){},badge:x=>x},console,Intl,Date};
  vm.createContext(context);vm.runInContext(fs.readFileSync('src/js/department-head-dashboard.js','utf8'),context);
  const controller=context.window.B2BDepartmentHead.initialize({department:'Finance',user:{name:'Reviewer',initials:'R'},profile:{},requirements});
  const review={status:'Approved',checklist:{'Budget availability':'Satisfied'},financialAssessment:valid,history:[{reviewer:'Reviewer',status:'Approved',remarks:'Verified',decidedAt:'2026-11-30'}]};
  controller.setReviews(new Map([['real-id',review]]));
  controller.setApplications([{id:'real-id',site:'Real site',status:'Pending Review',history:[],monthlyRent:85000,deadline:'',submitted:'2026-11-30'}]);
  controller.setApplications([{id:'real-id',site:'Updated site',status:'Pending Review',history:[],monthlyRent:90000,deadline:'',submitted:'2026-11-30'}]);
  const p=context.window.departmentHeadData.proposals[0];
  assert.equal(p.status,'Approved'); assert.equal(p.site,'Updated site'); assert.equal(p.financialAssessment.availableBudget,1200000); assert.equal(p.history.length,1);
  controller.setReviews(new Map([['real-id',review]])); assert.equal(context.window.departmentHeadData.proposals[0].history.length,1);
});

test('Finance rejects a removed proposal before writing a decision',async()=>{
  const b=backend({applicationExists:false});
  await assert.rejects(()=>b.save(valid),/no longer exists/);
  assert.equal(b.writes.length,0); assert.equal(b.updates.length,0);
});

test('decision saving prevents duplicates, preserves a failed draft, and permits retry', async () => {
  const nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {textContent: 'Save approval', disabled: false, setAttribute() {}});
    return nodes.get(id);
  };
  let finish;
  let calls = 0;
  const backend = {saveDecision: () => {calls++; return new Promise((resolve, reject) => {finish = {resolve, reject};});}};
  const context = {
    roleConfig: {backend}, savingDecision: false,
    pendingDecision: {status: 'Approved', financialAssessment: valid},
    selectedProposal: {id: 'real-id'}, department: 'Finance', roleRequirements: requirements,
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
  assert.equal(calls, 1);
  assert.equal(node('confirmDecision').disabled, true);
  finish.reject(new Error('offline'));
  await first;
  assert.equal(context.pendingDecision, draft);
  assert.equal(node('confirmDecision').disabled, false);
  assert.match(node('confirmError').textContent, /entries are preserved/);
  const retry = context.save();
  assert.equal(calls, 2);
  finish.resolve({});
  await retry;
  assert.equal(context.pendingDecision, null);
  assert.equal(context.savingDecision, false);
});

test('Finance excludes identified demo records and retains Sophia’s location-based proposal and new submissions', () => {
  const nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {textContent:'',innerHTML:'',value:'',classList:{toggle(){}},addEventListener(){},querySelectorAll(){return []}});
    return nodes.get(id);
  };
  const context = {window:{departmentHeadData:{proposals:[]}},document:{body:{dataset:{}},getElementById:node,querySelectorAll:()=>[],addEventListener(){}},B2B:{bindModal(){},initShell(){},icon(){},badge:x=>x},console,Intl,Date};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('src/js/department-head-dashboard.js','utf8'),context);
  vm.runInContext(fs.readFileSync('src/js/finance-head.js','utf8').replace('initializeFinanceHeadDashboard();',''),context);
  const config = vm.runInContext('financeHeadConfig',context);
  const controller = context.window.B2BDepartmentHead.initialize(config);
  const proposal = id => ({id,site:'Philippines',location:'Bocaue, Bulacan',status:'Pending Review',history:[],deadline:'',submitted:'2026-11-28'});
  controller.setApplications([...config.excludedProposalIds.map(proposal),proposal('SP-2026-80966'),proposal('new-real-proposal')]);
  const visible = context.window.departmentHeadData.proposals;
  assert.equal(visible.length,2);
  assert.equal(visible[0].id,'SP-2026-80966');
  assert.equal(visible[0].site,'Bocaue Municipal Hall reference site');
  assert.equal(visible[0].latitude,14.79385);
  assert.equal(visible[0].longitude,120.94295);
  assert.match(visible[0].address,/Igulot, Bocaue, Bulacan/);
  assert.equal(visible[0].referenceLocation,true);
  assert.equal(visible[1].id,'new-real-proposal');
  assert.equal(node('proposalCount').textContent,'2');
});
