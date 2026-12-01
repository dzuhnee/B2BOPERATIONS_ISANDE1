const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('all demo registers have distinct records and coherent links', async () => {
  const {demoRows,demoLocations} = await import('../../src/js/demo-data.js');
  const names = [
    'areaBranches','areaDailyReports','areaIncidents','areaCorrectiveActions','areaPerformance',
    'supplyDeliveries','siteApplications','siteArchives','storeReadiness','storeTasks',
    'storeIssues','storeIncidents','storeOperationalLogs','storeDailyReports',
    'storeCorrectiveActions','trainingBatches','trainingSessions','trainingAssessments',
    'trainingCertifications','trainingCoaching','hrApplicants','hrBatches'
  ];
  for (const name of names) {
    const rows = demoRows(name);
    assert.ok(rows.length >= 70, `${name} has ${rows.length} rows`);
    assert.equal(new Set(rows.map(row=>row.id)).size,rows.length,`${name} duplicate IDs`);
    assert.ok(rows.every(row=>row._demo && row.demoLabel),`${name} lacks demo labels`);
    assert.ok(rows.every(row=>!row.id.startsWith('DEMO-')),`${name} exposes demo-prefixed IDs`);
  }
  const areaBranches = demoRows('areaBranches');
  assert.equal(new Set(areaBranches.map(row=>row.name)).size,areaBranches.length,'area branches need distinct names');
  assert.ok(areaBranches.every(row=>!/· Unit \d+/u.test(row.name)),'area branch names expose numbered units');
  const incidents = demoRows('storeIncidents');
  assert.equal(incidents.length,70,'Area Manager sample incident register should have 70 incidents');
  assert.ok(incidents.every(row=>row.priority==='High' && row.status!=='Resolved'),
    'the 70 sample incidents should account for the 70 Needs Attention incident cards');
  const applicants = demoRows('hrApplicants');
  assert.ok(applicants.every(row=>row.email.endsWith('@example.com')));
  const batchIds = new Set(demoRows('hrBatches').map(row=>row.id));
  assert.ok(applicants.filter(row=>row.batch!=='—').every(row=>batchIds.has(row.batch)));
  const sites = demoRows('siteApplications');
  assert.ok(sites.every(row=>(row.status==='Approved')===Object.values(row.workflowStatus).every(status=>status==='Approved')));
  assert.ok(sites.every(row=>demoLocations.some(([label,lat,lng])=>
    row.province===label.split(', ')[1] && Math.abs(row.latitude-lat)<0.02 && Math.abs(row.longitude-lng)<0.02)));
  assert.ok(demoRows('siteArchives').every(row=>sites.some(site=>site.id===row.sourceApplicationId)));
  for (const branchId of ['BR-001','BR-006']) {
    for (const name of ['storeReadiness','storeTasks','storeIssues','storeOperationalLogs','storeDailyReports','storeCorrectiveActions'])
      assert.ok(demoRows(name).filter(row=>row.branchId===branchId).length>=70,`${name} has fewer than 70 rows for ${branchId}`);
  }
  for (const branch of ['Pulilan, Bulacan','Mexico, Pampanga'])
    assert.ok(demoRows('supplyDeliveries').filter(row=>row.branch===branch).length>=70);
  assert.ok(demoRows('supplyDeliveries').filter(row=>['Incomplete','Delayed','Damaged'].includes(row.status)).length>=70,
    'Supplier issue register has fewer than 70 rows');
  assert.ok(demoRows('trainingAssessments').filter(row=>row.status==='Completed').length>=70,
    'Certification status register has fewer than 70 assessed trainees');
});

test('all role dashboards show the sample notice; only the site-proposal pipeline uses real Firestore', () => {
  const root=path.resolve(__dirname,'../..','src');
  for(const role of ['area-manager','business-development','department-head','engineering-head','executive-management','finance-head','hr-specialist','legal-head','operations-head','store-manager','store-trainer','supply-chain'])
    assert.match(fs.readFileSync(path.join(root,`${role}.html`),'utf8'),/js\/demo-notice\.js/,`${role} has no demo notice`);
  // siteApplications/siteArchives/siteDocuments/businessDevelopment persist to
  // real Cloud Firestore so a proposal Business Development creates is
  // genuinely shared with every role that reads it; everything else (HR,
  // Store Trainer, Store Manager, Supply Chain, Area Manager's own data,
  // department *Reviews, executiveReviews, settings...) stays on the local
  // demo store. Keep this list in sync with that intentional split.
  const realFirestoreFiles = new Set([
    'firebase.js','business-development-backend.js','department-head-backend.js',
    'legal-head-backend.js','decision-backend.js','operations-head-backend.js',
    'operations-head-decision.js','executive-management-backend.js',
    'site-documents.js','area-manager.js'
  ]);
  for(const name of fs.readdirSync(path.join(root,'js')).filter(name=>name.endsWith('.js'))){
    const matches = /firebase-firestore\.js/.test(fs.readFileSync(path.join(root,'js',name),'utf8'));
    if(realFirestoreFiles.has(name)) assert.ok(matches,`${name} should use real Firestore for the site-proposal pipeline`);
    else assert.ok(!matches,`${name} still imports Firestore`);
  }
  assert.doesNotMatch(fs.readFileSync(path.join(root,'js','business-development.js'),'utf8'),/fetch\s*\(\s*`?\/api\/viability/);
  const store=fs.readFileSync(path.join(root,'js','store-manager.js'),'utf8');
  assert.match(store,/Corrective Action Register/);
  assert.match(store,/data-edit-corrective/);
});

test('demo collection edits stay in memory and notify subscribers', async () => {
  const local = await import('../../src/js/demo-firestore.js');
  const db={};const collection=local.collection(db,'storeTasks');
  let latest;
  const unsubscribe=local.onSnapshot(collection,snapshot=>{latest=snapshot.size});
  // The initial snapshot now resolves through an async IndexedDB-hydration
  // check (a real async hop, not a single microtask), so poll instead of
  // assuming a fixed number of microtask ticks.
  await new Promise(resolve=>{const check=()=>latest!==undefined?resolve():setTimeout(check,0);check();});
  assert.equal(latest,160);
  const row=(await local.getDocs(collection)).docs[0];
  await local.updateDoc(local.doc(db,'storeTasks',row.id),{status:'Complete'});
  assert.equal((await local.getDoc(local.doc(db,'storeTasks',row.id))).data().status,'Complete');
  unsubscribe();
});
