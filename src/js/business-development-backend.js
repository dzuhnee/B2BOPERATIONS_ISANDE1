/* Business Development: no automatic seeding; existing fixtures are hidden only
   when every field matches the bundled source and no uploaded evidence exists. */
import { auth, db } from './firebase.js?v=20261201-firestore';
import { collection, doc, getDoc, getDocs, runTransaction, serverTimestamp, setDoc } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { demoRows } from './demo-data.js';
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
    const liveApplications=filter(applications,fixtures.applications || []);
    const liveArchives=filter(archives,fixtures.archives || []);
    const samples=(kind,live)=>{
        const liveIds=new Set(live.map(record=>record.id));
        const generated=demoRows(kind==='applications'?'siteApplications':'siteArchives');
        return [...(fixtures[kind] || []),...generated].filter(record=>!liveIds.has(record.id))
            .map(record=>({...structuredClone(record),_sample:true}));
    };
    localData.applications=[...liveApplications,...samples('applications',liveApplications)]
      .sort((a,b)=>(window.BDUI.submissionDay(b)||'').localeCompare(window.BDUI.submissionDay(a)||''));
    localData.archives=[...liveArchives,...samples('archives',liveArchives)];
    const recommendations=dashboard.exists() ? dashboard.data().recommendations || {} : {};
    localData.recommendations=Object.fromEntries(Object.entries(recommendations).filter(([,items])=>Array.isArray(items)).map(([key,items])=>[key,items.filter(item=>localData.applications.some(r=>r.id===item.id)).map(item=>({...item,group:key}))]));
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
                if(changed)throw new Error('This application was already saved with different details. Reload the page to inspect the saved version. Your current draft is retained.');
                return {isNew:false,application:{...persisted,id:application.id}};
            }
            throw new Error('This application ID is already in use. Your draft has been retained.');
        }
        transaction.set(ref,{...application,workflowStatus:{legal:'Pending Review',engineering:'Pending Review',finance:'Pending Review',operations:'Pending Review'},createdAt:serverTimestamp(),createdBy:auth.currentUser.uid});
        return {isNew:true};
    });
}
// Lets Business Development correct its own proposal (e.g. the site photo) while it still
// reads "Pending Review" everywhere. Once any department has acted, the record they reviewed
// must stay exactly as reviewed, so the update is refused rather than silently diverging from it.
async function updateSiteProposal(application){
    if (auth.currentUser?.email?.toLowerCase() !== 'sophia.ramirez@5joys.com') throw new Error('Your Business Development session expired. Sign in again.');
    if(localData.applications.find(item=>item.id===application.id)?._sample) throw new Error('Sample proposals are read-only. Create a new proposal to save to Firestore.');
    return runTransaction(db,async transaction=>{
        const ref=doc(db,'siteApplications',application.id);
        const existing=await transaction.get(ref);
        if (!existing.exists()) throw new Error('This proposal no longer exists. Reload the page.');
        const persisted=existing.data();
        if (persisted.createdBy !== auth.currentUser.uid) throw new Error('You can only edit proposals your account submitted.');
        const workflow=persisted.workflowStatus || {};
        if (['legal','engineering','finance','operations'].some(dept=>workflow[dept] && workflow[dept]!=='Pending Review')) {
            throw new Error('A department has already reviewed this proposal, so it can no longer be edited.');
        }
        const {id,submissionToken,workflowStatus,submittedAt,createdAt,createdBy,...editable}=application;
        transaction.update(ref,{...editable,updatedAt:serverTimestamp()});
        return {application:{...persisted,...editable,id:application.id}};
    });
}
async function archiveSite(siteId, reason){
    if (auth.currentUser?.email?.toLowerCase() !== 'sophia.ramirez@5joys.com') throw new Error('Your Business Development session expired. Sign in again.');
    const application=localData.applications.find(item=>item.id===siteId);
    if(!application) throw new Error('This application is no longer available. Reload the page.');
    if(application._sample) throw new Error('Sample proposals are read-only.');
    if(!String(reason||'').trim()) throw new Error('Enter an archive reason.');
    const archived={...application,reason:String(reason).trim(),archivedDate:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila'}).format(new Date()),archivedBy:auth.currentUser.uid};
    await setDoc(doc(db,'siteArchives',siteId),{...archived,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});
    await loadBusinessDevelopmentData();
    return archived;
}
async function saveRecommendations(recommendations){
    if (auth.currentUser?.email?.toLowerCase() !== 'sophia.ramirez@5joys.com') throw new Error('Your Business Development session expired. Sign in again.');
    const sampleIds=new Set(localData.applications.filter(item=>item._sample).map(item=>item.id));
    if(Object.values(recommendations||{}).some(items=>Array.isArray(items)&&items.some(item=>sampleIds.has(item.id))))
        throw new Error('Sample proposals are read-only.');
    const allowed=new Set(localData.applications.filter(item=>!item._sample).map(item=>item.id));
    const cleaned=Object.fromEntries(['highPotential','needsValidation','rejected'].map(key=>[key,(Array.isArray(recommendations?.[key])?recommendations[key]:[]).filter(item=>allowed.has(item.id)).map(item=>({id:item.id,reason:String(item.reason||'').trim().slice(0,1000)}))]));
    await setDoc(doc(db,'businessDevelopment','dashboard'),{recommendations:cleaned,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid},{merge:true});
    localData.recommendations=cleaned;
}
const ready=loadBusinessDevelopmentData().catch(error=>{window.bdLoadState='error';throw error;});
window.bdBackend={ready,reload:()=>loadBusinessDevelopmentData().catch(error=>{window.bdLoadState='error';throw error;}),saveSiteProposal,updateSiteProposal,archiveSite,saveRecommendations};
