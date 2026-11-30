/** Rules integration checks against the local Firestore emulator only. */
const {test} = require('node:test');
const assert = require('node:assert/strict');
const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host || !/^(127\.0\.0\.1|localhost):\d+$/.test(host)) {
    throw new Error('Run through firebase emulators:exec; this test never targets production.');
}
const base = `http://${host}/v1/projects/demo-b2b-operations/databases/(default)/documents`;
const finance = 'carlo.lim@5joys.com';
const requirements = ['Projected investment', 'Expected return', 'Operating cost estimate', 'Financial feasibility', 'Budget availability'];
const token = email => {
    const encode = object => Buffer.from(JSON.stringify(object)).toString('base64url');
    const now = Math.floor(Date.now()/1000);
    return `${encode({alg:'none',typ:'JWT'})}.${encode({sub:email,user_id:email,email,email_verified:true,aud:'demo-b2b-operations',iss:'https://securetoken.google.com/demo-b2b-operations',iat:now,exp:now+3600,firebase:{sign_in_provider:'password'}})}.`;
};
function field(value) {
    if (value === null) return {nullValue:null};
    if (Array.isArray(value)) return {arrayValue:{values:value.map(field)}};
    if (typeof value === 'object') return {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([key,value])=>[key,field(value)]))}};
    if (typeof value === 'number') return Number.isInteger(value) ? {integerValue:String(value)} : {doubleValue:value};
    return {stringValue:value};
}
async function request(path, {email=finance, value, method=value ? 'PATCH' : 'GET'}={}) {
    return fetch(`${base}/${path}`,{method,headers:{'Content-Type':'application/json',...(email ? {Authorization:`Bearer ${token(email)}`} : {})},...(value ? {body:JSON.stringify({fields:field(value).mapValue.fields})} : {})});
}
function review(overrides={}) {
    return {proposalId:'finance-verification',site:'Emulator test only',status:'Approved',remarks:'Verified against test evidence.',checklist:Object.fromEntries(requirements.map(item=>[item,'Satisfied'])),financialAssessment:{projectedInvestment:1000000,annualNetReturn:200000,monthlyOperatingCost:50000,availableBudget:1200000,hurdleRate:15,evidence:'Emulator-only budget and forecast'},history:[],updatedBy:finance,...overrides};
}
test('Finance can save, read and amend a complete review', async()=>{
    const path='financeReviews/finance-verification';
    const original=review();
    let response=await request(path,{value:original});
    assert.equal(response.status,200,await response.text());
    response=await request(path);
    assert.equal(response.status,200);
    assert.equal((await response.json()).fields.financialAssessment.mapValue.fields.projectedInvestment.integerValue,'1000000');
    const amended=review({status:'Revision Requested',remarks:'Verify the revised forecast.',history:[{status:'Approved',remarks:original.remarks,financialAssessment:original.financialAssessment},{status:'Revision Requested',remarks:'Verify the revised forecast.'}]});
    response=await request(path,{value:amended});
    assert.equal(response.status,200,await response.text());
    response=await request(path);
    assert.equal((await response.json()).fields.history.arrayValue.values.length,2);
});
test('Firestore rejects incomplete, over-budget and below-hurdle approvals',async()=>{
    const original=review();
    const variants=[
        {financialAssessment:{...original.financialAssessment,projectedInvestment:0}},
        {financialAssessment:{...original.financialAssessment,availableBudget:500000}},
        {financialAssessment:{...original.financialAssessment,annualNetReturn:100000}},
        {financialAssessment:{...original.financialAssessment,evidence:''}},
        {financialAssessment:{...original.financialAssessment,monthlyOperatingCost:-1}},
        {checklist:{...original.checklist,'Expected return':'Not Reviewed'}},
        {remarks:''},
        {financialAssessment:null}
    ];
    for (const variant of variants) {
        const response=await request('financeReviews/invalid-approval',{value:review(variant)});
        assert.equal(response.status,403,JSON.stringify(variant)+' '+await response.text());
    }
});
test('Finance can request revision with unknown financial values',async()=>{
    const value=review({status:'Revision Requested',financialAssessment:{projectedInvestment:null,annualNetReturn:null,monthlyOperatingCost:null,availableBudget:null,hurdleRate:null,evidence:''}});
    const response=await request('financeReviews/incomplete-evidence',{value});
    assert.equal(response.status,200,await response.text());
});
test('Other roles and unauthenticated users cannot write Finance decisions',async()=>{
    for (const email of ['atty.maya.santos@5joys.com',null]) {
        const response=await request('financeReviews/unauthorized',{email,value:review({updatedBy:email || 'anonymous'})});
        assert.equal(response.status,403,await response.text());
    }
    const response=await request('financeReviews/finance-verification',{email:'atty.maya.santos@5joys.com'});
    assert.equal(response.status,403,await response.text());
});

test('actual Finance save function commits review and workflow together and rolls back denied updates',async()=>{
    const fs=require('node:fs');
    const {initializeApp,deleteApp}=require('firebase/app');
    const sdk=require('firebase/firestore');
    const app=initializeApp({projectId:'demo-b2b-operations',apiKey:'emulator-only'},'finance-rules-test');
    const db=sdk.getFirestore(app);
    const [hostname,port]=host.split(':');
    sdk.connectFirestoreEmulator(db,hostname,Number(port),{mockUserToken:token(finance)});
    const context={...sdk,db,window:{departmentRole:{config:{department:'Finance'},controller:{}}},console,ValidationError:Error,
        oneOf(value,choices){assert.ok(choices.includes(value));return value;},
        requiredText(value){assert.ok(value.trim());return value.trim();}};
    let source=fs.readFileSync('src/js/decision-backend.js','utf8').replace(/^import .*;\n/gm,'');
    source=source.slice(0,source.indexOf('async function saveSettingsSection'));
    const dependencies='db,window,console,ValidationError,oneOf,requiredText,collection,doc,getDoc,onSnapshot,runTransaction,serverTimestamp,updateDoc';
    context.save=new Function('deps', `const {${dependencies}}=deps;\n${source}\nsession={name:'Emulator reviewer',email:'${finance}'}; return saveDecision;`)(context);
    const save=id=>context.save({proposal:{id,site:'Emulator transaction test'},department:'Finance',requirements,status:'Approved',remarks:'Emulator verification only.',checklist:review().checklist,financialAssessment:review().financialAssessment});
    try {
        await sdk.setDoc(sdk.doc(db,'siteApplications','atomic-finance-test'),{location:'Emulator transaction test',latitude:14.9,longitude:120.8,workflowStatus:{finance:'Pending Review',legal:'Approved'}});
        await sdk.setDoc(sdk.doc(db,'financeReviews','sdk-sanity'),review());
        await sdk.updateDoc(sdk.doc(db,'siteApplications','atomic-finance-test'),{'workflowStatus.finance':'Under Review'});
        await save('atomic-finance-test');
        const application=await sdk.getDoc(sdk.doc(db,'siteApplications','atomic-finance-test'));
        assert.equal(application.data().workflowStatus.finance,'Approved');
        assert.equal(application.data().workflowStatus.legal,'Approved');
        const saved=await sdk.getDoc(sdk.doc(db,'financeReviews','atomic-finance-test'));
        assert.equal(saved.data().financialAssessment.projectedInvestment,1000000);
        assert.equal(saved.data().history.length,1);
        // Seed a legacy malformed application through the emulator admin interface only.
        const response=await fetch(`${base}/siteApplications/denied-atomic-test`,{method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields:field({location:'Legacy record missing coordinates'}).mapValue.fields})});
        assert.equal(response.status,200,await response.text());
        await assert.rejects(()=>save('denied-atomic-test'),error=>error.code==='permission-denied');
        assert.equal((await sdk.getDoc(sdk.doc(db,'financeReviews','denied-atomic-test'))).exists(),false);
    } finally {
        await sdk.terminate(db);
        await deleteApp(app);
    }
});
