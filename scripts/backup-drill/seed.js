// Seeds the Firestore emulator with a representative dataset for the backup/restore drill.
// Run only against FIRESTORE_EMULATOR_HOST — never against the live b2b-operations project.
const fs = require("fs");
const path = require("path");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
const PROJECT_ID = "demo-b2b-operations";

initializeApp({ projectId: PROJECT_ID });
const db = getFirestore();

const fixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../../fixtures/data-conversion-fixture.json"), "utf8")
);

// Extra representative collections beyond the data-conversion fixture, so the drill
// covers the same collection spread the dashboards actually read/write.
const extra = {
  hrApplicants: {
    "APP-2026-010": { id: "APP-2026-010", name: "Juana Dela Cruz", role: "Store Trainer", status: "Screening", _drill: true },
  },
  areaBranches: {
    "BR-PULILAN": { id: "BR-PULILAN", name: "Pulilan Junction", areaManager: "bea.hernandez@5joys.com", _drill: true },
  },
  legalReviews: {
    "REV-2026-004": { id: "REV-2026-004", applicationId: "TEST-PROP-001", decision: "Needs Clarification", _drill: true },
  },
  userSettings: {
    "bea.hernandez@5joys.com": { theme: "light", notifications: true, _drill: true },
  },
};

async function seed() {
  const batch = db.batch();
  let count = 0;

  for (const [collection, docs] of Object.entries(fixture)) {
    if (collection.startsWith("_")) continue;
    for (const [docId, data] of Object.entries(docs)) {
      batch.set(db.collection(collection).doc(docId), { ...data, _drill: true });
      count++;
    }
  }
  for (const [collection, docs] of Object.entries(extra)) {
    for (const [docId, data] of Object.entries(docs)) {
      batch.set(db.collection(collection).doc(docId), data);
      count++;
    }
  }

  await batch.commit();
  console.log(JSON.stringify({ seededAt: new Date().toISOString(), docCount: count }));
}

seed().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
