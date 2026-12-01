const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function helpers() {
  const context = {window:{}, Intl, Date, structuredClone};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('src/js/hr-utils.js','utf8'), context);
  return context;
}

test('HR overlays Store Trainer\'s real certification, retraining, and attendance onto the applicant register', () => {
  const data = {
    // applicant.batch holds HR's own batch id; Store Trainer's sessions key
    // attendance by the batch's real name (mirrored into trainingBatches by
    // commit()) -- the overlay must resolve id -> name, never compare them directly.
    batches: [
      {id:'TRN-1', name:'Pulilan New Hire Batch A'},
      {id:'TRN-2', name:'Pulilan New Hire Batch B'}
    ],
    applicants: [
      {id:'a1', name:'Ana', employeeId:'EMP-1', batch:'TRN-1', certification:'In Training'},
      {id:'a2', name:'Ben', employeeId:'EMP-2', batch:'TRN-1', certification:'In Training'},
      {id:'a3', name:'Cat', employeeId:'EMP-3', batch:'TRN-2', certification:'In Training'},
      {id:'a4', name:'Dex', employeeId:null, certification:'Not Started'}
    ]
  };
  const context = {window:{hrSpecialistData:data}};
  vm.createContext(context);
  const source = fs.readFileSync('src/js/hr-specialist-backend.js','utf8');
  const start = source.indexOf('const training=');
  const end = source.indexOf('function publish(');
  vm.runInContext('const data=window.hrSpecialistData;' + source.slice(start, end) + 'this.overlayTrainingTruth = overlayTrainingTruth; this.training = training;', context);

  context.training.certifications = [{employeeId:'EMP-1', assessmentScore:92}];
  context.training.coaching = [{employeeId:'EMP-2', status:'Assigned'}];
  context.training.sessions = [
    {batchName:'Pulilan New Hire Batch A', attendance:[{traineeName:'Ana', status:'Present'}, {traineeName:'Ben', status:'Absent'}]},
    {batchName:'Pulilan New Hire Batch A', attendance:[{traineeName:'Ana', status:'Present'}, {traineeName:'Ben', status:'Present'}]}
  ];
  context.overlayTrainingTruth();

  const [ana, ben, cat, dex] = data.applicants;
  assert.equal(ana.certification, 'Certified');
  assert.equal(ana.assessmentScore, 92);
  assert.equal(ana.attendance, 100);
  assert.equal(ana.attendanceSessions, 2);

  assert.equal(ben.certification, 'Retraining Required');
  assert.equal(ben.attendance, 50);

  // No real sessions/certification/coaching exist for Cat's batch yet --
  // nothing is invented, local state is left exactly as it was.
  assert.equal(cat.certification, 'In Training');
  assert.equal(cat.attendanceSessions, undefined);

  // Never hired (no employeeId): overlay must not touch it at all.
  assert.equal(dex.certification, 'Not Started');
});

test('HR reports filter application dates inclusively and restrict training reports to employee records', () => {
  const {window:{HRUI}} = helpers();
  const records = [
    {id:'before',date:'2026-10-31'},
    {id:'start',date:'2026-11-01',employeeId:'EMP-1',certification:'Certified'},
    {id:'end',date:'2026-11-30',status:'For Screening'},
    {id:'after',date:'2026-12-01'},
    {id:'unknown',date:''}
  ];
  const period = {from:'2026-11-01',to:'2026-11-30'};
  const recruitment = HRUI.reportModel(records, period);
  assert.deepEqual(Array.from(recruitment.records, r=>r.id), ['start','end']);
  const training = HRUI.reportModel(records, {...period,type:'training'});
  assert.deepEqual(Array.from(training.records, r=>r.id), ['start']);
  assert.equal(training.rows[0].at(-1), 'Ready for Deployment');
  assert.throws(()=>HRUI.reportModel(records,{from:'2026-12-01',to:'2026-11-01'}), /on or after/);
  assert.equal(HRUI.reportModel(records,{from:'2027-01-01'}).records.length,0);
});

test('HR text and CSV exports escape markup, quotes, and spreadsheet formulas', () => {
  const {window:{HRUI}} = helpers();
  assert.equal(HRUI.escape('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(HRUI.csvCell(' =HYPERLINK("x")'), '"\' =HYPERLINK(""x"")"');
  assert.equal(HRUI.csvCell('A,"B"'), '"A,""B"""');
  assert.equal(HRUI.csvCell(-5), '"-5"');
});

test('Only unchanged bundled HR fixtures are classified as demo records', () => {
  const context = helpers();
  const fixture = {id:'DEMO',name:'Sample',status:'For Screening',history:[]};
  context.window.hrDemoFixtures = {applicants:[fixture]};
  const {HRUI} = context.window;
  assert.equal(HRUI.isDemo({...fixture,updatedBy:'seed@example.com'},'applicants'),true);
  assert.equal(HRUI.isDemo({...fixture,status:'Hired'},'applicants'),false);
  assert.equal(HRUI.isDemo({...fixture,id:'real'},'applicants'),false);
});

test('HR waits for both live streams, excludes unchanged demos, and surfaces stream errors without seeding', async () => {
  const context = helpers();
  const callbacks = new Map();
  let writes = 0;
  const fixture = {id:'DEMO',name:'Sample',date:'2026-07-01',history:[]};
  Object.assign(context, {
    db:{}, collection:(_,name)=>name,
    demoRows:name=>name==='hrApplicants'?[{id:'APPLICANT-001',name:'Fictional applicant',date:'2026-06-01',status:'For Screening',history:[]}]:[],
    onSnapshot:(name,success,failure)=>callbacks.set(name,{success,failure}),
    requireRole:async()=>({name:'HR User',email:'hr@example.com'}),
    loadSettings:async()=>null, describeError:error=>error.message,
    writeBatch:()=>{writes++;return {set(){},commit:async()=>{}};},
    Event:class {}, console
  });
  Object.assign(context.window, {
    hrSpecialistData:{applicants:[],batches:[]},
    hrDemoFixtures:{applicants:[fixture],batches:[]},
    hrLoadState:{applicants:false,batches:false,errors:{}},
    dispatchEvent(){}
  });
  const source = fs.readFileSync('src/js/hr-specialist-backend.js','utf8').replace(/^import .*;\n/gm,'');
  vm.runInContext(source.slice(0,source.lastIndexOf('init().catch'))+'this.start = init();',context);
  await context.start;
  assert.equal(context.window.hrBackend.ready,false);
  callbacks.get('hrApplicants').success({docs:[{id:'DEMO',data:()=>fixture},{id:'actual',data:()=>({name:'Actual applicant'})}]});
  assert.equal(context.window.hrBackend.ready,false);
  callbacks.get('hrBatches').success({docs:[]});
  assert.equal(context.window.hrBackend.ready,true);
  assert.equal(context.window.hrSpecialistData.applicants.length,3);
  assert.equal(context.window.hrSpecialistData.applicants[0].id,'actual');
  assert.equal(context.window.hrSpecialistData.applicants[1]._sample,true);
  assert.equal(context.window.hrSpecialistData.applicants[2].id,'APPLICANT-001');
  assert.equal(writes,0);
  context.window.hrSaving = true;
  callbacks.get('hrApplicants').success({docs:[{id:'latest',data:()=>({name:'Latest record'})}]});
  assert.equal(context.window.hrSpecialistData.applicants[0].id,'actual');
  context.window.hrSaving = false;
  context.window.hrBackend.flushUpdates();
  assert.equal(context.window.hrSpecialistData.applicants[0].id,'latest');
  assert.equal(context.window.hrSpecialistData.applicants[1]._sample,true);
  callbacks.get('hrApplicants').failure(new Error('Permission denied'));
  assert.equal(context.window.hrBackend.ready,false);
  assert.equal(context.window.hrLoadState.errors.applicants,'Permission denied');
});

test('HR has 160 additional fictional applicants available locally',async()=>{
  const source=fs.readFileSync('src/js/demo-data.js','utf8');
  const demo=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  assert.equal(demo.demoRows('hrApplicants').length,160);
  assert.equal(demo.demoRows('hrBatches').length,80);
});

test('HR workflow blocks duplicate saves and keeps failed hiring drafts retryable', async () => {
  const nodes = new Map();
  let submit;
  const node = id => {
    if (!nodes.has(id)) nodes.set(id,{textContent:'Generate Employee Record',disabled:false,setAttribute(){},addEventListener(type,callback){if(id==='workflowForm')submit=callback;}});
    return nodes.get(id);
  };
  const data = {applicants:[{id:'A',name:'Applicant',status:'For Screening',history:[]}],batches:[]};
  let requests=0, finish, closed=false;
  const context = {
    data,selected:data.applicants[0],workflow:{flow:'hire'},saving:false,activeSection:'applicants',
    document:{getElementById:node,querySelectorAll:()=>[]},
    snapshot:()=>structuredClone(data),render(){},setError:message=>node('workflowError').textContent=message,
    crypto:{randomUUID:()=> 'unique-id'},HRUI:{timestamp:()=> '2026-11-30'},escapeHtml:String,
    FormData:class {get(){return 'Verified hiring decision';}},
    B2B:{closeModal(){closed=true;},toast(){}},
    window:{hrBackend:{ready:true,describeError:error=>error.message,commit(){requests++;return new Promise((resolve,reject)=>{finish={resolve,reject};});}}}
  };
  vm.createContext(context);
  const source=fs.readFileSync('src/js/hr-specialist.js','utf8');
  const persist=source.slice(source.indexOf('async function persist('),source.indexOf("window.addEventListener('hr-data-changed'"));
  const handler=source.slice(source.indexOf("document.getElementById('workflowForm').addEventListener"),source.indexOf("document.addEventListener('click',async"));
  vm.runInContext(persist+handler,context);
  const event={preventDefault(){},target:{reportValidity:()=>true}};
  const pending=submit(event);
  await submit(event);
  assert.equal(requests,1);
  assert.equal(node('workflowSubmit').disabled,true);
  assert.equal(closed,false);
  finish.reject(new Error('Network unavailable; retry.'));
  await pending;
  assert.match(node('workflowError').textContent,/Network unavailable/);
  assert.equal(data.applicants[0].status,'For Screening');
  assert.equal(node('workflowSubmit').disabled,false);
  assert.equal(closed,false);
  const retry=submit(event);
  assert.equal(requests,2);
  finish.resolve();await retry;
  assert.equal(data.applicants[0].status,'Hired');
  assert.equal(closed,true);
  assert.equal(context.saving,false);
});
