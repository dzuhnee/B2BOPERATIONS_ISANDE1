
import { db } from "./firebase.js";

import {
    doc,
    collection,
    getDoc,
    getDocs
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import {
    requireRole,
    watchCollection,
    saveRecord,
    logActivity,
    loadSettings,
    saveSettings,
    readSettingsForm,
    applySettingsForm,
    requiredText,
    optionalText,
    wholeNumber,
    describeError
} from "./role-backend.js";

const COLLECTIONS = {
    batches: "trainingBatches",
    sessions: "trainingSessions",
    assessments: "trainingAssessments",
    certifications: "trainingCertifications",
    coaching: "trainingCoaching",
    activities: "trainingActivities"
};

let currentUser = null;
let started = false;

const listeners = [];

const records = {
    batches: [],
    sessions: [],
    assessments: [],
    certifications: [],
    coaching: [],
    activities: []
};

/* ---------- Data and error handling ---------- */

function notifyData() {
    window.dispatchEvent(new CustomEvent("storetrainer:data", {
        detail: { ...records }
    }));
}

function handleError(error, action) {
    console.error(`Store Trainer: ${action}`, error);

    window.dispatchEvent(new CustomEvent("storetrainer:error", {
        detail: describeError(error, action)
    }));
}

async function recordActivity(action, details) {
    await logActivity(COLLECTIONS.activities, currentUser, {
        action,
        details,
        role: "Store Trainer"
    });
}

async function createRecord(collectionName, data) {
    const reference = doc(collection(db, collectionName));

    await saveRecord(collectionName, reference.id, {
        ...data,
        createdAt: new Date().toISOString(),
        createdBy: currentUser.email
    }, currentUser);

    return reference.id;
}

/* ---------- Backend initialization ---------- */

/**
 * Starts the Store Trainer backend after verifying
 * the authenticated Firebase account.
 *
 * Empty arrays are intentional.
 * This prevents automatic creation of demo records.
 */
async function ensureInitialAssessments() {
    const snapshot = await getDocs(collection(db, COLLECTIONS.assessments));

    // Migrate the four existing dashboard examples only when the collection is empty.
    // Once real assessment records exist, this migration will never overwrite them.
    if (!snapshot.empty) return;

    const initialAssessments = [
        {
            id: "assessment-ella-santos",
            traineeName: "Ella Santos",
            employeeId: "EMP-26124",
            crewRole: "Service Crew",
            batchName: "Pulilan New Hire Batch B",
            trainingType: "Customer Service",
            score: null,
            result: "Not Assessed",
            status: "Pending",
            remarks: ""
        },
        {
            id: "assessment-andrea-reyes",
            traineeName: "Andrea Reyes",
            employeeId: "EMP-26121",
            crewRole: "Service Crew",
            batchName: "Pulilan New Hire Batch B",
            trainingType: "Register",
            score: 88,
            result: "Passed",
            status: "Completed",
            remarks: ""
        },
        {
            id: "assessment-joshua-lim",
            traineeName: "Joshua Lim",
            employeeId: "EMP-26127",
            crewRole: "Kitchen Crew",
            batchName: "Pulilan New Hire Batch A",
            trainingType: "Food Preparation",
            score: 86,
            result: "Passed",
            status: "Completed",
            remarks: ""
        },
        {
            id: "assessment-carlo-mendoza",
            traineeName: "Carlo Mendoza",
            employeeId: "EMP-26118",
            crewRole: "Kitchen Crew",
            batchName: "Pulilan New Hire Batch B",
            trainingType: "Dining",
            score: 91,
            result: "Passed",
            status: "Completed",
            remarks: ""
        }
    ];

    for (const assessment of initialAssessments) {
        const { id, ...data } = assessment;
        await saveRecord(COLLECTIONS.assessments, id, {
            ...data,
            createdAt: new Date().toISOString(),
            createdBy: currentUser.email
        }, currentUser);
    }
}

async function start() {
    if (started) return currentUser;

    currentUser = await requireRole("Store Trainer");
    await ensureInitialAssessments();

    Object.entries(COLLECTIONS).forEach(([key, collectionName]) => {
        const unsubscribe = watchCollection(
            collectionName,
            [],
            data => {
                records[key] = data;
                notifyData();
            },
            error => handleError(error, `load ${key}`)
        );

        listeners.push(unsubscribe);
    });

    started = true;

    return currentUser;
}

/* ---------- Batch notes ---------- */

async function addBatchNote(batchId, batchName, note) {
    batchId = requiredText(batchId, "Batch ID", 100);

    const cleanNote = requiredText(note, "Batch note", 1000);

    const reference = doc(db, COLLECTIONS.batches, batchId);
    const snapshot = await getDoc(reference);

    const existing = snapshot.exists() ? snapshot.data() : {};
    const notes = Array.isArray(existing.notes) ? existing.notes : [];

    notes.push({
        text: cleanNote,
        createdAt: new Date().toISOString(),
        createdBy: currentUser.email
    });

    await saveRecord(COLLECTIONS.batches, batchId, {
        name: batchName,
        notes
    }, currentUser);

    await recordActivity(
        "Batch note added",
        `${batchName}: ${cleanNote}`
    );
}

/* ---------- Training sessions and attendance ---------- */

async function saveAttendance({
    sessionId,
    sessionName,
    batchName,
    trainees,
    absentees = [],
    notes = ""
}) {
    sessionId = requiredText(sessionId, "Session ID", 100);

    if (!Array.isArray(trainees) || trainees.length === 0) {
        throw new Error("The session has no trainee roster to record.");
    }

    if (!Array.isArray(absentees)) {
        throw new Error("Invalid attendance information.");
    }

    const absentNames = new Set(absentees);

    const attendance = trainees.map(name => ({
        traineeName: requiredText(name, "Trainee name", 100),
        status: absentNames.has(name) ? "Absent" : "Present"
    }));

    const presentCount = attendance.filter(
        trainee => trainee.status === "Present"
    ).length;

    await saveRecord(COLLECTIONS.sessions, sessionId, {
        name: requiredText(sessionName, "Session name", 120),
        batchName: requiredText(batchName, "Batch name", 120),
        attendance,
        presentCount,
        absentCount: attendance.length - presentCount,
        totalTrainees: attendance.length,
        status: "Completed",
        trainerNotes: optionalText(notes, "Session notes", 1000),
        completedAt: new Date().toISOString()
    }, currentUser);

    await recordActivity(
        "Session attendance recorded",
        `${sessionName}: ${presentCount}/${attendance.length} present`
    );

    return {
        presentCount,
        total: attendance.length
    };
}

async function saveSessionNotes(sessionId, sessionName, notes) {
    sessionId = requiredText(sessionId, "Session ID", 100);

    const cleanNotes = optionalText(notes, "Session notes", 1000);

    await saveRecord(COLLECTIONS.sessions, sessionId, {
        name: requiredText(sessionName, "Session name", 120),
        trainerNotes: cleanNotes
    }, currentUser);

    await recordActivity(
        "Session notes updated",
        sessionName
    );
}

/* ---------- Competency assessments ---------- */

async function createAssessment({
    traineeName,
    employeeId = "",
    batchName = "",
    trainingType = "",
    notes = ""
}) {
    const data = {
        traineeName: requiredText(traineeName, "Trainee name", 100),
        employeeId: optionalText(employeeId, "Employee ID", 40),
        batchName: optionalText(batchName, "Batch name", 120),
        trainingType: optionalText(trainingType, "Training type", 100),
        score: null,
        result: "Not Assessed",
        status: "Pending",
        remarks: optionalText(notes, "Assessment notes", 1000)
    };

    const id = await createRecord(
        COLLECTIONS.assessments,
        data
    );

    await recordActivity(
        "Assessment created",
        data.traineeName
    );

    return id;
}

async function saveAssessment({
    assessmentId,
    traineeName,
    employeeId = "",
    batchName = "",
    trainingType = "",
    score,
    remarks = ""
}) {
    assessmentId = requiredText(
        assessmentId,
        "Assessment ID",
        100
    );

    const cleanScore = wholeNumber(
        score,
        "Training score",
        0,
        100
    );

    const result = cleanScore >= 80
        ? "Passed"
        : "Reassessment Required";

    const data = {
        traineeName: requiredText(traineeName, "Trainee name", 100),
        employeeId: optionalText(employeeId, "Employee ID", 40),
        batchName: optionalText(batchName, "Batch name", 120),
        trainingType: optionalText(trainingType, "Training type", 100),
        score: cleanScore,
        result,
        status: "Completed",
        remarks: optionalText(remarks, "Assessment remarks", 1000),
        assessedAt: new Date().toISOString()
    };

    await saveRecord(
        COLLECTIONS.assessments,
        assessmentId,
        data,
        currentUser
    );

    await recordActivity(
        "Assessment submitted",
        `${data.traineeName}: ${cleanScore}% — ${result}`
    );

    return {
        score: cleanScore,
        result
    };
}

/* ---------- Certifications ---------- */

async function certifyEmployee({
    employeeId,
    traineeName,
    batchName,
    score,
    crewRole
}) {
    const cleanScore = wholeNumber(
        score,
        "Assessment score",
        80,
        100
    );

    const id = requiredText(
        employeeId,
        "Employee ID",
        40
    );

    const data = {
        employeeId: id,
        traineeName: requiredText(traineeName, "Trainee name", 100),
        batchName: requiredText(batchName, "Batch name", 120),
        assessmentScore: cleanScore,
        crewRole: optionalText(crewRole, "Crew role", 80),
        certificationStatus: "Certified",
        deploymentStatus: "Ready for Deployment",
        certifiedAt: new Date().toISOString(),
        certifiedBy: currentUser.email
    };

    await saveRecord(
        COLLECTIONS.certifications,
        id,
        data,
        currentUser
    );

    await recordActivity(
        "Employee certified",
        `${data.traineeName} is ready for deployment`
    );

    return data;
}

/* ---------- Coaching and retraining ---------- */

async function assignCoaching({
    employeeId = "",
    traineeName,
    batchName = "",
    plan,
    dueDate = ""
}) {
    const data = {
        employeeId: optionalText(employeeId, "Employee ID", 40),
        traineeName: requiredText(traineeName, "Trainee name", 100),
        batchName: optionalText(batchName, "Batch name", 120),
        plan: requiredText(plan, "Coaching plan", 1500),
        dueDate: optionalText(dueDate, "Due date", 20),
        status: "Assigned",
        assignedAt: new Date().toISOString(),
        assignedBy: currentUser.email
    };

    const id = await createRecord(
        COLLECTIONS.coaching,
        data
    );

    await recordActivity(
        "Coaching assigned",
        data.traineeName
    );

    return id;
}

/* ---------- Settings ---------- */

async function loadTrainerSettings(root) {
    const settings = await loadSettings(currentUser);

    applySettingsForm(root, settings);

    return settings;
}

async function saveTrainerSettings(root) {
    const settings = readSettingsForm(root);

    await saveSettings(currentUser, settings);

    await recordActivity(
        "Trainer settings updated",
        "Account preferences saved"
    );

    return settings;
}

/* ---------- Public controller ---------- */

window.storeTrainerBackend = {
    start,

    getUser: () => currentUser,

    getRecords: () => ({ ...records }),

    addBatchNote,
    saveAttendance,
    saveSessionNotes,

    createAssessment,
    saveAssessment,

    certifyEmployee,
    assignCoaching,

    loadTrainerSettings,
    saveTrainerSettings,

    onData: callback => {
        window.addEventListener("storetrainer:data", event => {
            callback(event.detail);
        });

        // Immediately provide records that may have already loaded.
        callback({ ...records });
    },

    onError: callback => {
        window.addEventListener("storetrainer:error", event => {
            callback(event.detail);
        });
    }
};

/* ---------- Automatic initialization ---------- */

window.storeTrainerBackendReady = start().catch(error => {
    handleError(
        error,
        "initialize the Store Trainer dashboard"
    );

    throw error;
});
