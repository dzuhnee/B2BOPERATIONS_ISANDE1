import { db } from './firebase.js?v=20261201-firestore';
import { collection, doc, onSnapshot, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { requireRole, describeError, loadSettings, saveSettings, readSettingsForm, applySettingsForm } from './role-backend.js';
import { demoRows } from './demo-data.js';
const data=window.hrSpecialistData;
// These records stay in this page's memory. No demo collection is watched or written.
const sampleFixtures={
  applicants:[...(window.hrDemoFixtures?.applicants||[]),...demoRows('hrApplicants')],
  batches:[...(window.hrDemoFixtures?.batches||[]),...demoRows('hrBatches')]
};
let session, ready=false, settings;
const notify=()=>window.dispatchEvent(new Event('hr-data-changed'));
const queuedSnapshots=new Map();

// Real training truth, read live from Store Trainer's own collections (HR
// never writes these -- Store Trainer remains the sole writer). Missing or
// failing to load this does not block the HR dashboard itself: applicants
// just keep showing their last-known local certification/attendance until
// it arrives, same as any other best-effort enrichment feed.
const training={certifications:[],sessions:[],coaching:[]};
function overlayTrainingTruth(){
  if(!Array.isArray(data.applicants)||!data.applicants.length)return;
  const certifiedByEmployee=new Map(training.certifications.map(c=>[c.employeeId,c]));
  const openCoachingByEmployee=new Set(training.coaching.filter(c=>c.status!=='Completed').map(c=>c.employeeId));
  data.applicants.forEach(applicant=>{
    if(applicant._sample)return;
    if(!applicant.employeeId)return;
    const certification=certifiedByEmployee.get(applicant.employeeId);
    if(certification){
      applicant.certification='Certified';
      applicant.assessmentScore=certification.assessmentScore;
    }else if(openCoachingByEmployee.has(applicant.employeeId)){
      applicant.certification='Retraining Required';
    }
    // applicant.batch is HR's own batch id (see hr-specialist.js's Assign to
    // Training workflow); commit() mirrors that same id into trainingBatches,
    // but Store Trainer's sessions key attendance by the batch's real NAME
    // (trainingSessions.batchName), not its id -- resolve id -> name first.
    const batchName=(data.batches.find(b=>b.id===applicant.batch)||{}).name;
    const batchSessions=batchName?training.sessions.filter(session=>session.batchName===batchName&&Array.isArray(session.attendance)):[];
    if(batchSessions.length){
      const present=batchSessions.filter(session=>session.attendance.some(entry=>entry.traineeName===applicant.name&&entry.status==='Present')).length;
      applicant.attendance=Math.round(present/batchSessions.length*100);
      applicant.attendanceSessions=batchSessions.length;
    }
  });
}
function publish(kind,snapshot){
  if(window.hrSaving){queuedSnapshots.set(kind,snapshot);return;}
  const state=window.hrLoadState;
  // withdrawn is a soft delete: hrApplicants blocks allow delete in firestore.rules
  // on purpose, so a withdrawn applicant's document is kept (for recovery/audit)
  // but filtered out of the active register here, same as an unchanged demo fixture.
  const live=snapshot.docs.map(d=>({...d.data(),id:d.id})).filter(record=>!record._demo&&!window.HRUI.isDemo(record,kind)&&!record.withdrawn);
  const liveIds=new Set(live.map(record=>record.id));
  const samples=sampleFixtures[kind].filter(record=>!liveIds.has(record.id))
    .map(record=>({...structuredClone(record),_sample:true}));
  data[kind]=[...live,...samples]
    .map(record=>kind==='applicants'?window.HRUI.normalizeApplicant(record):record);
  state[kind]=true;delete state.errors[kind];ready=state.applicants&&state.batches&&!Object.keys(state.errors).length;
  overlayTrainingTruth();
  notify();
}

async function init(){
  session=await requireRole('HR Specialist');
  const state=window.hrLoadState;
  const failed=(kind,error)=>{state.errors[kind]=describeError(error,kind==='applicants'?'load applicants':'load training batches');ready=false;notify()};
  onSnapshot(collection(db,'hrApplicants'),snapshot=>publish('applicants',snapshot),error=>failed('applicants',error));
  onSnapshot(collection(db,'hrBatches'),snapshot=>publish('batches',snapshot),error=>failed('batches',error));
  // Read-only: Store Trainer is still the only writer of these three. A
  // failure here only means certification/attendance stay at their last
  // known value -- it never blocks saving or viewing the applicant register.
  onSnapshot(collection(db,'trainingCertifications'),snapshot=>{training.certifications=snapshot.docs.map(d=>d.data());overlayTrainingTruth();notify();},error=>console.error('Could not load training certifications:',error));
  onSnapshot(collection(db,'trainingSessions'),snapshot=>{training.sessions=snapshot.docs.map(d=>d.data());overlayTrainingTruth();notify();},error=>console.error('Could not load training sessions:',error));
  onSnapshot(collection(db,'trainingCoaching'),snapshot=>{training.coaching=snapshot.docs.map(d=>d.data());overlayTrainingTruth();notify();},error=>console.error('Could not load training coaching records:',error));
  settings=await loadSettings(session).catch(()=>null);
  notify();
}
window.hrBackend={
  get ready(){return ready},
  flushUpdates(){const queued=[...queuedSnapshots];queuedSnapshots.clear();queued.forEach(([kind,snapshot])=>publish(kind,snapshot))},
  get session(){return session?{name:session.name,email:session.email}:null},
  async commit(before){
    if(!ready)throw new Error('Still connecting to Firebase. Try again in a moment.');
    for(const kind of ['applicants','batches']){
      const old=new Map(before[kind].filter(record=>record._sample).map(record=>[record.id,JSON.stringify(record)]));
      if([...old].some(([id,value])=>JSON.stringify(data[kind].find(record=>record.id===id))!==value)
        || data[kind].some(record=>record._sample && !old.has(record.id)))
        throw new Error('Sample records are read-only. Add a new record to save to Firestore.');
    }
    for(const applicant of data.applicants){
      if(applicant.deployed && applicant.certification!=='Certified')throw new Error('Only certified employees can be released.');
      if(!['New Applicant','For Screening','Shortlisted','Interview Scheduled','Interview Completed','For Further Review','Hired','Rejected','Assigned to Training'].includes(applicant.status))throw new Error('Invalid applicant status.');
    }
    for(const training of data.batches){
      if(!Number.isInteger(training.capacity)||!Number.isInteger(training.assigned)||training.capacity<1||training.assigned<0||training.assigned>training.capacity)throw new Error('Training capacity or assignment count is invalid.');
    }
    const batch=writeBatch(db);
    for(const [name,records,previous] of [['hrApplicants',data.applicants,before.applicants],['hrBatches',data.batches,before.batches]]){
      const old=new Map(previous.map(r=>[r.id,JSON.stringify(r)]));
      records.filter(r=>!r._sample && JSON.stringify(r)!==old.get(r.id)).forEach(record=>batch.set(doc(db,name,record.id),{...record,updatedAt:serverTimestamp(),updatedBy:session.email}));
    }
    // Mirror HR batch records and assigned employee identities into the
    // Store Trainer collection. Always write each batch so old HR batches
    // that predate the mirror are repaired on the next HR save.
    const oldBatches=new Map(before.batches.map(r=>[r.id,JSON.stringify(r)]));
    const assignedByBatch=new Map();
    data.applicants.filter(applicant=>!applicant._sample && applicant.employeeId && applicant.batch && applicant.batch!=='—' && !applicant.withdrawn).forEach(applicant=>{
      const trainees=assignedByBatch.get(applicant.batch)||[];
      trainees.push({applicantId:applicant.id,employeeId:applicant.employeeId,name:applicant.name,position:applicant.position||'',branch:applicant.branch||'',certification:applicant.certification||'In Training'});
      assignedByBatch.set(applicant.batch,trainees);
    });
    data.batches.filter(record=>!record._sample).forEach(record=>{
      const trainees=assignedByBatch.get(record.id)||[];
      batch.set(doc(db,'trainingBatches',record.id),{
      ...record, trainees, traineeCount:trainees.length, periodLabel:`${record.start}–${record.end}`,
      updatedAt:serverTimestamp(),updatedBy:session.email
      });
    });
    await batch.commit();
  },
  async saveSettings(){
    const value=readSettingsForm(document.getElementById('pageContent'));
    await saveSettings(session,value);settings=value;
  },
  applySettings(root){applySettingsForm(root,settings)},
  describeError
};
init().catch(error=>{console.error(error);window.hrLoadState.errors.connection=describeError(error,'load HR records');ready=false;notify()});
