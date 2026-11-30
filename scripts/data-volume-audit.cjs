#!/usr/bin/env node
/*
 * Read-only inventory/audit for the data-volume criterion.
 * Workbook contents are intentionally not parsed here: sources include employee,
 * compensation, benefits and loan information and require a locally approved
 * reader/mapping before import. Firestore counts are read from Admin credentials.
 */
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, applicationDefault, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const root = path.resolve(__dirname, '..');
const references = path.join(root, 'references');
const workbooks = fs.existsSync(references)
  ? fs.readdirSync(references).filter(name => /\.xlsx?$/i.test(name)).sort()
  : [];
const tables = [
  ['Area Manager · Branch roster', 'areaBranches'],
  ['Area Manager · Branch reports', 'areaDailyReports'],
  ['Area Manager · Incident register', 'areaIncidents'],
  ['Area Manager · Corrective action tracker', 'areaCorrectiveActions'],
  ['Supply Chain · Deliveries / receiving', 'supplyDeliveries'],
  ['Supply Chain · Procurement requests', 'supplyDeliveries'],
  ['Legal Head · Assigned reviews', 'siteApplications'],
  ['Finance Head · Assigned reviews', 'siteApplications'],
  ['Engineering Head · Assigned reviews', 'siteApplications'],
  ['Operations Head · Assigned proposals', 'siteApplications'],
  ['Executive · Site application register', 'siteApplications'],
  ['Business Development · Applications', 'siteApplications'],
  ['Business Development · Archive', 'siteArchives'],
  ['Store Manager · Launch readiness checklist', 'storeReadiness'],
  ['Store Manager · Readiness tasks', 'storeTasks'],
  ['Store Manager · Issues register', 'storeIssues'],
  ['Store Manager · Operational logs', 'storeOperationalLogs'],
  ['Store Manager · Daily reports', 'storeDailyReports'],
  ['Store Manager · Corrective actions', 'storeCorrectiveActions'],
  ['Store Trainer · Training module catalog', 'trainingBatches'],
  ['Store Trainer · Sessions', 'trainingSessions'],
  ['Store Trainer · Assessments', 'trainingAssessments'],
  ['Store Trainer · Certification status', 'trainingCertifications'],
  ['Store Trainer · Retraining register', 'trainingCoaching'],
  ['HR Specialist · Applicants', 'hrApplicants'],
  ['HR Specialist · HR planning templates', 'hrBatches'],
];
const demoRoleByTable={
  'Store Manager · Launch readiness checklist':'storeManager',
  'Store Manager · Readiness tasks':'storeManager',
  'Supply Chain · Deliveries / receiving':'supplyChain',
  'Supply Chain · Procurement requests':'supplyChain',
  'Store Trainer · Training module catalog':'storeTrainer',
  'HR Specialist · HR planning templates':'hrSpecialist'
};

async function main() {
  console.log('Workbook inventory (contents not read; local spreadsheet reader unavailable):');
  for (const name of workbooks) console.log(`- ${name}`);
  if (process.argv.includes('--inventory-only')) return;

  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.FIRESTORE_EMULATOR_HOST) {
    console.error('\nFirestore audit not run: set GOOGLE_APPLICATION_CREDENTIALS for an authorized Admin service account or FIRESTORE_EMULATOR_HOST for an emulator.');
    process.exitCode = 2;
    return;
  }
  const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'demo-b2b-operations';
  if (process.env.FIRESTORE_EMULATOR_HOST && !/^127\.0\.0\.1:8080$|^localhost:8080$/.test(process.env.FIRESTORE_EMULATOR_HOST)) {
    console.error(`\nRefusing audit: emulator host ${process.env.FIRESTORE_EMULATOR_HOST} is not the configured local emulator.`);
    process.exitCode = 2;
    return;
  }
  if (!getApps().length) {
    const options={projectId};
    if(!process.env.FIRESTORE_EMULATOR_HOST) options.credential=applicationDefault();
    initializeApp(options);
  }
  const db = getFirestore();
  console.log('\nPersisted Firestore row audit (one document per unique ID; _demo records shown separately):');
  console.log('Table\tCollection\tSource-backed\tDemo\tTotal\tThreshold\tStatus');
  let below = false;
  for (const [label, collection] of tables) {
    const snapshot = await db.collection(collection).get();
    const unique = new Map(snapshot.docs.map(doc => [doc.id, doc.data()]));
    const demo = [...unique.values()].filter(row => row._demo === true || row._drill === true).length;
    const eligible = unique.size - demo;
    const role=demoRoleByTable[label];
    const filteredDemo = role ? [...unique.values()].filter(row=>row._demo===true && row.demoRole===role) : [];
    const demoStatus = filteredDemo.length >= 70 ? '70 demo rows (not source-backed)' : `${filteredDemo.length} demo rows for this table`;
    const status = eligible >= 70 ? 'PASS' : 'BELOW 70';
    if (eligible < 70) below = true;
    console.log(`${label}\t${collection}\t${eligible}\t${demo}\t${unique.size}\t70\t${status}; ${demoStatus}`);
  }
  if (below) process.exitCode = 1;
}
main().catch(error => { console.error('Audit failed:', error.message); process.exitCode = 1; });
