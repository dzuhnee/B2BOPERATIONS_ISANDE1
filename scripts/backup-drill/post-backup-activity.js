// Simulates normal app writes that happen *after* the backup snapshot is taken,
// so the drill can measure exactly what a restore from that snapshot would lose.
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
const PROJECT_ID = "demo-b2b-operations";

initializeApp({ projectId: PROJECT_ID });
const db = getFirestore();

async function run() {
  const now = new Date().toISOString();
  await db.collection("supplyDeliveries").doc("DEL-2026-0900").set({
    id: "DEL-2026-0900",
    item: "Receipt Printers",
    branch: "Pulilan, Bulacan",
    status: "In transit",
    writtenAt: now,
    _drill: true,
    _postBackup: true,
  });
  await db.collection("legalReviews").doc("REV-2026-005").set({
    id: "REV-2026-005",
    applicationId: "TEST-PROP-001",
    decision: "Approved",
    writtenAt: now,
    _drill: true,
    _postBackup: true,
  });
  console.log(JSON.stringify({ writtenAt: now, docs: ["supplyDeliveries/DEL-2026-0900", "legalReviews/REV-2026-005"] }));
}

run().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
