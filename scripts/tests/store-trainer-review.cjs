const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
function reports(){const ctx={window:{},Intl,Date};vm.createContext(ctx);vm.runInContext(fs.readFileSync('src/js/store-trainer-reports.js','utf8'),ctx);return ctx.window.TrainerReports;}
test('Store Trainer reports use event-specific dates inclusively in Manila and preserve missing evidence',()=>{
 const R=reports(), data={sessions:[{id:'S1',sessionDate:'2026-11-01',roster:['A','B'],attendance:[{traineeName:'A',status:'Present'}]},{id:'S2',scheduleLabel:'Today',roster:['C']}],assessments:[{id:'A1',score:null,assessedAt:'2026-11-30T15:59:59Z'},{id:'A2',score:0,assessedAt:'2026-11-30T16:00:00Z'}],certifications:[{id:'C1',certifiedAt:'2026-11-30'}],coaching:[{id:'R1',assignedAt:'2026-12-01'}]};
 const m=R.model(data,{from:'2026-11-01',to:'2026-11-30'});
 assert.equal(m.rows.length,3);assert.equal(m.rows[1][5],'Not available');assert.equal(m.rows[2][6],'Not available');assert.equal(m.undated,1);
 assert.equal(R.model(data,{type:'certification',from:'2026-11-01',to:'2026-11-30'}).rows.length,1);
 assert.equal(R.model(data,{from:'2027-01-01'}).rows.length,0);
 assert.throws(()=>R.model(data,{from:'2026-12-01',to:'2026-11-30'}),/on or after/);
 assert.equal(R.model(data).rows.find(row=>row[0]==='A2')[6],0);
});
test('Trainer CSV protects formulas and HTML escapes dynamic content',()=>{
 const R=reports();assert.equal(R.csvCell(' =SUM(A1:A2)'),`"' =SUM(A1:A2)"`);assert.equal(R.csvCell('a,"b"'),'"a,""b"""');assert.equal(R.escape('<img onerror="x">'),'&lt;img onerror=&quot;x&quot;&gt;');
});
async function backend(demoRows=()=>[]){
 const callbacks=new Map(),docs=new Map();let writes=0;
 const ref=(db,name,id)=>({name,id});
 const snapshot=(reference)=>({exists:()=>docs.has(reference.name+'/'+reference.id),data:()=>docs.get(reference.name+'/'+reference.id)});
 const ctx={window:{dispatchEvent(){},addEventListener(){}},CustomEvent:function(name,options){this.detail=options.detail},console,db:{},Date,Map,Set,JSON,encodeURIComponent,structuredClone,demoRows,
 doc:ref,collection:(_,name)=>name,getDoc:async reference=>snapshot(reference),getDocs:async name=>({docs:[...docs].filter(([key])=>key.startsWith(name+'/')).map(([key,data])=>({data:()=>data,ref:{name,id:key.split('/')[1]}}))}),
 onSnapshot:(name,success,error)=>{callbacks.set(name,{success,error});return ()=>{};},
 requireRole:async()=>({name:'Trainer',email:'trainer@example.com'}),serverTimestamp:()=> 'server-time',
 saveRecord:async(name,id,data)=>{writes++;docs.set(name+'/'+id,{...docs.get(name+'/'+id),...data});},
 logActivity:async()=>{},loadSettings:async()=>{},saveSettings:async()=>{},readSettingsForm:()=>{},applySettingsForm:()=>{},describeError:e=>e.message,
 requiredText:(v,label)=>{if(!String(v||'').trim())throw new Error(label+' required');return String(v).trim()},optionalText:v=>v||'',wholeNumber:(v,label,min,max)=>{if(!Number.isInteger(Number(v))||Number(v)<min||Number(v)>max)throw new Error(label+' invalid');return Number(v)},
 createWithSequence:async(name,{format},data)=>{const id=format(1);writes++;docs.set(name+'/'+id,data);return id},highestNumber:()=>0,
 runTransaction:async(_,callback)=>callback({get:async reference=>snapshot(reference),set:(reference,data)=>{writes++;docs.set(reference.name+'/'+reference.id,data)}})};
 vm.createContext(ctx);let source=fs.readFileSync('src/js/store-trainer-backend.js','utf8').replace(/import[\s\S]*?from\s*["'][^"']+["'];/g,'');vm.runInContext(source,ctx);await ctx.window.storeTrainerBackendReady;
 return {ctx,callbacks,docs,get writes(){return writes}};
}
test('Trainer streams never seed; fixture fingerprint retains edits and future records',async()=>{
 const b=await backend();for(const cb of b.callbacks.values())cb.success({docs:[]});assert.equal(b.writes,0);
 const fixture=vm.runInContext('batchSeed[0]',b.ctx);
 const wrap=data=>({id:data.id,data:()=>data});b.callbacks.get('trainingBatches').success({docs:[wrap({...fixture,seededAt:'time',order:0}),wrap({...fixture,id:'future'}),wrap({...fixture,id:'edited',progress:90})]});
 assert.equal(b.ctx.window.storeTrainerBackend.getRecords().batches.length,2);
 assert.equal(vm.runInContext('isUnchangedFixture({...batchSeed[0],progress:90},"batches")',b.ctx),false);
});
test('Trainer merges local sample rows with Firestore rows and blocks sample writes',async()=>{
 const samples={trainingBatches:[{id:'SAMPLE-BATCH',name:'Sample batch',status:'Upcoming'}],trainingSessions:[{id:'SAMPLE-SESSION',name:'Sample session',batchName:'Sample batch',roster:['A']}],trainingAssessments:[{id:'SAMPLE-ASSESSMENT',traineeName:'A',employeeId:'SAMPLE-EMPLOYEE',batchName:'Sample batch',trainingType:'Safety'}],trainingCertifications:[{id:'SAMPLE-EMPLOYEE',employeeId:'SAMPLE-EMPLOYEE'}],trainingCoaching:[{id:'SAMPLE-COACHING',traineeName:'A'}]};
 const b=await backend(name=>samples[name]||[]),api=b.ctx.window.storeTrainerBackend;
 b.callbacks.get('trainingBatches').success({docs:[{id:'LIVE-BATCH',data:()=>({name:'Live batch'})}]});
 for(const name of ['trainingSessions','trainingAssessments','trainingCertifications','trainingCoaching','trainingActivities'])b.callbacks.get(name).success({docs:[]});
 assert.deepEqual(Array.from(api.getRecords().batches,r=>r.id),['LIVE-BATCH','SAMPLE-BATCH']);
 assert.equal(api.getRecords().batches[0]._sample,undefined);
 assert.equal(api.getRecords().batches[1]._sample,true);
 await assert.rejects(api.addBatchNote('SAMPLE-BATCH','Sample batch','Note'),/read-only/);
 await assert.rejects(api.saveAttendance({sessionId:'SAMPLE-SESSION',trainees:['A']}),/read-only/);
 await assert.rejects(api.saveAssessment({assessmentId:'SAMPLE-ASSESSMENT',score:90}),/read-only/);
 await assert.rejects(api.certifyEmployee({employeeId:'SAMPLE-EMPLOYEE',score:90}),/read-only/);
 await assert.rejects(api.completeCoaching('SAMPLE-COACHING','Done'),/read-only/);
 assert.equal(b.writes,0);
});
test('Trainer certification requires persisted attendance, every score and completed retraining; repeats fail',async()=>{
 const b=await backend(),api=b.ctx.window.storeTrainerBackend;
 const input={employeeId:'E1',traineeName:'A',batchName:'Batch',score:90,crewRole:'Crew'};
 await assert.rejects(api.certifyEmployee(input),/not available/);
 b.docs.set('trainingAssessments/A1',{employeeId:'E1',batchName:'Batch',score:null,status:'Completed'});
 b.docs.set('trainingSessions/S1',{batchName:'Batch',attendance:[{traineeName:'A',status:'Present'}]});
 await assert.rejects(api.certifyEmployee(input),/all recorded assessments/);
 b.docs.get('trainingAssessments/A1').score=85;
 b.docs.get('trainingSessions/S1').attendance=[];await assert.rejects(api.certifyEmployee(input),/Verified present/);
 b.docs.get('trainingSessions/S1').attendance=[{traineeName:'A',status:'Present'}];
 b.docs.set('trainingCoaching/C1',{employeeId:'E1',batchName:'Batch',status:'Assigned'});await assert.rejects(api.certifyEmployee(input),/retraining/);
 b.docs.get('trainingCoaching/C1').status='Completed';const cert=await api.certifyEmployee(input);assert.equal(cert.assessmentScore,85);
 await assert.rejects(api.certifyEmployee(input),/already certified/);
 await assert.rejects(api.saveAssessment({assessmentId:'A1',score:null}),/Enter a training score/);
});
test('Trainer attendance validates roster uniqueness and assessment creation rejects a duplicate identity',async()=>{
 const b=await backend(),api=b.ctx.window.storeTrainerBackend;
 await assert.rejects(api.saveAttendance({sessionId:'S1',trainees:['A','A']}),/exactly once/);
 b.docs.set('trainingSessions/S1',{roster:['A','B']});await assert.rejects(api.saveAttendance({sessionId:'S1',trainees:['A']}),/roster changed/);
 await api.createAssessment({traineeName:'A',employeeId:'E1',batchName:'Batch',trainingType:'Safety'});
 b.callbacks.get('trainingAssessments').success({docs:[{id:'ASM-0001',data:()=>b.docs.get('trainingAssessments/ASM-0001')}]});
 await assert.rejects(api.createAssessment({traineeName:'A',employeeId:'E1',batchName:'Batch',trainingType:'Safety'}),/already exists/);
});
test('Trainer retraining completion requires a dated passing reassessment after assignment',async()=>{
 const b=await backend(),api=b.ctx.window.storeTrainerBackend;
 b.docs.set('trainingCoaching/C1',{employeeId:'E1',traineeName:'A',batchName:'Batch',assignedAt:'2026-11-10',status:'Assigned'});
 await assert.rejects(api.completeCoaching('C1','Verified practical reassessment'),/passing reassessments/);
 b.docs.set('trainingAssessments/A1',{employeeId:'E1',batchName:'Batch',status:'Completed',score:85,assessedAt:'2026-11-01'});
 await assert.rejects(api.completeCoaching('C1','Verified practical reassessment'),/passing reassessments/);
 b.docs.get('trainingAssessments/A1').assessedAt='2026-11-11';await api.completeCoaching('C1','Verified practical reassessment');
 assert.equal(b.docs.get('trainingCoaching/C1').status,'Completed');
 await assert.rejects(api.completeCoaching('C1','Duplicate'),/already completed|passing reassessments/);
});
test('Trainer dashboard only reports ready once every one of the seven live sources (six collections plus HR\'s applicant roster) has loaded',async()=>{
 const b=await backend(),api=b.ctx.window.storeTrainerBackend;
 const snapshotOf=key=>{let latest;api.onData(data=>{latest=data});return latest;};
 assert.equal(snapshotOf().ready,false,'nothing loaded yet');
 for(const name of ['trainingBatches','trainingSessions','trainingAssessments','trainingCertifications','trainingCoaching','trainingActivities']){
   b.callbacks.get(name).success({docs:[]});
 }
 // All six of Store Trainer's own collections are in, but HR's applicant
 // roster -- a 7th live source this dashboard also waits on -- has not.
 assert.equal(snapshotOf().ready,false,'must not report ready before hrApplicants, the 7th source, has loaded too');
 b.callbacks.get('hrApplicants').success({docs:[]});
 assert.equal(snapshotOf().ready,true,'ready once all seven sources, including hrApplicants, have reported');
});
test('Auto-synced pending assessment for an HR-assigned trainee uses the same Record ID convention as a manually created one',async()=>{
 const b=await backend(),api=b.ctx.window.storeTrainerBackend;
 for(const name of ['trainingSessions','trainingAssessments','trainingCertifications','trainingCoaching','trainingActivities']) b.callbacks.get(name).success({docs:[]});
 b.callbacks.get('trainingBatches').success({docs:[{id:'TRN-xyz',data:()=>({id:'TRN-xyz',name:'Pulilan New Hire Batch D'})}]});
 b.callbacks.get('hrApplicants').success({docs:[{id:'app1',data:()=>({id:'app1',name:'Roldan De Guzman',employeeId:'EMP-9001',batch:'TRN-xyz',position:'Crew'})}]});
 const synced=api.getRecords().assessments.find(a=>a.traineeName==='Roldan De Guzman');
 assert.ok(synced,'auto-synced placeholder assessment must exist once HR assigns the trainee to a real batch');
 const expected='PND-EMP-9001';
 assert.equal(synced.id,expected,'must follow createAssessment\'s exact id convention (identity, batch NAME, type) -- never a separate "hr-"-prefixed, batch-id-keyed scheme');
 assert.doesNotMatch(synced.id,/^hr-/,'must not carry the old inconsistent "hr-" prefix');
});
