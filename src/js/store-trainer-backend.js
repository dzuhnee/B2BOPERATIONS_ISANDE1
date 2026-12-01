
import { db } from "./firebase.js?v=20261201-firestore";
import { demoRows } from './demo-data.js';

import {
    doc,
    collection,
    getDoc, getDocs, onSnapshot, runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import {
    requireRole,
    saveRecord,
    logActivity,
    loadSettings,
    saveSettings,
    readSettingsForm,
    applySettingsForm,
    requiredText,
    optionalText,
    wholeNumber,
    describeError,
    createWithSequence,
    highestNumber
} from "./role-backend.js";

const COLLECTIONS = {
    batches: "trainingBatches",
    sessions: "trainingSessions",
    assessments: "trainingAssessments",
    certifications: "trainingCertifications",
    coaching: "trainingCoaching",
    activities: "trainingActivities"
};
// hrApplicants is a 7th live source (subscribed separately below, since HR
// owns it) -- ready must wait on it too, or the dashboard never clears its
// loading state once this subscription actually succeeds.
const REQUIRED_SOURCES = [...Object.keys(COLLECTIONS), "hrApplicants"];

let currentUser = null;
let started = false;
const loaded = new Set();
const failures = new Map();

const listeners = [];

const records = {
    batches: [],
    hrApplicants: [],
    sessions: [],
    assessments: [],
    certifications: [],
    coaching: [],
    activities: []
};
const sampleRows = Object.fromEntries(Object.entries(COLLECTIONS).map(([key, name]) => [key, demoRows(name)]));
function mergeSamples(key, live) {
    const liveIds = new Set(live.map(record => record.id));
    return [...live, ...(sampleRows[key] || []).filter(record => !liveIds.has(record.id)).map(record => ({...structuredClone(record), _sample:true}))];
}
function requireLive(key, id) {
    if (records[key]?.some(record => record.id === id && record._sample)) throw new Error('Sample training records are read-only. Create a new record to save to Firestore.');
}

/* ---------- Data and error handling ---------- */

function notifyData() {
    window.dispatchEvent(new CustomEvent("storetrainer:data", {
        detail: { ...records, ready: REQUIRED_SOURCES.every(key => loaded.has(key)), errors: Object.fromEntries(failures) }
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
    }).catch(error => console.error("Training record saved; activity log unavailable", error));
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

/* Historical fixture fingerprints only. Never write these records. */

const batchSeed = [
    { id: "TRN-2607-A", name: "Pulilan New Hire Batch A", location: "Pulilan, Bulacan", traineeCount: 12, periodLabel: "July 15–29, 2026", progress: 75, status: "Ongoing", notes: [] },
    { id: "TRN-2607-B", name: "Pulilan New Hire Batch B", location: "Pulilan, Bulacan", traineeCount: 12, periodLabel: "July 18–August 1, 2026", progress: 60, status: "In Progress", notes: [] },
    { id: "TRN-2607-C", name: "Pulilan New Hire Batch C", location: "Pulilan, Bulacan", traineeCount: 11, periodLabel: "July 16–30, 2026", progress: 45, status: "Needs Attention", notes: [] },
    { id: "TRN-2606-P", name: "Pulilan Certified Batch", location: "Pulilan, Bulacan", traineeCount: 10, periodLabel: "June 25–July 10, 2026", progress: 100, status: "Completed", notes: [] }
];

const sessionSeed = [
    {
        id: "SES-2607-018",
        name: "Kitchen Operations",
        batchName: "Pulilan New Hire Batch A",
        scheduleLabel: "Today, 9:00 AM",
        status: "Completed",
        totalTrainees: 12,
        presentCount: 11,
        absentCount: 1,
        attendance: [
            { traineeName: "Nicole Garcia", status: "Present" },
            { traineeName: "Joshua Lim", status: "Present" },
            { traineeName: "Paolo Cruz", status: "Absent" },
            { traineeName: "Miguel Santos", status: "Present" },
            { traineeName: "Bea Fernandez", status: "Present" },
            { traineeName: "Ramon Torres", status: "Present" },
            { traineeName: "Ella Bautista", status: "Present" },
            { traineeName: "Kevin Aquino", status: "Present" },
            { traineeName: "Grace Villanueva", status: "Present" },
            { traineeName: "Mark Ramos", status: "Present" },
            { traineeName: "Jasmine Cruz", status: "Present" },
            { traineeName: "Louie Domingo", status: "Present" }
        ],
        trainerNotes: ""
    },
    {
        id: "SES-2607-019",
        name: "Customer Service Simulation",
        batchName: "Pulilan New Hire Batch B",
        scheduleLabel: "Today, 2:00 PM",
        status: "Scheduled",
        totalTrainees: 12,
        roster: ["Andrea Reyes", "Carlo Mendoza", "Patricia Gomez", "Julian Reyes", "Samantha Lopez", "Enzo Marquez", "Faith Navarro", "Rico Salazar", "Dianne Castillo", "Aldrin Pascual", "Kristine Ocampo", "Noel Rivera"]
    },
    {
        id: "SES-2607-020",
        name: "Food Safety and Cleanliness",
        batchName: "Pulilan New Hire Batch C",
        scheduleLabel: "July 22, 2026, 10:00 AM",
        status: "Upcoming",
        totalTrainees: 11,
        roster: ["Trisha Manalo", "Kyle Espino", "Angela Ferrer", "Vince Alonzo", "Camille Sarmiento", "Renz Buenaventura", "Joy Delos Santos", "Arnel Tolentino", "Michelle Uy", "Paul Beltran", "Ivy Cabrera"]
    }
];

const assessmentSeed = [
    { id: "assessment-ella-santos", traineeName: "Ella Santos", employeeId: "EMP-26124", crewRole: "Service Crew", batchName: "Pulilan New Hire Batch B", trainingType: "Customer Service", score: 79, result: "Reassessment Required", status: "Completed", remarks: "" },
    { id: "assessment-andrea-reyes", traineeName: "Andrea Reyes", employeeId: "EMP-26121", crewRole: "Service Crew", batchName: "Pulilan New Hire Batch B", trainingType: "Register", score: 88, result: "Passed", status: "Completed", remarks: "" },
    { id: "assessment-joshua-lim", traineeName: "Joshua Lim", employeeId: "EMP-26127", crewRole: "Kitchen Crew", batchName: "Pulilan New Hire Batch A", trainingType: "Food Preparation", score: 86, result: "Passed", status: "Completed", remarks: "" },
    { id: "assessment-carlo-mendoza", traineeName: "Carlo Mendoza", employeeId: "EMP-26118", crewRole: "Kitchen Crew", batchName: "Pulilan New Hire Batch B", trainingType: "Dining", score: 91, result: "Passed", status: "Completed", remarks: "" },
    { id: "assessment-paolo-cruz", traineeName: "Paolo Cruz", employeeId: "EMP-26125", crewRole: "Kitchen Crew", batchName: "Pulilan New Hire Batch A", trainingType: "Food Safety", score: null, result: "Not Assessed", status: "Pending", remarks: "" }
];

const certificationSeed = [
    { id: "EMP-26118", employeeId: "EMP-26118", traineeName: "Carlo Mendoza", batchName: "Pulilan New Hire Batch B", assessmentScore: 91, crewRole: "Kitchen Crew", certificationStatus: "Certified", deploymentStatus: "Ready for Deployment" }
];

const coachingSeed = [
    { id: "coaching-paolo-cruz", employeeId: "EMP-26125", traineeName: "Paolo Cruz", batchName: "Pulilan New Hire Batch A", plan: "Missed the Kitchen Operations session; schedule a makeup walkthrough and verify food-safety competency before batch completion.", dueDate: "2026-07-28", status: "Assigned" }
];

const activitySeed = [
    { id: "activity-seed-1", action: "Session attendance recorded", details: "Pulilan New Hire Batch A: 11/12 present.", role: "Store Trainer" },
    { id: "activity-seed-2", action: "Assessment submitted", details: "Andrea Reyes: 88% — Passed.", role: "Store Trainer" },
    { id: "activity-seed-3", action: "Employee certified", details: "Carlo Mendoza is ready for deployment.", role: "Store Trainer" },
    { id: "activity-seed-4", action: "Assessment submitted", details: "Ella Santos: 79% — Reassessment Required.", role: "Store Trainer" }
];

const SEEDS = {
    batches: batchSeed,
    sessions: sessionSeed,
    assessments: assessmentSeed,
    certifications: certificationSeed,
    coaching: coachingSeed,
    activities: activitySeed
};

function isUnchangedFixture(record, key) {
    const fixture = SEEDS[key]?.find(item => item.id === record.id);
    if (!fixture) return false;
    const metadata = new Set(['seededAt', 'order', 'id']);
    // Any edit/audit stamp or extra business field means this is retained.
    return Object.keys(record).every(field => metadata.has(field) || field in fixture)
        && Object.entries(fixture).every(([field, value]) => JSON.stringify(record[field]) === JSON.stringify(value));
}

// Sequential, human-readable record ids (ASM-0001, COA-0001, ...), matching
// the convention every other persona already uses (INC-, RDY-, DEL-, ...).
// Assessments/coaching used to be keyed by an encodeURIComponent'd, pipe-
// joined identity|batch|type string -- unreadable (and occasionally
// nonsensical, e.g. a blank batch or a long employeeId makes it worse) once
// shown as a "Record ID" in the UI or a report.
const ID_SEQUENCES = {
    assessments: {counter:'trainingAssessments', pattern:/^ASM-(\d+)$/, format:n=>`ASM-${String(n).padStart(4,'0')}`},
    coaching: {counter:'trainingCoaching', pattern:/^COA-(\d+)$/, format:n=>`COA-${String(n).padStart(4,'0')}`}
};
function nextSequentialId(key){
    const {pattern,format} = ID_SEQUENCES[key];
    return format(highestNumber(records[key], pattern) + 1);
}
// True only for an id produced by the old scheme (a literal "%" from
// encodeURIComponent, or the even older "hr-" prefix) -- never for a clean
// ASM-/COA- id or a legitimate seed/fixture id.
const isLegacyId = id => /%|^hr-/.test(String(id));
const migratedIds = new Set();
// Rewrites one already-persisted legacy-id record under a fresh sequential
// id, in a single transaction (so it's never visible as both at once),
// preserving every original field -- including createdAt/createdBy -- so
// the audit trail isn't rewritten to look like it was just created.
async function migrateLegacyId(key, legacyRecord) {
    if (migratedIds.has(legacyRecord.id)) return;
    migratedIds.add(legacyRecord.id);
    const collectionName = COLLECTIONS[key];
    const {oldId, rest} = (({id, ...rest}) => ({oldId:id, rest}))(legacyRecord);
    try {
        const {pattern,format,counter} = ID_SEQUENCES[key];
        await runTransaction(db, async transaction => {
            const counterRef = doc(db, "counters", counter);
            const counterSnap = await transaction.get(counterRef);
            const stored = counterSnap.exists() ? Number(counterSnap.data().value) + 1 : 0;
            const next = Math.max(Number.isFinite(stored) ? stored : 0, highestNumber(records[key], pattern) + 1);
            const newId = format(next);
            transaction.set(counterRef, {value:next, updatedAt:serverTimestamp(), updatedBy:currentUser.email});
            transaction.set(doc(db, collectionName, newId), {...rest, id:newId, migratedFromId:oldId, updatedAt:serverTimestamp(), updatedBy:currentUser.email});
            transaction.delete(doc(db, collectionName, oldId));
        });
    } catch (error) {
        migratedIds.delete(legacyRecord.id);
        console.error(`Could not clean up legacy ${collectionName} record id "${oldId}":`, error);
    }
}

/* ---------- Backend initialization ---------- */

async function start() {
    if (started) return currentUser;

    currentUser = await requireRole("Store Trainer");

    Object.entries(COLLECTIONS).forEach(([key, collectionName]) => {
        const unsubscribe = onSnapshot(collection(db, collectionName), snapshot => {
            records[key] = mergeSamples(key, snapshot.docs.map(item => ({...item.data(), id:item.id}))
                .filter(item => !isUnchangedFixture(item, key)));
            if (key === 'batches' || key === 'sessions' || key === 'assessments') syncAssignedTrainees();
            if (ID_SEQUENCES[key]) records[key].filter(record => !record._sample && isLegacyId(record.id)).forEach(record => migrateLegacyId(key, record));
            loaded.add(key);
            failures.delete(key);
            notifyData();
        }, error => {
            failures.set(key, describeError(error, `load ${key}`));
            loaded.delete(key);
            notifyData();
            handleError(error, `load ${key}`);
        });

        listeners.push(unsubscribe);
    });

    // HR owns applicant assignments. This read-only subscription keeps the
    // trainer roster current even when older mirrored batch docs lack trainees.
    const applicantsUnsubscribe = onSnapshot(collection(db, "hrApplicants"), snapshot => {
        records.hrApplicants = snapshot.docs.map(item => ({...item.data(), id:item.id}))
            .filter(item => !item.withdrawn && item.employeeId && item.batch && item.batch !== '—');
        loaded.add('hrApplicants');
        failures.delete('hrApplicants');
        syncAssignedTrainees();
        notifyData();
    }, error => {
        failures.set('hrApplicants', describeError(error, 'load assigned trainees'));
        loaded.delete('hrApplicants');
        notifyData();
        handleError(error, 'load assigned trainees');
    });
    listeners.push(applicantsUnsubscribe);

    started = true;

    return currentUser;
}

function syncAssignedTrainees() {
    const batchesById = new Map(records.batches.map(batch => [batch.id, batch]));
    const traineesByBatch = new Map();
    records.hrApplicants.forEach(applicant => {
        const list = traineesByBatch.get(applicant.batch) || [];
        list.push(applicant);
        traineesByBatch.set(applicant.batch, list);
    });
    records.batches = records.batches.map(batch => {
        const trainees = traineesByBatch.get(batch.id) || batch.trainees || [];
        return {...batch, trainees, traineeCount: trainees.length || Number(batch.traineeCount ?? batch.assigned ?? 0)};
    });

    // Add assigned trainees to matching sessions and create pending assessment
    // rows. IDs are deterministic, so repeated snapshots never create duplicates.
    records.sessions = records.sessions.map(session => {
        const batch = [...batchesById.values()].find(item => item.name === session.batchName || item.id === session.batchId);
        if (!batch) return session;
        const names = (traineesByBatch.get(batch.id) || []).map(item => item.name).filter(Boolean);
        const previousHrNames = session.hrRosterNames || [];
        const manualRoster = (session.roster || []).filter(name => !previousHrNames.includes(name));
        const hrRosterNames = [...new Set(names)];
        return {...session, batchId: batch.id, hrRosterNames, roster: [...new Set([...manualRoster, ...hrRosterNames])], totalTrainees: Math.max(Number(session.totalTrainees)||0, names.length)};
    });
    // The dedup key matches createAssessment()'s own duplicate check exactly
    // (identity, batch NAME -- not batch id -- training type), so a
    // manually-created assessment and this auto-synced placeholder can
    // never both exist for the same trainee/batch/type. The placeholder's
    // id itself is never the final record: it's shown only while the
    // assessment is still virtual (not yet in Firestore), and saveAssessment
    // mints a real ASM-#### id for it the moment it's actually scored --
    // so it stays short and readable instead of an encoded identity|batch|type string.
    const currentKeys = new Set(records.assessments.map(item => `${item.employeeId || item.traineeName}|${item.batchName || ''}|${item.trainingType || ''}`.toLowerCase()));
    records.hrApplicants.forEach(applicant => {
        const batch = batchesById.get(applicant.batch);
        if (!batch) return;
        const key = `${applicant.employeeId || applicant.name}|${batch.name}|General`.toLowerCase();
        if (currentKeys.has(key)) return;
        records.assessments.push({
            id: `PND-${applicant.employeeId || applicant.id}`,
            applicantId: applicant.id, employeeId: applicant.employeeId, traineeName: applicant.name,
            crewRole: applicant.position || '', batchId: batch.id, batchName: batch.name,
            trainingType: 'General', score: null, result: 'Not Assessed', status: 'Pending', remarks: ''
        });
        currentKeys.add(key);
    });
}

/* ---------- Batch notes ---------- */

async function addBatchNote(batchId, batchName, note) {
    batchId = requiredText(batchId, "Batch ID", 100);
    requireLive('batches', batchId);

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
    sessionDate,
    notes = ""
}) {
    sessionId = requiredText(sessionId, "Session ID", 100);
    requireLive('sessions', sessionId);

    if (!Array.isArray(trainees) || trainees.length === 0) {
        throw new Error("The session has no trainee roster to record.");
    }

    if (!Array.isArray(absentees)) {
        throw new Error("Invalid attendance information.");
    }

    if (new Set(trainees).size !== trainees.length || absentees.some(name => !trainees.includes(name))) {
        throw new Error('Attendance must contain each roster member exactly once.');
    }
    const persisted = await getDoc(doc(db, COLLECTIONS.sessions, sessionId));
    if (!persisted.exists()) throw new Error('This session no longer exists.');
    const roster = persisted.data().roster || persisted.data().attendance?.map(item => item.traineeName);
    if (!roster || roster.length !== trainees.length || roster.some(name => !trainees.includes(name))) {
        throw new Error('The session roster changed. Reopen the session before recording attendance.');
    }
    const absentNames = new Set(absentees);

    const attendance = trainees.map(name => ({
        traineeName: requiredText(name, "Trainee name", 100),
        status: absentNames.has(name) ? "Absent" : "Present"
    }));

    if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate || '') || Number.isNaN(new Date(sessionDate).getTime())) throw new Error('Enter the actual session date.');
    const presentCount = attendance.filter(
        trainee => trainee.status === "Present"
    ).length;

    const previous = persisted.data();
    if (JSON.stringify(previous.attendance) === JSON.stringify(attendance) && previous.sessionDate === sessionDate && (previous.trainerNotes || '') === notes.trim()) return {presentCount,total:attendance.length};
    await saveRecord(COLLECTIONS.sessions, sessionId, {
        name: requiredText(sessionName, "Session name", 120),
        batchName: requiredText(batchName, "Batch name", 120),
        attendance,
        sessionDate,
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

async function createTrainingSession({name,batchName,sessionDate,startTime,endTime,roster,learningGoals='',materials='',practice='',followUp=''}) {
    const cleanName = requiredText(name, 'Training topic', 120);
    const cleanBatch = requiredText(batchName, 'Training batch', 120);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate || '') || Number.isNaN(new Date(sessionDate).getTime())) throw new Error('Enter the session date.');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime || '') || endTime <= startTime) throw new Error('Enter a valid start and end time.');
    if (!Array.isArray(roster) || !roster.length || new Set(roster).size !== roster.length) throw new Error('Select at least one trainee for the session.');
    const cleanRoster = roster.map(name => requiredText(name, 'Trainee name', 100));
    const batch = records.batches.find(item => item.name === cleanBatch);
    if (!batch) throw new Error('Select a current training batch.');
    requireLive('batches', batch.id);
    const trainerName = currentUser.displayName || currentUser.name || currentUser.email;
    const id = await createRecord(COLLECTIONS.sessions, {
        name: cleanName, batchName: cleanBatch, sessionDate, startTime, endTime,
        scheduleLabel: `${sessionDate}, ${startTime}–${endTime}`, status: 'Scheduled',
        roster: cleanRoster, totalTrainees: cleanRoster.length, trainerName,
        learningGoals: optionalText(learningGoals, 'Learning goals', 1000),
        materials: optionalText(materials, 'Materials or procedures', 1000),
        practice: optionalText(practice, 'Practice or assessment', 1000),
        followUp: optionalText(followUp, 'Follow-up actions', 1000), attendance: []
    });
    await recordActivity('Training session created', `${cleanName} — ${cleanBatch} (${cleanRoster.length} trainees)`);
    return id;
}

async function saveSessionNotes(sessionId, sessionName, notes) {
    sessionId = requiredText(sessionId, "Session ID", 100);
    requireLive('sessions', sessionId);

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
    if (records.batches.some(item => item.name === batchName && item._sample)) throw new Error('Sample training batches are read-only. Select a saved batch.');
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

    if (records.assessments.some(item => (item.employeeId || item.traineeName).trim().toLowerCase() === (data.employeeId || data.traineeName).trim().toLowerCase() && item.batchName === data.batchName && item.trainingType === data.trainingType)) throw new Error('An assessment for this trainee, batch and training type already exists. Review the existing item.');
    const id = await createWithSequence('trainingAssessments', {counter:ID_SEQUENCES.assessments.counter, start:highestNumber(records.assessments, ID_SEQUENCES.assessments.pattern)+1, format:ID_SEQUENCES.assessments.format}, data, currentUser);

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
    requireLive('assessments', assessmentId);

    if (score === null || score === undefined || score === "") throw new Error("Enter a training score.");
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

    const previous = await getDoc(doc(db, COLLECTIONS.assessments, assessmentId));
    if (!previous.exists()) {
        // assessmentId was only ever a locally computed placeholder for an
        // HR-assigned trainee who hadn't been formally assessed yet -- it
        // was never written to Firestore. This is that trainee's first real
        // assessment record, so it gets a real, sequential id now, same as
        // one created up front through "New Assessment".
        const newId = await createWithSequence('trainingAssessments', {counter:ID_SEQUENCES.assessments.counter, start:highestNumber(records.assessments, ID_SEQUENCES.assessments.pattern)+1, format:ID_SEQUENCES.assessments.format}, data, currentUser);
        await recordActivity("Assessment submitted", `${data.traineeName}: ${cleanScore}% — ${result}`);
        return {score: cleanScore, result, id: newId};
    }
    const old = previous.data();
    if (old.status === 'Completed' && old.score === cleanScore && (old.remarks || '') === data.remarks) return {score:cleanScore,result};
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
    if (score === null || score === undefined || score === "") throw new Error("Enter a training score.");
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
    requireLive('certifications', id);
    if (records.certifications.some(item => item._sample && item.employeeId === id)) throw new Error('Sample certifications are read-only.');
    if (records.assessments.some(item => item._sample && item.employeeId === id && item.batchName === batchName)) throw new Error('Sample assessments cannot be used for certification.');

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

    // Read the actual requirements again; button attributes are never evidence.
    const [assessmentDocs, sessionDocs, coachingDocs] = await Promise.all([
        getDocs(collection(db, COLLECTIONS.assessments)), getDocs(collection(db, COLLECTIONS.sessions)),
        getDocs(collection(db, COLLECTIONS.coaching))
    ]);
    const assessments = assessmentDocs.docs.filter(item => !isUnchangedFixture({...item.data(),id:item.id}, 'assessments')).filter(item => item.data().employeeId === id && item.data().batchName === data.batchName);
    const sessions = sessionDocs.docs.filter(item => !isUnchangedFixture({...item.data(),id:item.id}, 'sessions')).filter(item => item.data().batchName === data.batchName);
    const coaching = coachingDocs.docs.filter(item => !isUnchangedFixture({...item.data(),id:item.id}, 'coaching')).filter(item => item.data().employeeId === id && item.data().batchName === data.batchName);
    if (!assessments.length || !sessions.length) throw new Error('Certification requires persisted assessments and session attendance. Required data is not available.');
    await runTransaction(db, async transaction => {
        const reference = doc(db, COLLECTIONS.certifications, id);
        const existing = await transaction.get(reference);
        const evidence = await Promise.all([...assessments, ...sessions, ...coaching].map(item => transaction.get(item.ref)));
        if (existing.exists()) throw new Error('This employee is already certified. Use Download Certificate.');
        const values = evidence.map(item => item.data());
        const scores = values.slice(0, assessments.length);
        if (scores.some(item => item.status !== 'Completed' || item.score == null || !Number.isFinite(Number(item.score)) || (!Number.isInteger(Number(item.score)) || Number(item.score) < 80 || Number(item.score) > 100))) {
            throw new Error('Complete and pass all recorded assessments before certification.');
        }
        const attendance = values.slice(assessments.length, assessments.length + sessions.length);
        if (attendance.some(item => item.attendance?.filter(row => row.traineeName === data.traineeName).length !== 1 || !item.attendance?.some(row => row.traineeName === data.traineeName && row.status === 'Present'))) {
            throw new Error('Verified present attendance is required for every recorded batch session.');
        }
        if (values.slice(assessments.length + sessions.length).some(item => item.status !== 'Completed')) {
            throw new Error('Complete the assigned retraining before certification.');
        }
        data.assessmentScore = Math.min(...scores.map(item => Number(item.score)));
        transaction.set(reference, {...data, updatedAt:serverTimestamp(), updatedBy:currentUser.email});
    });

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
    if (records.batches.some(item => item.name === batchName && item._sample)) throw new Error('Sample training batches are read-only. Select a saved batch.');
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

    if (records.coaching.some(item => (item.employeeId || item.traineeName) === (data.employeeId || data.traineeName) && item.batchName === data.batchName && item.status !== 'Completed')) throw new Error('An active retraining plan already exists. Review that plan.');
    const id = await createWithSequence('trainingCoaching', {counter:ID_SEQUENCES.coaching.counter, start:highestNumber(records.coaching, ID_SEQUENCES.coaching.pattern)+1, format:ID_SEQUENCES.coaching.format}, data, currentUser);

    await recordActivity(
        "Coaching assigned",
        data.traineeName
    );

    return id;
}

async function completeCoaching(coachingId, remarks) {
    const id = requiredText(coachingId, 'Retraining ID', 500);
    requireLive('coaching', id);
    const note = requiredText(remarks, 'Retraining completion evidence', 1500);
    const reference = doc(db, COLLECTIONS.coaching, id);
    const snapshot = await getDoc(reference);
    if (!snapshot.exists()) throw new Error('The retraining record no longer exists.');
    const plan = snapshot.data();
    const assessments = (await getDocs(collection(db, COLLECTIONS.assessments))).docs
        .map(item => item.data()).filter(item => item.employeeId && item.employeeId === plan.employeeId && item.batchName === plan.batchName);
    const assigned = new Date(plan.assignedAt).getTime();
    if (!assessments.length || !Number.isFinite(assigned) || assessments.some(item => item.status !== 'Completed' || item.score == null || (!Number.isInteger(Number(item.score)) || Number(item.score) < 80 || Number(item.score) > 100) || !Number.isFinite(Number(item.score)) || !(new Date(item.assessedAt).getTime() >= assigned))) {
        throw new Error('Record passing reassessments after the retraining assignment before completing this plan.');
    }
    await runTransaction(db, async transaction => {
        const current = await transaction.get(reference);
        if (!current.exists() || current.data().status === 'Completed') throw new Error('Retraining is already completed or no longer exists.');
        transaction.set(reference, {status:'Completed', completionEvidence:note, completedAt:new Date().toISOString(), completedBy:currentUser.email,
            updatedAt:serverTimestamp(), updatedBy:currentUser.email}, {merge:true});
    });
    await recordActivity('Retraining completed', plan.traineeName);
}

/* ---------- Settings ---------- */

async function loadTrainerSettings(root) {
    const settings = await loadSettings(currentUser);

    if (root.isConnected && root.dataset.settingsDirty !== "true") applySettingsForm(root, settings);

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
    createTrainingSession,
    saveAttendance,
    saveSessionNotes,

    createAssessment,
    saveAssessment,

    certifyEmployee,
    assignCoaching,
    completeCoaching,

    loadTrainerSettings,
    saveTrainerSettings,

    onData: callback => {
        window.addEventListener("storetrainer:data", event => {
            callback(event.detail);
        });

        // Immediately provide records that may have already loaded.
        callback({ ...records, ready: REQUIRED_SOURCES.every(key => loaded.has(key)), errors: Object.fromEntries(failures) });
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
