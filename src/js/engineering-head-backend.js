/* ==========================================================
   BEE-TO-BEE OPERATIONS
   ENGINEERING HEAD — FIRESTORE BACKEND (IG2S5-41)

   Firestore layout:
   - engineeringReviews/{proposalId}   current Engineering decision, requirement
                                 checklist, and the Engineering decision history
   - siteApplications/{id}       workflowStatus.engineering is updated when the
                                 proposal matches a Business Development
                                 application (shown on Executive Management)
   - userSettings/{uid}          Settings section values

   js/engineering-head.js renders the shared department-head dashboard from the
   bundled proposals; this module overlays the persisted Engineering state on top
   and re-renders whenever it changes.
========================================================== */

import { db } from "./firebase.js?v=20261201-firestore";
import {
    doc,
    getDoc,
    runTransaction,
    serverTimestamp,
    updateDoc
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import {
    ValidationError,
    applySettingsForm,
    describeError,
    loadSettings,
    oneOf,
    readSettingsForm,
    requireRole,
    requiredText,
    saveSettings,
    watchCollection
} from "./role-backend.js";

const REVIEWS = "engineeringReviews";
const DECISIONS = ["Approved", "Revision Requested", "Rejected"];
const CHECKLIST_OPTIONS = ["Not Reviewed", "Satisfied", "Needs Clarification", "Incomplete", "Not Applicable"];
const BLOCKING_CHECKLIST_VALUES = ["Not Reviewed", "Needs Clarification", "Incomplete"];

const engineeringHead = window.engineeringHead;
const proposals = window.departmentHeadData.proposals;
// Bundled state of every proposal, restored when it has no saved Engineering review.
const seedState = new Map(proposals.map(proposal=>[proposal.id, {
    status:proposal.status,
    history:structuredClone(proposal.history)
}]));

let session = null;
let savedSettings = null;

function formatDecisionTime(iso){
    const date = new Date(iso);
    if(Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("en-US", {
        month:"short", day:"numeric", year:"numeric", hour:"numeric", minute:"2-digit"
    }).format(date);
}

/** Overlays saved Engineering reviews onto the in-memory proposals. */
function applyReviews(reviews){
    const byId = new Map(reviews.map(review=>[review.id, review]));
    proposals.forEach(proposal=>{
        if(proposal._sample) return;
        const seed = seedState.get(proposal.id) || {
            status:proposal.status || "Pending Review",
            history:proposal.history || []
        };
        const review = byId.get(proposal.id);
        proposal.status = review?.status || seed.status;
        proposal.checklists = review?.checklist ? { Engineering:review.checklist } : {};
        proposal.history = [
            ...structuredClone(seed.history),
            ...(review?.history || []).map(entry=>[
                "Engineering",
                entry.reviewer,
                entry.status,
                entry.remarks,
                formatDecisionTime(entry.decidedAt)
            ])
        ];
    });
    engineeringHead.controller.refresh();
}

function validateDecision({ proposal, department, requirements, status, remarks, checklist }){
    if(department !== "Engineering") throw new ValidationError("Only Engineering decisions can be saved from this dashboard.");
    if(proposal?._sample) throw new ValidationError('Sample proposals are read-only.');
    if(!proposals.some(item=>item.id === proposal?.id)) throw new ValidationError("This proposal no longer exists.");
    oneOf(status, DECISIONS, "Decision");
    const cleanRemarks = requiredText(remarks, "Remarks", 1000);

    const cleanChecklist = {};
    requirements.forEach(requirement=>{
        cleanChecklist[requirement] = oneOf(checklist?.[requirement], CHECKLIST_OPTIONS, `${requirement} status`);
    });
    if(status === "Approved"){
        const open = requirements.filter(requirement=>BLOCKING_CHECKLIST_VALUES.includes(cleanChecklist[requirement]));
        if(open.length){
            throw new ValidationError(`Resolve these requirements before approving: ${open.join(", ")}.`);
        }
    }
    return { remarks:cleanRemarks, checklist:cleanChecklist };
}

/** Mirrors the decision onto the matching Business Development application. */
async function syncSiteApplication(proposal, status){
    const ref = doc(db, "siteApplications", proposal.id);
    const snapshot = await getDoc(ref);
    if(!snapshot.exists()) return false;

    const application = snapshot.data();

    // Bundled IDs overlap between data sets, so also require the same site.
    const sameSite =
        application.location === proposal.site ||
        application.municipality === proposal.location;

    if(!sameSite) return false;

    await updateDoc(ref, {
        "workflowStatus.engineering": status,
        engineeringUpdatedAt: serverTimestamp(),
        engineeringUpdatedBy: session.email
    });

    return true;
}

async function saveDecision(decision){
    if(!session) throw new ValidationError("Loading reviews. Try again in a moment.");
    const { proposal, status } = decision;
    const { remarks, checklist } = validateDecision(decision);
    const entry = {
        reviewer:session.name,
        status,
        remarks,
        decidedAt:new Date().toISOString(),
        decidedBy:session.email
    };

    await runTransaction(db, async transaction=>{
        const ref = doc(db, REVIEWS, proposal.id);
        const existing = await transaction.get(ref);
        const history = existing.exists() ? existing.data().history || [] : [];
        transaction.set(ref, {
            proposalId:proposal.id,
            site:proposal.site,
            location:proposal.location,
            status,
            remarks,
            checklist,
            history:[...history, entry],
            updatedAt:serverTimestamp(),
            updatedBy:session.email
        });
    });

    try{
        const synced = await syncSiteApplication(proposal, status);
        return {
            message:synced
                ? `Engineering decision saved: ${proposal.site} is ${status.toLowerCase()}. Executive Management is updated.`
                : `Engineering decision saved: ${proposal.site} is ${status.toLowerCase()}.`
        };
    }catch(error){
        console.error("Engineering decision saved, but the site application was not updated:", error);
        return { message:`Engineering decision saved, but the site application status could not be updated (${describeError(error, "update it")}).` };
    }
}

async function saveSettingsSection(button){
    if(!session){
        window.B2B.toast("Loading reviews. Try again in a moment.");
        return;
    }
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "Saving…";
    try{
        const settings = readSettingsForm(document.getElementById("pageContent"));
        await saveSettings(session, settings);
        savedSettings = settings;
        window.B2B.toast("Settings applied for this page only.");
    }catch(error){
        if(!(error instanceof ValidationError)) console.error("Could not save settings:", error);
        window.B2B.toast(describeError(error, "save your settings"), 'error');
    }finally{
        button.disabled = false;
        button.textContent = label;
    }
}

async function initialize(){
    session = await requireRole("Engineering Head");

    engineeringHead.config.backend = {
        saveDecision,
        describeError:error=>describeError(error, "save this decision"),
        saveSettings:saveSettingsSection,
        afterRender:(section, root)=>{
            if(section === "settings") applySettingsForm(root, savedSettings);
        }
    };

    loadSettings(session).then(settings=>{ savedSettings = settings; })
        .catch(error=>console.error("Could not load settings:", error));

    // No seed: proposals without a saved review keep their bundled state.
    watchCollection(REVIEWS, [], applyReviews, error=>{
        console.error("Could not load engineering reviews:", error);
        window.B2B.toast(describeError(error, "load saved engineering decisions"), 'error');
    });
}

initialize().catch(error=>{
    console.error("Could not connect the Engineering Head dashboard to Firebase:", error);
    window.B2B.toast("Could not load decisions. Reload this page.");
});
