import { db } from "./firebase.js";
import {
    collection,
    doc,
    getDocs,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import {
    requireRole,
    watchCollection,
    saveRecord,
    logActivity
} from "./role-backend.js";

const BRANCH = { id: "BR-001", name: "Pulilan, Bulacan" };
const COLLECTIONS = {
    readiness: "storeReadiness",
    tasks: "storeTasks",
    issues: "storeIssues",
    clearances: "openingClearances",
    dailyReports: "dailyOperationsReports",
    operationalLogs: "operationalLogs",
    correctiveActions: "correctiveActions"
};

const SAMPLE_READINESS = [
    { id: "RDY-001", order: 1, requirement: "Equipment installation", category: "Equipment", owner: "Technical Team", mandatory: true, evidence: "Installation report", status: "Complete", remarks: "All major equipment installed and tested." },
    { id: "RDY-002", order: 2, requirement: "POS installation and testing", category: "Systems", owner: "IT Team", mandatory: true, evidence: "Test confirmation", status: "In Progress", remarks: "Terminal installed; final transaction test pending." },
    { id: "RDY-003", order: 3, requirement: "Facility preparation", category: "Facility", owner: "Contractor", mandatory: true, evidence: "Inspection photos", status: "Complete", remarks: "Dining, counter, utilities, and sanitation areas cleared." },
    { id: "RDY-004", order: 4, requirement: "Certified crew assignment", category: "Staffing", owner: "Store Trainer", mandatory: true, evidence: "Certification roster", status: "Complete", remarks: "Required deployment-ready crew have been certified and assigned." },
    { id: "RDY-005", order: 5, requirement: "Initial supply delivery confirmation", category: "Logistics", owner: "Logistics Team", mandatory: false, evidence: "Delivery receipt", status: "Complete", remarks: "Initial supplies delivered and acknowledged." },
    { id: "RDY-006", order: 6, requirement: "Exterior signage installation", category: "Facility", owner: "Contractor", mandatory: false, evidence: "Completion photo", status: "Pending", remarks: "Non-mandatory installation delayed; opening clearance is not blocked." }
];

const SAMPLE_TASKS = [
    { id: "TSK-001", order: 1, task: "Complete final POS transaction test", category: "Systems", owner: "IT Team", due: "Today", priority: "High", status: "In Progress" },
    { id: "TSK-002", order: 2, task: "Upload certified crew roster", category: "Staffing", owner: "Store Trainer", due: "Today", priority: "High", status: "Complete" },
    { id: "TSK-003", order: 3, task: "Install exterior branch signage", category: "Facility", owner: "Contractor", due: "Jul 22", priority: "Medium", status: "Pending" },
    { id: "TSK-004", order: 4, task: "Confirm utilities and internet stability", category: "Facility", owner: "Store Manager", due: "Jul 22", priority: "Medium", status: "Complete" },
    { id: "TSK-005", order: 5, task: "Prepare opening-day coordination brief", category: "Operations", owner: "Store Manager", due: "Jul 23", priority: "Low", status: "In Progress" }
];

const SAMPLE_ISSUES = [
    { id: "ISS-001", order: 1, title: "POS activation delayed", category: "Systems", owner: "IT Team", priority: "Critical", reported: "Jul 21, 9:10 AM", status: "In Progress", details: "Activation credentials have not yet been released." },
    { id: "ISS-002", order: 2, title: "Exterior signage installation delayed", category: "Facility", owner: "Contractor", priority: "High", reported: "Jul 20, 3:30 PM", status: "Open", details: "Installer rescheduled due to material delivery delay." },
    { id: "ISS-003", order: 3, title: "Air-conditioning test produced abnormal noise", category: "Equipment", owner: "Technical Team", priority: "Medium", reported: "Jul 19, 11:40 AM", status: "Resolved", details: "Loose panel was secured and the unit was retested." }
];

const SAMPLE_DAILY_REPORT = {
    id: "DOR-2026-0720-001", reportId: "DOR-2026-0720-001",
    branch: "BR-001 — Pulilan, Bulacan", reportingDate: "2026-07-20", submissionTime: "08:42",
    salesStatus: "Above Target", salesSummary: "₱128,450.00", attendancePresent: 18,
    attendanceScheduled: 19, checklistComplete: "Yes",
    managerNote: "Operations remained stable. The staffing gap was resolved before the evening peak.", saved: true
};
const SAMPLE_OPERATIONAL_LOGS = [
    { id: "LOG-0720-001", time: "07:00", activity: "Opening checklist and food-safety controls completed.", status: "Complete", evidence: "EV-0720-001" },
    { id: "LOG-0720-002", time: "10:30", activity: "Peak service period completed within target ticket time.", status: "Normal", evidence: "LOG-0720-003" },
    { id: "LOG-0720-003", time: "13:15", activity: "One crew member absent; reliever assigned.", status: "Resolved", evidence: "ATT-0720-001" },
    { id: "LOG-0720-004", time: "16:20", activity: "Cold-storage temperature verification completed.", status: "Compliant", evidence: "EV-0720-007" }
];

const records = Object.fromEntries(Object.keys(COLLECTIONS).map(key => [key, []]));
const listeners = new Set();
const unsubscribers = [];
let currentUser = null;
let startPromise = null;

function snapshotRecords() {
    return Object.fromEntries(Object.entries(records).map(([key, value]) => [key, [...value]]));
}

function notifyData() {
    const data = snapshotRecords();
    listeners.forEach(callback => {
        try { callback(data); }
        catch (error) { console.error("Store Manager data callback failed:", error); }
    });
}

async function seedReadinessIfEmpty() {
    const collectionRef = collection(db, COLLECTIONS.readiness);
    const existing = await getDocs(collectionRef);
    if (!existing.empty) return;

    // Deterministic IDs and an empty-collection check prevent duplicate demo rows.
    await Promise.all(SAMPLE_READINESS.map(record =>
        saveRecord(COLLECTIONS.readiness, record.id, {
            ...record,
            branchId: BRANCH.id,
            branchName: BRANCH.name,
            seededAt: serverTimestamp()
        }, currentUser)
    ));
}

async function seedTasksIfEmpty() {
    const collectionRef = collection(db, COLLECTIONS.tasks);
    const existing = await getDocs(collectionRef);
    if (!existing.empty) return;

    // Seed the demo task list only when the task collection has no records.
    await Promise.all(SAMPLE_TASKS.map(record =>
        saveRecord(COLLECTIONS.tasks, record.id, {
            ...record,
            branchId: BRANCH.id,
            branchName: BRANCH.name,
            seededAt: serverTimestamp()
        }, currentUser)
    ));
}

async function seedIssuesIfEmpty() {
    const collectionRef = collection(db, COLLECTIONS.issues);
    const existing = await getDocs(collectionRef);
    if (!existing.empty) return;

    // Seed the sample issue register only when the collection is empty.
    await Promise.all(SAMPLE_ISSUES.map(record =>
        saveRecord(COLLECTIONS.issues, record.id, {
            ...record,
            branchId: BRANCH.id,
            branchName: BRANCH.name,
            seededAt: serverTimestamp()
        }, currentUser)
    ));
}

async function seedPostLaunchSamplesIfEmpty() {
    const reportRef = collection(db, COLLECTIONS.dailyReports);
    const existingReports = await getDocs(reportRef);
    if (existingReports.empty) {
        await saveRecord(COLLECTIONS.dailyReports, SAMPLE_DAILY_REPORT.id, {
            ...SAMPLE_DAILY_REPORT, branchId: BRANCH.id, branchName: BRANCH.name,
            seededAt: serverTimestamp()
        }, currentUser);
    }

    const logRef = collection(db, COLLECTIONS.operationalLogs);
    const existingLogs = await getDocs(logRef);
    if (existingLogs.empty) {
        await Promise.all(SAMPLE_OPERATIONAL_LOGS.map(record =>
            saveRecord(COLLECTIONS.operationalLogs, record.id, {
                ...record, branchId: BRANCH.id, branchName: BRANCH.name,
                reportingDate: "2026-07-20", seededAt: serverTimestamp()
            }, currentUser)
        ));
    }
}

async function start() {
    if (startPromise) return startPromise;
    startPromise = (async () => {
        currentUser = await requireRole("Store Manager");
        await seedReadinessIfEmpty();
        await seedTasksIfEmpty();
        await seedIssuesIfEmpty();
        await seedPostLaunchSamplesIfEmpty();

        Object.entries(COLLECTIONS).forEach(([key, collectionName]) => {
            const unsubscribe = watchCollection(
                collectionName,
                [],
                data => {
                    records[key] = data;
                    notifyData();
                },
                error => console.error(`Failed to load ${collectionName}:`, error)
            );
            unsubscribers.push(unsubscribe);
        });
        return currentUser;
    })();
    return startPromise;
}

function onData(callback) {
    if (typeof callback !== "function") throw new Error("A valid data callback is required.");
    listeners.add(callback);
    callback(snapshotRecords());
    return () => listeners.delete(callback);
}

function collectionNameFor(key) {
    const name = COLLECTIONS[key];
    if (!name) throw new Error(`Unknown Store Manager record type: ${key}`);
    return name;
}

async function createRecord(key, data) {
    if (!currentUser) throw new Error("Store Manager backend has not started.");
    const collectionName = collectionNameFor(key);
    const recordRef = doc(collection(db, collectionName));
    const recordData = {
        ...data,
        id: recordRef.id,
        branchId: BRANCH.id,
        branchName: BRANCH.name,
        order: -Date.now(),
        createdAt: serverTimestamp(),
        createdBy: currentUser.email
    };
    await saveRecord(collectionName, recordRef.id, recordData, currentUser);
    await logActivity("storeManagerActivities", currentUser, {
        activity: "Record created", recordType: key, recordId: recordRef.id,
        summary: `${key} record created`
    }).catch(error => console.warn("Record saved, but activity logging failed:", error));
    return recordRef.id;
}

async function updateRecord(key, id, changes) {
    if (!currentUser) throw new Error("Store Manager backend has not started.");
    if (!id) throw new Error("Record ID is required.");
    if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
        throw new Error("Valid record changes are required.");
    }
    const collectionName = collectionNameFor(key);
    await saveRecord(collectionName, id, {
        ...changes,
        branchId: BRANCH.id,
        branchName: BRANCH.name
    }, currentUser);
    await logActivity("storeManagerActivities", currentUser, {
        activity: "Record updated", recordType: key, recordId: id,
        summary: `${key} record updated`
    }).catch(error => console.warn("Record updated, but activity logging failed:", error));
    return id;
}

window.storeManagerBackend = {
    start,
    onData,
    createRecord,
    updateRecord,
    getUser: () => currentUser,
    getBranch: () => ({ ...BRANCH }),
    collections: { ...COLLECTIONS }
};

start().catch(error => console.error("Store Manager backend initialization failed:", error));
