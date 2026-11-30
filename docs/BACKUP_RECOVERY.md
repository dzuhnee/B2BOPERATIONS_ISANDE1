# Backup and Recovery — protect persistent data

Sprint 2 acceptance criteria (ISANDE2_JIRA_PLAN.md, "Backup and Recovery — protect persistent data"):
define backup frequency and retention; perform a backup and restore drill in a nonproduction
environment; record recovery time and missing-data window.

All persistent application data lives in Cloud Firestore, project `b2b-operations`
(`src/js/firebase.js`). There is no separate staging Firebase project, so the drill below uses the
**Firebase Local Emulator Suite** as the nonproduction environment — it reproduces Firestore's
export/import mechanics exactly, without touching the live project or needing GCP billing/credentials.

## 1. Backup policy for `b2b-operations`

| | Policy |
| --- | --- |
| **Mechanism** | Managed Firestore export (`gcloud firestore export` / `databases.exportDocuments` Admin API) to a dedicated GCS bucket, e.g. `gs://b2b-operations-backups/<date>/`. Same mechanism this drill exercises via the emulator's export endpoint. |
| **Frequency** | Daily, scheduled off-peak (02:00 Asia/Manila) via Cloud Scheduler → Cloud Function. The app's current write volume (dashboard actions, a handful of writes per user session) does not justify intraday backups yet. |
| **Retention** | 30 daily exports kept, plus the first export of each month retained 6 months. Enforce with a GCS Object Lifecycle rule (`age > 30` → delete) scoped to the daily prefix, so retention is automatic rather than a manual cleanup task. |
| **RPO target** | ≤ 24 hours, matching backup frequency. Revisit (move to every 6h) once the app carries real business data instead of demo/sample records. |
| **RTO target** | Documented from the drill below; re-measure against the live project before committing to an SLA, since emulator restore time does not scale the same way as `gcloud firestore import` against production data volumes. |
| **Scope** | All collections (`siteApplications`, `siteArchives`, `siteDocuments`, `executiveReviews`, `hrApplicants`, `hrBatches`, `areaBranches`, `areaDailyReports`, `areaIncidents`, `areaCorrectiveActions`, `areaPerformance`, `areaActivity`, `supplyDeliveries`, `supplyLaunchConfirmations`, `legalReviews`, `userSettings`, …) — a full-database export, not per-collection. |
| **Open dependency** | `firestore.rules` is written but not yet published to the live project (see README.md). Backup setup and rules publication should land together as part of prod-readiness, since both are currently gaps on the same project. |

## 2. Drill environment

- `firebase.json` + `.firebaserc` (projectId `demo-b2b-operations`) added to the repo so the drill is
  reproducible — the `demo-` prefix keeps the emulator fully offline, with no path to the real project.
- `scripts/backup-drill/seed.js` — seeds representative documents across 6 collections, reusing
  `fixtures/data-conversion-fixture.json` plus one extra doc each for `hrApplicants`, `areaBranches`,
  `legalReviews`, `userSettings`.
- `scripts/backup-drill/post-backup-activity.js` — writes 2 more documents *after* the backup point,
  standing in for normal app activity that happens between backups.
- `scripts/backup-drill/verify.js` — reads back a fixed list of document paths and reports which exist.

### Safe local data-volume staging

For testing additional normalized rows without changing production:

```bash
npm run data:emulator
# In another terminal, provide an approved normalized JSON manifest:
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 B2B_APPROVED_IMPORT_JSON=/absolute/path/manifest.json npm run data:import
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run data:audit
```

The import script rejects non-local emulator hosts and Admin credentials. Keep the emulator project ID `demo-b2b-operations`; never run this staging process with `b2b-operations`. Demo records must use `_demo: true`, a `demoLabel`, and a `DEMO-` ID, and are reported separately by the audit. Source-backed records need source/sheet provenance. Do not stage sensitive employee, pay, benefits, loan, or government identifier fields. This staging workflow is separate from the backup drill below and does not create a production backup.

To reproduce:

```bash
npx firebase emulators:start --only firestore --project demo-b2b-operations
# in another shell:
node scripts/backup-drill/seed.js
curl -X POST http://127.0.0.1:8080/emulator/v1/projects/demo-b2b-operations:export \
  -H "Content-Type: application/json" \
  -d '{"database":"projects/demo-b2b-operations/databases/(default)","export_directory":"/absolute/path","export_name":"backup-T0"}'
node scripts/backup-drill/post-backup-activity.js
# kill the emulator to simulate data loss, then:
npx firebase emulators:start --only firestore --project demo-b2b-operations --import=/absolute/path/backup-T0
node scripts/backup-drill/verify.js
```

## 3. Drill run — 2026-11-29

| Step | Time (UTC) | Detail |
| --- | --- | --- |
| Seed | 09:41:16 | 6 documents written across `supplyDeliveries`, `siteApplications`, `hrApplicants`, `areaBranches`, `legalReviews`, `userSettings`. |
| Backup (export) | 09:41:28 | Export completed in **82 ms**. |
| Post-backup activity | 09:41:33 | 2 more documents written (`supplyDeliveries/DEL-2026-0900`, `legalReviews/REV-2026-005`) — not covered by the backup. |
| Simulated failure | 09:41:40 | Emulator process killed; all in-memory data lost except what was exported at the backup step. |
| Restore | 09:41:50 → 09:41:53 | Fresh emulator instance started with `--import` pointed at the T0 export. **Restore time: 3.00 s** (cold-start of the emulator process; the 6-document import itself is negligible at this scale). |
| Verify | 09:41:53 | All 6 pre-backup documents present; both post-backup documents confirmed absent. |

**Recovery time (RTO, measured): 3.0 seconds** for this dataset size. This is a lower bound — it
reflects emulator process startup, not a production `gcloud firestore import` against a
multi-collection dataset at real volume. Re-run the equivalent drill against a non-prod GCP project
before relying on this number for an SLA.

**Missing-data window (RPO, measured): 12 seconds** in drill time — the gap between backup completion
(09:41:28) and the simulated failure (09:41:40). Both documents written in that gap were unrecoverable
from the backup, exactly as expected. In production this window is bounded by backup *frequency*, not
by anything measured in the drill: with daily backups, the worst case is **up to 24 hours** of writes
made right before a failure.

## 4. Outcome

The backup → restore mechanism is proven: an export taken at T0 fully recovers everything written
before T0 and nothing written after it. The policy in §1 (daily export, 30-day + monthly retention)
is the recommended production configuration; implementing it against the live `b2b-operations`
project requires GCP billing/credentials this environment doesn't have, so that wiring (Cloud
Scheduler job + GCS bucket + lifecycle rule) is tracked as a follow-up rather than completed here.
