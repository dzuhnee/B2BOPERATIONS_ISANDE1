/* Business Development: no automatic seeding; existing fixtures are hidden only
   when every field matches the bundled source and no uploaded evidence exists. */
import { auth, db } from './firebase.js';
import { collection, doc, getDoc, getDocs, runTransaction, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const fixtures = structuredClone(window.businessDevelopmentData);
const localData = window.businessDevelopmentData;
Object.assign(localData,{applications:[],archives:[],stats:{},alerts:[],recommendations:{},aiInsights:[],locationDatabase:[]});
window.bdLoadState = 'loading';
async function loadBusinessDevelopmentData(){
    window.bdLoadState = 'loading';
    await auth.authStateReady();
    if (auth.currentUser?.email?.toLowerCase() !== 'sophia.ramirez@5joys.com') throw new Error('Sign in with the Business Development account to load site applications.');
    const [applications,archives,documents,dashboard] = await Promise.all([
        getDocs(collection(db,'siteApplications')),getDocs(collection(db,'siteArchives')),getDocs(collection(db,'siteDocuments')),getDoc(doc(db,'businessDevelopment','dashboard'))
    ]);
    const evidenceIds = new Set(documents.docs.map(d=>d.data().applicationId));
    const records = snapshot => snapshot.docs.map(d=>({...d.data(),id:d.id}));
    const filter = (snapshot,source) => records(snapshot).filter(r=>!window.BDUI.isFixture(r,source,evidenceIds));
    localData.applications = filter(applications,fixtures.applications || []).sort((a,b)=>(window.BDUI.submissionDay(b)||'').localeCompare(window.BDUI.submissionDay(a)||''));
    localData.archives = filter(archives,fixtures.archives || []);
    const recommendations=dashboard.exists() ? dashboard.data().recommendations || {} : {};
    localData.recommendations=Object.fromEntries(Object.entries(recommendations).filter(([,items])=>Array.isArray(items)).map(([key,items])=>[key,items.filter(item=>localData.applications.some(r=>r.id===item.id))]));
    for (const record of localData.applications) record.documentCount=documents.docs.filter(d=>d.data().applicationId===record.id).length;
    window.bdLoadState='ready';
    return localData;
}
async function saveSiteProposal(application){
    if (auth.currentUser?.email?.toLowerCase() !== 'sophia.ramirez@5joys.com') throw new Error('Your Business Development session expired. Sign in again.');
    return runTransaction(db,async transaction=>{
        const ref=doc(db,'siteApplications',application.id);
        const existing=await transaction.get(ref);
        // An identical retry is safe; never overwrite an application or its approvals.
        if (existing.exists()) {
            if (existing.data().submissionToken === application.submissionToken && existing.data().createdBy === auth.currentUser.uid) {
                const persisted=existing.data();
                const changed=Object.keys(application).filter(key=>!['workflowStatus','submittedAt','submittedDate'].includes(key)).some(key=>JSON.stringify(persisted[key])!==JSON.stringify(application[key]));
                if(changed)throw new Error('This application was already saved with different details. Refresh applications to inspect the saved version. Your current draft is retained.');
                return {isNew:false,application:{...persisted,id:application.id}};
            }
            throw new Error('This application ID is already in use. Your draft has been retained.');
        }
        transaction.set(ref,{...application,workflowStatus:{legal:'Pending Review',engineering:'Pending Review',finance:'Pending Review',operations:'Pending Review'},createdAt:serverTimestamp(),createdBy:auth.currentUser.uid});
        return {isNew:true};
    });
}
const ready=loadBusinessDevelopmentData().catch(error=>{window.bdLoadState='error';throw error;});
window.bdBackend={ready,reload:()=>loadBusinessDevelopmentData().catch(error=>{window.bdLoadState='error';throw error;}),saveSiteProposal};
