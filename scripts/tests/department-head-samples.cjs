const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

async function loadBackend(file,department){
  const listeners=new Map();
  const published=[];
  const sample={id:'SITE-001',_demo:true,siteName:'Fictional site',location:'Fictional site',municipality:'Pulilan',province:'Bulacan',submittedDate:'2026-11-01',aiAnalysis:{score:85},workflowStatus:{finance:'Pending Review',operations:'Pending Review'}};
  const context={
    window:{departmentHeadController:{setApplications:rows=>published.push(rows)},OperationsProvenance:{isFixture:()=>false}},
    document:{body:{dataset:{department}}},
    auth:{currentUser:{email:'reviewer@example.com'},authStateReady:async()=>{}},
    requireRole:async()=>({name:'Reviewer'}),
    localStorage:{removeItem(){}},location:{},console,Date,Intl,Set,structuredClone,
    db:{},collection:(_,name)=>name,onSnapshot:(name,callback)=>{listeners.set(name,callback);return()=>{}},
    demoRows:name=>name==='siteApplications'?[sample]:[]
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(file,'utf8').replace(/^import .*;\n/gm,''),context);
  await new Promise(resolve=>setImmediate(resolve));
  return {listeners,published,sample};
}

for(const [file,department] of [['src/js/department-head-backend.js','finance'],['src/js/operations-head-backend.js','operations']]){
  test(`${department} Head shows local samples beside live proposals and prefers edited Firestore records`,async()=>{
    const {listeners,published,sample}=await loadBackend(file,department);
    if(department==='operations')listeners.get('siteDocuments')({docs:[]});
    const live={id:'LIVE',location:'Real site',submittedDate:'2026-12-01',createdBy:'reviewer'};
    const doc=record=>({id:record.id,data:()=>record});
    listeners.get('siteApplications')({docs:[doc(live),doc(sample)]});
    let rows=published.at(-1);
    assert.deepEqual(Array.from(rows,row=>row.id),['LIVE','SITE-001']);
    assert.equal(rows[0]._sample,false);
    assert.equal(rows[1]._sample,true);
    listeners.get('siteApplications')({docs:[doc(live),doc({...sample,siteName:'Edited site',updatedBy:'reviewer'})]});
    rows=published.at(-1);
    assert.equal(rows.find(row=>row.id==='SITE-001')._sample,false);
  });
}
