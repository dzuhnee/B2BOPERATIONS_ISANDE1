import { db } from "./firebase.js?v=20261201-firestore";
import {
    collection,
    doc,
    serverTimestamp,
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
    incidents: "storeIncidents",
    clearances: "storeClearance",
    dailyReports: "storeDailyReports",
    operationalLogs: "storeOperationalLogs",
    correctiveActions: "storeCorrectiveActions"
};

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

async function start() {
    if (startPromise) return startPromise;
    startPromise = (async () => {
        currentUser = await requireRole("Store Manager");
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
