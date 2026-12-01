import { requireRole } from "./role-backend.js";
import { auth, firestoreDb as db } from "./firebase.js?v=20261201-firestore";
import { collection, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { demoRows } from './demo-data.js';

// Waits for Firebase's persisted session to finish rehydrating before reading
// auth.currentUser, instead of trusting the first onAuthStateChanged callback
// (which can fire with a transient null on a freshly-opened tab).
async function waitForSignedInUser(){
    await auth.authStateReady();
    return auth.currentUser;
}

function formatDate(value){
    if(!value) return "";
    const date = value?.toDate ? value.toDate() : new Date(value);
    return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
}

function mapApplication(application){
    const site = application.location || application.municipality || "Unnamed site";
    const department = document.body.dataset.department;
    const score = Number(application.aiAnalysis?.score ?? application.score ?? NaN);
    const workflow = application.workflowStatus || {};
    const monthlyRent = Number(application.monthlyRent) || 0;

    return {
        ...application.departmentProposal,
        _sample:Boolean(application._sample),
        unchangedFixture:window.OperationsProvenance.isFixture(application),
        hasUploadedEvidence:evidenceUnknown || evidenceIds.has(application.id),
        id:application.id,
        site,
        // Real figures Business Development already collects, surfaced here so
        // every department (not just Finance) can see them instead of needing
        // to open a separate PDF. 0/empty means not provided, not "zero cost".
        financialAssessment: application.financialAssessment || application.departmentProposal?.financialAssessment || null,
        monthlyRent,
        annualLeaseExposure:monthlyRent * 12,
        leaseTerm:application.leaseTerm || "",
        lotArea:Number(application.lotArea) || 0,
        floorArea:Number(application.floorArea) || 0,
        frontage:Number(application.frontage) || 0,
        parkingSlots:Number(application.parkingSlots) || 0,
        propertyType:application.propertyType || "",
        leaseAffordabilityScore:Number.isFinite(Number(application.aiAnalysis?.lease)) ? Number(application.aiAnalysis.lease) : null,
        propertySuitabilityScore:Number.isFinite(Number(application.aiAnalysis?.property)) ? Number(application.aiAnalysis.property) : null,
        location:[application.municipality, application.province].filter(Boolean).join(", ") || application.municipality || "Location not provided",
        submittedBy:application.submittedBy || "Business Development",
        score:Number.isFinite(score) ? score : null,
        classification:!Number.isFinite(score) ? "Not available" : score >= 85 ? "Highly Viable" : score >= 70 ? "Viable" : "Needs Further Review",
        stage:department ? `${department[0].toUpperCase()}${department.slice(1)}` : "Legal",
        status:workflow[department] || "Pending Review",
        submitted:formatDate(application.submittedDate || application.createdAt),
        deadline:formatDate(application.deadline),
        opening:application.openingDate || "To be determined",
        address:application.formattedAddress || [site, application.municipality, application.province].filter(Boolean).join(", "),
        strengths:application.recommendation || "Proposal submitted for cross-department review.",
        risks:application.risks || "Department review is pending.",
        recommendations:application.recommendation || "Review the proposal and supporting site information.",
        // Real uploads (site photo, land titles) are listed by department-head-dashboard.js.
        documents:[],
        history:application.departmentProposal?.history || [],
        workflowStatus:workflow,
        image:application.image || ""
    };
}

async function initialize(){
    await requireRole("Operations Head");
    const user = await waitForSignedInUser();
    if(!user){
        localStorage.removeItem("loggedInUser");
        location.href = "index.html";
        return;
    }

    unsubscribers.forEach(unsubscribe=>unsubscribe());
    unsubscribers = [];
    let latest = null;
    const publish = () => {if(latest) window.departmentHeadController?.setApplications(latest.map(mapApplication).sort((a,b)=>b.submitted.localeCompare(a.submitted)));};
    unsubscribers.push(onSnapshot(collection(db,"siteDocuments"), snapshot=>{
        evidenceUnknown = false;
        evidenceIds = new Set(snapshot.docs.map(item=>item.data().applicationId));
        publish();
    }, error=>{evidenceIds = new Set(); evidenceUnknown = true; publish();}));
    unsubscribers.push(onSnapshot(collection(db,"siteApplications"), snapshot=>{
        const live=snapshot.docs.map(item=>({...item.data(),id:item.id}))
            .filter(item=>!item._demo || item.updatedBy || item.createdBy);
        const liveIds=new Set(live.map(item=>item.id));
        latest=[...live,...demoRows('siteApplications').filter(item=>!liveIds.has(item.id))
            .map(item=>({...structuredClone(item),_sample:true}))];
        publish();
    }, error=>window.departmentHeadController?.setLoadError("Could not load Operations proposals. Retry loading reviews.")));

}

let unsubscribers = [];
let evidenceIds = new Set();
let evidenceUnknown = true;
window.retryOperationsApplications = () => initialize().catch(error => window.departmentHeadController?.setLoadError("Could not connect to Firebase. Retry loading reviews."));
initialize().catch(error=>{
    console.error("Could not connect department dashboards to Firebase:", error);
    window.departmentHeadController?.setLoadError("Could not connect to Firebase. Please reload to retry.");
});
