const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function helpers(){const context={window:{},Intl,Date,Set,demoRows:()=>[]};vm.createContext(context);vm.runInContext(fs.readFileSync('src/js/business-development-utils.js','utf8'),context);return context;}
test('Business Development reports use inclusive Manila submission dates for both types',()=>{
 const {window:{BDUI}}=helpers();
 const records=[{id:'before',submittedDate:'2026-10-31'},{id:'start',submittedDate:'November 1, 2026'},{id:'end',submittedAt:'2026-11-30T15:59:59Z',workflowStatus:{legal:'Revision Requested'}},{id:'after',submittedAt:'2026-11-30T16:00:00Z'},{id:'unknown'}];
 for(const type of ['register','progress']){
 const report=BDUI.reportModel(records,{type,from:'2026-11-01',to:'2026-11-30'});
 assert.deepEqual(Array.from(report.records,r=>r.id),['start','end']);assert.equal(report.missingDates,1);assert.equal(report.summary[0][1],2);
 }
 assert.equal(BDUI.day('2026-02-31'),'');
 assert.equal(BDUI.day('July 10, 2026'),'2026-07-10');
 assert.equal(BDUI.reportModel(records).records.length,5);
 assert.throws(()=>BDUI.reportModel(records,{from:'2026-12-01',to:'2026-11-01'}),/on or after/);
 assert.equal(BDUI.reportModel(records,{from:'2027-01-01'}).rows.length,0);
 assert.notDeepEqual(BDUI.reportModel(records,{type:'register'}).columns,BDUI.reportModel(records,{type:'progress'}).columns);
});
test('Business Development exports escape HTML and spreadsheet formulas',()=>{
 const {window:{BDUI}}=helpers();assert.equal(BDUI.escape('<img onerror="x">'),'&lt;img onerror=&quot;x&quot;&gt;');
 for(const text of ['=1+1',' +SUM(A1)','\t@evil','\r-12'])assert.ok(BDUI.csvCell(text).startsWith('"\''));
 assert.equal(BDUI.csvCell('A,"B"'),'"A,""B"""');assert.equal(BDUI.csvCell(undefined),'"Not available"');assert.equal(BDUI.csvCell(-5),'"-5"');
});
test('Fixture exclusion preserves edits, submissions, new fields and attached evidence',()=>{
 const {window:{BDUI}}=helpers();const fixture={id:'demo',location:'Bundled',status:'Pending Review',workflowStatus:{legal:'Pending Review'}};
 assert.equal(BDUI.isFixture({...fixture,order:0},[fixture]),true);
 for(const change of [{status:'Approved'},{createdBy:'uid'},{updatedBy:'user'},{submittedAt:'2027-01-01'},{documentCount:1},{notes:'real edit'},{id:'future'}])assert.equal(BDUI.isFixture({...fixture,...change},[fixture]),false);
 assert.equal(BDUI.isFixture(fixture,[fixture],new Set(['demo'])),false);
 assert.equal(BDUI.isFixture({...fixture,workflowStatus:{legal:'Revision Requested'}},[fixture]),false);
});
test('Attention is based on recorded requirements, revisions, assessment and pending age',()=>{
 const {window:{BDUI}}=helpers();const attention=BDUI.attention([{id:'clean',status:'Approved'},{id:'revision',workflowStatus:{legal:'Revision Requested'}},{id:'missing',incompleteRequirements:['Title']},{id:'stalled',status:'Pending Review',submittedDate:'2020-01-01'},{id:'undated',status:'Pending Review'},{id:'future',status:'Pending Review',submittedDate:'2099-01-01'}]);
 assert.deepEqual(Array.from(attention,r=>r.record.id),['revision','missing','stalled']);
});
test('Backend never seeds, rejects collisions and preserves workflows on retry',async()=>{
 const context=helpers();let saved;let existing=null;let reads=0;
 Object.assign(context,{auth:{currentUser:{email:'sophia.ramirez@5joys.com',uid:'uid'},authStateReady:async()=>{}},db:{},collection:(_,name)=>name,doc:(_,name,id)=>({name,id}),getDoc:async()=>({exists:()=>false}),getDocs:async()=>{reads++;return {docs:[]};},serverTimestamp:()=>({stamp:true}),structuredClone,runTransaction:async(_,fn)=>fn({get:async()=>({exists:()=>!!existing,data:()=>existing}),set:(ref,data)=>{saved=data;}})});
 context.window.businessDevelopmentData={applications:[],archives:[]};
 const source=fs.readFileSync('src/js/business-development-backend.js','utf8').replace(/^import .*;\n/gm,'');vm.runInContext(source,context);
 await context.window.bdBackend.ready;assert.equal(reads,3);assert.equal(saved,undefined);
 const proposal={id:'unique',submissionToken:'token',location:'Actual'};
 await context.window.bdBackend.saveSiteProposal(proposal);assert.equal(saved.workflowStatus.legal,'Pending Review');
 existing={submissionToken:'another',createdBy:'uid',workflowStatus:{legal:'Approved'}};
 await assert.rejects(context.window.bdBackend.saveSiteProposal(proposal),/already in use/);
 existing={...proposal,createdBy:'uid',workflowStatus:{legal:'Approved'}};saved=null;
 assert.equal((await context.window.bdBackend.saveSiteProposal(proposal)).isNew,false);assert.equal(saved,null);
 await assert.rejects(context.window.bdBackend.saveSiteProposal({...proposal,location:'Edited after ambiguous save'}),/different details/);
 context.auth.currentUser=null;await assert.rejects(context.window.bdBackend.saveSiteProposal(proposal),/expired/);
});
test('Business Development displays live and read-only sample sites together without writing samples',async()=>{
 const context=helpers();let writes=0;
 const fixture={id:'SAMPLE',location:'Bundled site',submittedDate:'July 10, 2026'};
 const actual={id:'LIVE',location:'Submitted site',submittedDate:'2026-12-01',createdBy:'uid'};
 Object.assign(context,{auth:{currentUser:{email:'sophia.ramirez@5joys.com',uid:'uid'},authStateReady:async()=>{}},db:{},collection:(_,name)=>name,doc:(_,name,id)=>({name,id}),getDoc:async()=>({exists:()=>false}),getDocs:async name=>({docs:name==='siteApplications'?[{id:'LIVE',data:()=>actual}]:[]}),structuredClone,runTransaction:async()=>{writes++}});
 context.window.businessDevelopmentData={applications:[fixture],archives:[]};
 vm.runInContext(fs.readFileSync('src/js/business-development-backend.js','utf8').replace(/^import .*;\n/gm,''),context);
 await context.window.bdBackend.ready;
 const applications=context.window.businessDevelopmentData.applications;
 assert.deepEqual(Array.from(applications,record=>record.id),['LIVE','SAMPLE']);
 assert.equal(applications[0]._sample,undefined);
 assert.equal(applications[1]._sample,true);
 await assert.rejects(context.window.bdBackend.updateSiteProposal({id:'SAMPLE'}),/read-only/);
 assert.equal(writes,0);
});
test('Business Development adds generated sample sites alongside bundled and live sites',async()=>{
 const context=helpers();
 context.demoRows=name=>name==='siteApplications'?[{id:'SITE-SAMPLE',siteName:'Generated site',submittedDate:'2026-11-01'}]:[];
 Object.assign(context,{auth:{currentUser:{email:'sophia.ramirez@5joys.com',uid:'uid'},authStateReady:async()=>{}},db:{},collection:(_,name)=>name,doc:(_,name,id)=>({name,id}),getDoc:async()=>({exists:()=>false}),getDocs:async name=>({docs:name==='siteApplications'?[{id:'LIVE',data:()=>({siteName:'Live',submittedDate:'2026-12-01',createdBy:'uid'})}]:[]}),structuredClone});
 context.window.businessDevelopmentData={applications:[{id:'BUNDLED',siteName:'Bundled',submittedDate:'2026-10-01'}],archives:[]};
 vm.runInContext(fs.readFileSync('src/js/business-development-backend.js','utf8').replace(/^import .*;\n/gm,''),context);
 await context.window.bdBackend.ready;
 const rows=context.window.businessDevelopmentData.applications;
 assert.deepEqual(Array.from(rows,r=>r.id),['LIVE','SITE-SAMPLE','BUNDLED']);
 assert.equal(rows[1]._sample,true);assert.equal(rows[2]._sample,true);
});
test('Failed backend reads never fall back to demo applications',async()=>{
 const context=helpers();Object.assign(context,{auth:{currentUser:{email:'sophia.ramirez@5joys.com'},authStateReady:async()=>{}},db:{},collection:(_,name)=>name,doc:()=>({}),getDoc:async()=>({exists:()=>false}),getDocs:async()=>{throw new Error('Permission denied');},structuredClone});
 context.window.businessDevelopmentData={applications:[{id:'DEMO'}],archives:[{id:'DEMO-ARCHIVE'}],stats:{totalApplications:14}};
 vm.runInContext(fs.readFileSync('src/js/business-development-backend.js','utf8').replace(/^import .*;\n/gm,''),context);
 await assert.rejects(context.window.bdBackend.ready,/Permission denied/);assert.equal(context.window.bdLoadState,'error');assert.equal(context.window.businessDevelopmentData.applications.length,0);assert.equal(context.window.businessDevelopmentData.archives.length,0);
});
