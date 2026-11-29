// Reads back the drill collections and reports which docs are present, so we can
// confirm exactly what a restore recovered and what fell inside the missing-data window.
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
const PROJECT_ID = "demo-b2b-operations";

initializeApp({ projectId: PROJECT_ID });
const db = getFirestore();

const CHECK = [
  ["supplyDeliveries", "DEL-2026-0731"], // seeded pre-backup
  ["siteApplications", "TEST-PROP-001"], // seeded pre-backup
  ["hrApplicants", "APP-2026-010"],      // seeded pre-backup
  ["areaBranches", "BR-PULILAN"],        // seeded pre-backup
  ["legalReviews", "REV-2026-004"],      // seeded pre-backup
  ["userSettings", "bea.hernandez@5joys.com"], // seeded pre-backup
  ["supplyDeliveries", "DEL-2026-0900"], // written after backup
  ["legalReviews", "REV-2026-005"],      // written after backup
];

async function run() {
  const results = {};
  for (const [collection, docId] of CHECK) {
    const snap = await db.collection(collection).doc(docId).get();
    results[`${collection}/${docId}`] = snap.exists;
  }
  console.log(JSON.stringify(results, null, 2));
}

run().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
