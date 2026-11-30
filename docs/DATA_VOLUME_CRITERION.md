# Data volume criterion: current audit and import status

## Current status

The criterion is **not yet met**. This environment does not have a usable workbook reader or reviewed source mapping. The `references/` folder contains source workbooks whose titles indicate identifiable employee details, payroll/benefits, and loan data. No source rows have been imported, and no demo business activity has been fabricated to reach the threshold.

The only proven counts must come from authenticated Firestore reads, not workbook row counts, bundled browser fixtures, or generated display rows. The audit reports source-backed records and `_demo: true` records separately. At present, the source-backed count is simply the persisted unique document count for each collection; the application-level role filters and report periods can reduce counts further.

## Workbook inventory

`npm run data:inventory` lists the 14 `.xlsx`/`.xls` files without reading or printing cell content. Workbook sheet names, used ranges, headers, representative records, and row counts remain **uninspected** because this environment has no XLS/XLSX reader and cannot reach package registries. The legacy `.xls` file additionally requires a compatible binary workbook reader. Do not treat file names or sizes as row-count evidence.

The source titles indicate likely sensitive content in `New Employee Database.xlsx`, employee data/masterlists, employee number files, `Charges and Loans.xlsx`, benefits workbooks, and `HDMF_MC Pandi-October 2024.xls`. Keep all workbook contents out of version control and reports. Import only operational fields needed for a role, with existing role authorization and field-level minimization.

## UI register inventory and current source

The table list is maintained in `scripts/data-volume-audit.cjs`. Current application tracing found these distinct registers:

| Role / view | Register | Firestore source | Current limitation |
|---|---|---|---|
| Area Manager | Branch roster, branch reports, incident register, corrective action tracker | `areaBranches`, `areaDailyReports`, `areaIncidents`, `areaCorrectiveActions` | Backend snapshots; counts reflect selected date/status filters. Reports combine incidents/actions and period filters. |
| Supply Chain | Deliveries/receiving, procurement requests | `supplyDeliveries` | Four bundled scenario records are not eligible until persisted; procurement view is derived from the same source and may be a filtered subset. |
| Operations / Legal / Finance / Engineering | Assigned proposal/review table and department progress table | `siteApplications`, with decisions from department review collections | Role-scoped views of the same application records; saved review collections are separate. Current review pages load the application source; domain decisions overlay it. |
| Business Development | Applications, archive, report registers | `siteApplications`, `siteArchives` | Applications are read from Firestore; fixture records are excluded. Report rows follow date/type filters. |
| Executive | Site application register | `siteApplications`, `executiveReviews`, department review collections | Live Firestore snapshots, with fixture/document-evidence filtering. |
| Store Manager | Readiness checklist, tasks, issues, operational logs, daily reports, corrective actions (plus derived report registers) | `storeReadiness`, `storeTasks`, `storeIssues`, `storeOperationalLogs`, `storeDailyReports`, `storeCorrectiveActions` | Collections are live backend reads; initial local example rows are not eligible. Several registers are event/branch scoped. |
| Store Trainer | Batches, sessions, assessments, certification, retraining, report previews | `trainingBatches`, `trainingSessions`, `trainingAssessments`, `trainingCertifications`, `trainingCoaching` | Firestore snapshots; roster/reports are derived. Employee details remain role restricted. |
| HR Specialist | Applicants and HR batches (plus HR reports) | `hrApplicants`, `hrBatches`, training collections for limited certification context | HR applicant source contains sensitive records and remains restricted by current rules. |

Detail views, printable/CSV reports, and dashboard registers are derived from these collections and their same filters. The audit prints collection-level counts only; it does not assert that every filtered query or per-branch subset reaches 70. Synthetic records must not count as source-backed, and rows sharing document IDs count once.

## Commands

- `npm run data:inventory` — list workbook filenames only.
- `npm run data:emulator` — starts the Firestore emulator explicitly under `demo-b2b-operations`.
- `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run data:import` — emulator-only import. It refuses non-local hosts and Admin credentials. Supply `B2B_APPROVED_IMPORT_JSON` pointing to a reviewed manifest; source-backed rows require provenance, and demo rows require `_demo: true`, a `demoLabel`, and a `DEMO-` ID. Re-running uses stable IDs to update the same documents.
- `GOOGLE_APPLICATION_CREDENTIALS=/secure/path/service-account.json npm run data:audit` — read-only collection counts using an authorized Firebase Admin credential. Keep the credential outside this repository.
- `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run data:audit` — audit the local Firestore emulator.

The import currently refuses to proceed until an approved manifest exists. It writes only to the local emulator through the Firestore emulator REST API in batches of at most 400, uses stable IDs, rejects duplicate IDs and obvious sensitive field names, and requires provenance or an explicit demo marker. It never uses Admin credentials. After workbook sheets and field mappings have been reviewed, create the normalized manifest outside version control (or in a reviewed non-sensitive fixture) and exercise it in the emulator first. Never import raw payroll, benefits, loan, employee identifier, or contact columns into broad dashboard collections.

## Resetting demo data

No demo import/reset process is enabled by this criterion work. Do not delete existing Firestore documents. If a reviewed demo import is later added, tag each document with `_demo: true`, track exact IDs in an explicit manifest, and delete only those manifest IDs from a non-production project.

## Access and privacy

No Firestore rules were changed. The importer does not use client credentials or broaden client access. Existing HR rules continue to restrict applicant data; employee, pay, benefits, loan and government identifier fields are not fixtures and must not be placed in public or general operational records. Workbook files under `references/` are left untouched.
