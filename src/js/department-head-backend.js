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
    return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function mapApplication(application){
    const site = application.location || application.municipality || "Unnamed site";
    const department = document.body.dataset.department;
    const score = Number(application.aiAnalysis?.score ?? application.score ?? 0);
    const workflow = application.workflowStatus || {};
    const monthlyRent = Number(application.monthlyRent) || 0;

    // Looks for a page-scoped window.<Department>Provenance.isFixture() (e.g. EngineeringProvenance,
    // OperationsProvenance) -- only pages that load such a module tag/hide committed demo fixtures;
    // this is a no-op for every other department-head page.
    const provenance = department && window[`${department[0].toUpperCase()}${department.slice(1)}Provenance`];
    return {
        ...application.departmentProposal,
        _sample:Boolean(application._sample),
        unchangedFixture:Boolean(provenance?.isFixture(application)),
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
        score:Number.isFinite(score) ? score : 0,
        classification:score >= 85 ? "Highly Viable" : score >= 70 ? "Viable" : "Needs Further Review",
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
        documents:application.departmentProposal?.documents || [],
        history:application.departmentProposal?.history || [[
            "Business Development",
            application.submittedBy || "Business Development",
            "Submitted",
            "Proposal submitted for Finance, Legal, Engineering, and Operations review.",
            application.submittedDate || "Today"
        ]],
        workflowStatus:workflow,
        image:application.image || ""
    };
}

async function initialize(){
    const user = await waitForSignedInUser();
    if(!user){
        localStorage.removeItem("loggedInUser");
        location.href = "index.html";
        return;
    }

    onSnapshot(collection(db, "siteApplications"), snapshot=>{
        const live=snapshot.docs.map(item=>({...item.data(),id:item.id}))
            .filter(item=>!item._demo || item.updatedBy || item.createdBy);
        const liveIds=new Set(live.map(item=>item.id));
        const samples=demoRows('siteApplications').filter(item=>!liveIds.has(item.id))
            .map(item=>({...structuredClone(item),_sample:true}));
        const applications = [...live,...samples]
            .map(mapApplication)
            .sort((left, right)=>right.submitted.localeCompare(left.submitted));
        window.departmentHeadController?.setApplications(applications);
    }, error=>{
        console.error("Could not load department proposals from Firebase:", error);
        window.departmentHeadController?.setLoadError("Could not load proposals from Firebase.");
    });
}

initialize().catch(error=>{
    console.error("Could not connect department dashboards to Firebase:", error);
    window.departmentHeadController?.setLoadError("Could not connect to Firebase. Please reload to retry.");
});
