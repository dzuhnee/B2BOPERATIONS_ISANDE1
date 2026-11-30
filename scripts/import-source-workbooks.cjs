#!/usr/bin/env node
/* Offline-safe, emulator-only import scaffold. It deliberately does not parse
 * source workbooks until a privacy-reviewed mapping is provided. */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
const liveProject = 'b2b-operations';
const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'demo-b2b-operations';
if (!emulatorHost) {
  console.error('Refusing import: FIRESTORE_EMULATOR_HOST must point to the local Firestore emulator (expected 127.0.0.1:8080).');
  process.exit(2);
}
if (!/^127\.0\.0\.1:8080$|^localhost:8080$/.test(emulatorHost)) {
  console.error(`Refusing import: emulator host ${emulatorHost} is not the configured local emulator.`);
  process.exit(2);
}
if (projectId === liveProject || process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error('Refusing import: project/credentials resemble a live Admin environment. Emulator import uses demo-b2b-operations only.');
  process.exit(2);
}

const mappingPath = process.env.B2B_APPROVED_IMPORT_JSON;
if (!mappingPath) {
  const refs = path.join(root, 'references');
  const count = fs.existsSync(refs) ? fs.readdirSync(refs).filter(name => /\.xlsx?$/i.test(name)).length : 0;
  console.error('No approved, privacy-reviewed import mapping is configured.');
  console.error(`Found ${count} workbook(s); their cells have not been imported or printed.`);
  console.error('After reviewing workbook sheets and removing unnecessary sensitive fields, provide a normalized JSON manifest through B2B_APPROVED_IMPORT_JSON.');
  process.exit(2);
}

const manifest = path.resolve(mappingPath);
if (!fs.existsSync(manifest)) {
  console.error(`Import manifest not found: ${manifest}`);
  process.exit(2);
}
const imported = require(manifest);
const permittedCollections = new Set([
  'areaBranches','areaDailyReports','areaIncidents','areaCorrectiveActions','areaPerformance',
  'supplyDeliveries','siteApplications','siteArchives','storeReadiness','storeTasks','storeIssues',
  'storeOperationalLogs','storeDailyReports','storeCorrectiveActions','trainingBatches','trainingSessions',
  'trainingAssessments','trainingCertifications','trainingCoaching','hrBatches'
]);
const collectionRole = {
  areaBranches:'areaManager',areaDailyReports:'areaManager',areaIncidents:'areaManager',areaCorrectiveActions:'areaManager',areaPerformance:'areaManager',
  supplyDeliveries:'supplyChain',siteApplications:'siteApplications',siteArchives:'businessDevelopment',storeReadiness:'storeManager',storeTasks:'storeManager',storeIssues:'storeManager',
  storeOperationalLogs:'storeManager',storeDailyReports:'storeManager',storeCorrectiveActions:'storeManager',trainingBatches:'storeTrainer',trainingSessions:'storeTrainer',
  trainingAssessments:'storeTrainer',trainingCertifications:'storeTrainer',trainingCoaching:'storeTrainer',hrBatches:'hrSpecialist'
};
const docs = [];
for (const [collection, rows] of Object.entries(imported.collections || {})) {
  if (!permittedCollections.has(collection)) throw new Error(`Collection not approved for this import: ${collection}`);
  if (!Array.isArray(rows)) throw new Error(`${collection} must be an array`);
  const ids = new Set();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id.trim()) throw new Error(`${collection} has a row without a stable string id`);
    if (ids.has(row.id)) throw new Error(`${collection} contains duplicate id ${row.id}`);
    ids.add(row.id);
    if (row._demo !== true && (!row.provenance || !row.provenance.source || !row.provenance.sheet)) {
      throw new Error(`${collection}/${row.id} needs source and sheet provenance, or an explicit _demo: true marker`);
    }
    if (row._demo === true && (!row.demoLabel || !/^DEMO[-_]/i.test(row.id))) {
      throw new Error(`${collection}/${row.id} demo rows need a demoLabel and a DEMO- prefixed stable ID`);
    }
    const fieldNames = Object.keys(row).filter(key=>!['provenance','demoLabel'].includes(key));
    if (/salary|payroll|benefit|loan|ssn|tin|contact|phone|email|compensation|bank|accountnumber|address|birth|gender/i.test(fieldNames.join(' '))) {
      throw new Error(`${collection}/${row.id} has a sensitive field name; remove it or use its existing restricted feature`);
    }
    if (collection === 'siteApplications' && row._demo !== true) {
      throw new Error('Site applications are real business proposals; synthetic application records are not allowed.');
    }
    if (row._demo === true) {
      const role = collectionRole[collection];
      if (!role) throw new Error(`${collection}/${row.id} cannot contain demo records`);
      const fixture = {
        _demo:true,demoLabel:String(row.demoLabel),demoRole:role,provenance:{kind:'synthetic-demo',generatedBy:'data-import'},
        createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),
        ...row
      };
      row._demo=true; row.demoRole=role;
      row.provenance={kind:'synthetic-demo',generatedBy:'data-import'};
      row.createdAt=row.createdAt||fixture.createdAt;
      row.updatedAt=row.updatedAt||fixture.updatedAt;
    }
    docs.push({collection,id:row.id,data:row});
  }
}
if (!docs.length) throw new Error('Import manifest contains no documents.');

const host = `http://${emulatorHost}/v1/projects/demo-b2b-operations/databases/(default)/documents`;
function firestoreValue(value) {
  if (value === null) return {nullValue:null};
  if (Array.isArray(value)) return {arrayValue:{values:value.map(firestoreValue)}};
  if (typeof value === 'object') return {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([key,item])=>[key,firestoreValue(item)]))}};
  if (typeof value === 'number') return Number.isInteger(value) ? {integerValue:String(value)} : {doubleValue:value};
  if (typeof value === 'boolean') return {booleanValue:value};
  return {stringValue:String(value)};
}
async function main() {
  let written = 0;
  for (let offset=0; offset<docs.length; offset+=400) {
    const chunk = docs.slice(offset,offset+400);
    const writes = chunk.map(({collection,id,data})=>({
      update:{name:`projects/demo-b2b-operations/databases/(default)/documents/${collection}/${encodeURIComponent(id)}`,fields:Object.fromEntries(Object.entries(data).map(([key,value])=>[key,firestoreValue(value)]))},
      updateMask:{fieldPaths:Object.keys(data)}
    }));
    const response = await fetch(`${host}:commit`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({writes})});
    if (!response.ok) throw new Error(`Emulator write failed (${response.status}): ${await response.text()}`);
    written += chunk.length;
    console.log(`Imported ${written}/${docs.length} normalized records into demo-b2b-operations emulator.`);
  }
}
main().catch(error=>{console.error('Import failed:',error.message);process.exitCode=1;});
