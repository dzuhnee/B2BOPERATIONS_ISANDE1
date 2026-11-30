# BALIUAG POBLACION — LIVE SYSTEM DEMO SCRIPT

## 1. Why this script reads differently from the earlier two

`DEMO_SCRIPT_FROM_SITE_TO_STORE.md` (Balagtas Junction) and `PULILAN_JUNCTION_DEMO_SCRIPT.md` were written against an earlier build where almost every dashboard button only showed a success toast, in-memory edits vanished on reload, and nothing synced between roles. **That build no longer exists.** The app now signs in through real Firebase Authentication, and every dashboard writes through `demo-firestore.js` — a Firestore-shaped adapter that just gained one more capability: every collection is mirrored to `localStorage` and every write fires a `storage` event, so **any tab already open on another role's dashboard picks up the change live, with no reload.**

Concretely, this script's presenters can now truthfully say "watch this update on so-and-so's screen" for:
- Every department decision (Legal/Engineering/Finance/Operations **Approve / Request Revision / Reject**) — persists to `{department}Reviews/{proposalId}` and mirrors into `siteApplications.workflowStatus`, which Executive Management, Business Development, and the other three departments all read live.
- Business Development's **Submit Proposal**, document uploads (real files, chunked into Firestore, reopened later as a real blob — the "document eye" preview actually opens the uploaded PDF/image now), and **Archive**.
- HR's **Record Result / Mark as Hired / Reject / Assign to Training / Create Batch / Assign Employees / Release**, all committed through `hrBackend.commit()`.
- Store Trainer's **Save Attendance, Save Assessment, Certify, Assign Coaching, Complete Retraining, Add Batch Note** — `certifyEmployee()` and `completeCoaching()` re-read the actual persisted assessments/attendance/coaching records at save time and refuse the action if the evidence isn't really there. This is not a toggle; it is a real gate.
- Store Manager's every **Update** on Launch Readiness / Readiness Tasks / Launch Issues, plus **Request Opening Clearance** and every Post-Launch Reports save.
- Supply Chain's delivery/receiving/inventory/supplier-issue updates, and the Launch Confirmation send.
- Area Manager's **Save Review** on daily reports and incidents, **+ Log Incident**, **+ Create Action**, **+ Add Branch Note**, and **Send Reminder** — all of these now create or update real records (`areaIncidents`, `areaCorrectiveActions`, `areaBranches`, `areaDailyReports`).
- Executive Management's **Save Review** on the executive note modal.

A short, honest list of what is **still display-only** or **not a persisted write**, verified in this pass:
- The notification bell and the user-profile chevron are decorative on every dashboard except where a page explicitly says otherwise.
- Supply Chain's **Confirm Selected Branch** button does not write anything — it recomputes and shows a status line about the currently selected branch's readiness. **Confirm Supply Readiness & Notify Store Manager** (Launch Confirmation) does persist a record.
- HR's **View Batch** opens a real, live batch-detail view (not a no-op), but it is read-only by design — editing happens through **Edit Schedule** / **Assign Employees**.
- A few narrow legacy fixture IDs are explicitly excluded from department queues by `excludedProposalIds` lists (seed/test data cleanup) — irrelevant to a freshly created Baliuag proposal, which will never collide with those IDs.

Keep this list in your pocket during the demo: when in doubt about whether an action is "real," the default answer is now **yes**, and you should say so.

## 2. Demo objective and the five modules

The demonstration follows one new proposed branch — **Bee-to-Bee Baliuag Poblacion** — through the same five business modules as always:

1. Site application and viability evaluation
2. Cross-department review and approval
3. Recruitment, training, certification, and deployment readiness
4. Pre-opening readiness, supply resolution, and opening clearance
5. Post-opening reporting, corrective action, and executive monitoring

### Master identifiers — use these exactly, every screen

| Field | Value |
|---|---|
| Project ID | `PRJ-2026-063` |
| Site proposal ID (staged reference; the live submission mints its own ID — see the presenter cue in Scene 2) | `SP-2026-063` |
| Branch ID | `BR-033` |
| Branch name | `Bee-to-Bee Baliuag Poblacion` |
| Training batch | `TRN-2609-C` |
| Delivery | `DEL-2026-0855` |
| Launch issue | `ISS-2026-034` |
| Post-opening incident | `INC-2026-0915` |
| Corrective action | `CA-2026-063` |

Baliuag, Bulacan is not one of the towns already seeded in `src/js/demo-data.js` (which seeds Pulilan, Mexico, Pandi, Malolos, Paombong, Calumpit, Bocaue, Balagtas, San Jose del Monte, and Apalit) and is not the site of either earlier script, so nothing about this story will visually collide with existing fixture rows or archived records.

## 3. Cast and accounts

Confirmed current and unchanged in `src/js/auth-roles.js` — twelve Firebase-authenticated accounts, real passwords required (there is no "any password" shortcut anymore):

| Presenter | Demo responsibility | Login account | Page |
|---|---|---|---|
| ZEL | Business Development Officer | `sophia.ramirez@5joys.com` | `business-development.html` |
| ZEL | HR Specialist | `angela.santos@5joys.com` | `hr-specialist.html` |
| ZEL | Legal Head | `atty.maya.santos@5joys.com` | `legal-head.html` |
| LIA | Operations Head | `carlos.reyes@5joys.com` | `operations-head.html` |
| LIA | Store Trainer | `michael.dela.cruz@5joys.com` | `store-trainer.html` |
| LIA | Engineering Head | `engr.nina.cruz@5joys.com` | `engineering-head.html` |
| JN | Pre-opening Store Manager | `ruth.reyes@5joys.com` | `store-manager.html` |
| JN | Supply Chain Officer | `joel.navarro@5joys.com` | `supply-chain.html` |
| JN | Finance Head | `carlo.lim@5joys.com` | `finance-head.html` |
| ELLA | Area Manager | `bea.hernandez@5joys.com` | `area-manager.html` |
| ELLA | Executive Management | `maria.santos@5joys.com` | `executive-management.html` |
| ELLA | Post-opening Store Manager | `ruth.torres@5joys.com` | `store-manager.html` |

Both Store Manager accounts route to the same `store-manager.html`, and the current `store-manager-backend.js` hard-codes a single operating branch (`BR-001`, Pulilan) as its subject — so for Scene 7/post-opening, treat the Store Manager tab as "the Store Manager dashboard" generically rather than claiming it is literally scoped to Baliuag; say so plainly rather than overclaiming (see the accuracy cue in Scene 7).

### Recommended setup

1. Serve `src/` over HTTP (map search and geocoding need network access; opening the HTML files directly will not work).
2. Open one browser tab per account **before** the demo starts, and sign in to each with its real Firebase password ahead of time. Because sessions now persist through real Firebase Auth (not a localStorage trick), you can leave every tab signed in and simply arrange them in order.
3. Because writes now sync live across tabs, you no longer need to pre-stage most records — the live walkthrough itself creates them. You still must pre-stage anything described below as "staged" (e.g., the reassessment call-back state, the post-opening incident), because those depend on scenes you will not perform live in front of the audience.
4. Allow pop-ups for **Export Report** and for the real document-preview "eye" icon (it opens the uploaded file in a new tab).
5. Put the seven prepared PDF/JPG/PNG files for Baliuag in an easy-to-find folder before the panel arrives.

## 4. Master data to encode

### 4.1 Site proposal

| Field | Value | Note |
|---|---|---|
| Site location/search | `Baliuag Poblacion, Bulacan` | Resolve against the actual map search result near the Baliuag town plaza / public market. |
| Latitude / Longitude | System-generated from the selected map result | Read-only; read the actual value live. |
| Municipality / City | `Baliuag` | |
| Province / Region | `Bulacan / Central Luzon` | |
| Monthly rent | `92000` | PHP |
| Lease term | `5` | Years |
| Annual escalation | `5` | Percent |
| Advance and deposit | `4` | Months |
| Security deposit | `184000` | PHP |
| Target availability | `2026-09-20` | |
| Total lot area | `360` | sqm |
| Usable floor area | `190` | sqm |
| Frontage | `16` | Meters |
| Parking slots | `9` | |
| Property type | `Commercial Strip` | |
| Road access | `Major Road` | |
| Property notes | `Corner lot facing the Baliuag town plaza and public market access road; steady foot traffic from the tricycle terminal and the Saturday tiangge; three-phase power already installed; delivery access through the rear service alley; landlord permits exterior signage pending the zoning sign-off.` | |
| Analysis radius | `1.5 km` | Default |
| Seeded/reference viability score | `87%` | The live assessment is computed from real nearby-site/demographic inputs, so read the actual displayed score; use 87% only if you need a fallback number for slides. |
| Classification | `Highly Viable` | |
| Strengths | `Strong plaza-front visibility, dense commuter and market traffic, workable floor plan, and adequate parking.` | |
| Risks | `Confirm Saturday tiangge crowd impact on vehicle ingress and the pending exterior-signage permit.` | |
| Recommendation | `Proceed to cross-department review, subject to verified ingress and signage-permit evidence.` | |
| Proposed opening | `2026-11-02` | |
| Submitted date | `2026-09-01` | |
| Review deadline | `2026-09-05` | |

### 4.2 Supporting documents

Upload at least one real file live during Scene 2 — because `site-documents.js` genuinely chunks and stores the file in Firestore (mirrored to `localStorage`), whatever you upload will actually reopen later from any department tab via the document "eye" icon. Pre-encode names for the other six so every department's Supporting Documents list looks complete:

| Filename | Document label | Department |
|---|---|---|
| `SP-2026-063_Site-Proposal.pdf` | Site Proposal | Business Development |
| `SP-2026-063_Market-Evaluation.pdf` | Market Evaluation | Business Development |
| `SP-2026-063_Title-and-Tax-Declaration.pdf` | Ownership Document | Legal |
| `SP-2026-063_Draft-Lease.pdf` | Lease Information | Legal / Finance |
| `SP-2026-063_Zoning-and-Permit-Checklist.pdf` | Zoning and Permit Checklist | Legal |
| `SP-2026-063_Engineering-Site-Assessment.pdf` | Engineering Assessment | Engineering |
| `SP-2026-063_Financial-Feasibility.pdf` | Financial Feasibility Report | Finance |

The upload control accepts PDF, JPG, and PNG, up to 5 files, 10 MB each (`site-documents.js` `MAX_FILES` / `MAX_FILE_BYTES`).

### 4.3 Department decisions

Every checklist choice must read **Satisfied** before a department may **Approve** — this is enforced server-side now (each `*-backend.js` throws a `ValidationError` if any requirement is still `Not Reviewed`, `Needs Clarification`, or `Incomplete`), not just a UI convention.

| Department | Reviewer | Checklist items (current, verified in `legal-head.js` / `engineering-head.js` / `operations-head.js` / `finance-head.js`) | Approval remark to type |
|---|---|---|---|
| Legal | Atty. Maya Santos | Ownership verification · Lease agreement validity · Zoning compliance · Permit requirements · Contractual risks | `Ownership, lease, zoning, and permit evidence are complete and consistent; the pending exterior-signage sign-off does not block endorsement.` |
| Engineering | Engr. Nina Cruz | Site dimensions · Utility availability · Construction suitability · Safety requirements · Facility compliance | `Dimensions, three-phase power, delivery access, and facility layout are acceptable for build-out; monitor plaza-event crowding against the fire-exit clearance plan.` |
| Finance | Carlo Lim | Projected investment · Expected return · Operating cost estimate · Financial feasibility · Budget availability | `Projected investment and operating costs meet the approved budget and return threshold at the proposed rent and escalation schedule.` |
| Operations | Carlos Reyes | Regional expansion alignment · Operational capacity · Staffing feasibility · Accessibility and service potential · Store operating suitability | `Staffing plan, service access, and the Saturday-peak operating model meet Operations requirements.` |

Finance's decision form also carries a **real financial model** (`financialAssessment`: projected investment, annual net return, monthly operating cost, available budget, hurdle rate, evidence text) — `decision-backend.js` recomputes ROI against the hurdle rate server-side and refuses **Approve** if the numbers don't actually clear it. Encode:

| Field | Value |
|---|---|
| Projected investment | `13,200,000` |
| Annual net return | `2,100,000` |
| Monthly operating cost | `470,000` |
| Available budget | `18,000,000` |
| Hurdle rate | `12%` |
| Source reference | `Baliuag Poblacion financial feasibility model, v1, Sept 2026 — includes fit-out, opening inventory, and first-year staffing.` |

### 4.4 Recruitment and training

| Applicant ID | Employee ID | Employee | Position | Recruitment result | Training result |
|---|---|---|---|---|---|
| `APP-26142` | `EMP-26205` | Via Marquez | Service Crew | Hired | 93%, Certified |
| `APP-26144` | `EMP-26207` | Patrick Villaruel | Cashier | Hired | 89%, Certified |
| `APP-26147` | `EMP-26210` | Denise Aquino | Kitchen Crew | Hired | 71% first attempt → coaching → 85% reassessment → Certified |
| `APP-26150` | `EMP-26213` | Marco Dizon | Kitchen Crew | Hired | 90%, Certified |

Common fields: preferred branch `Bee-to-Bee Baliuag Poblacion`; documents `Verified`; interview status before the live HR action `Interview Completed`; interview score `88` or higher; batch after assignment `TRN-2609-C`; certification before trainer review `In Training`.

Training batch:

| Field | Value |
|---|---|
| Batch ID | `TRN-2609-C` |
| Batch name | `Baliuag Opening Team — Batch A` |
| Store Trainer | `Michael Dela Cruz` |
| Location | `5Joys Training Hub — Bulacan` |
| Start / End | `2026-10-05` / `2026-10-16` |
| Capacity / Assigned | `12` / `4` |
| Status before → after | `Ongoing` → `Completed` |

Denise Aquino's retraining record (this is enforced by real evidence checks in `store-trainer-backend.js` — pre-stage the "before" state for the live demo, and have the "after" state ready in a second tab or a quick second pass):

- Failed competency: `Kitchen Operations`
- First score / threshold: `71%` / `80%` → `Reassessment Required`
- Trainer coaching note: `Repeat knife-safety, hot-line sequencing, and closing-sanitation modules before reassessment.`
- Reassessment score: `85%` → `Passed`
- Certification: `Certified` / Deployment eligibility: `Ready for Deployment`

### 4.5 Launch readiness and supply

| Requirement | Category | Owner | Mandatory | Initial status | Final status |
|---|---|---|---|---|---|
| Equipment installation and test | Equipment | Engineering / Technical Team | Yes | In Progress | Complete |
| POS installation and transaction test | Systems | IT Team | Yes | In Progress | Complete |
| Facility and sanitation inspection | Facility | Engineering / Store Manager | Yes | Complete | Complete |
| Certified crew assignment | Staffing | HR / Store Trainer | Yes | Complete | Complete |
| Opening inventory delivery | Logistics | Supply Chain | Yes | Complete | Complete |
| Walk-in chiller delivery | Equipment | Supply Chain | Yes | Delayed (`DEL-2026-0855`) | Complete |
| Exterior signage | Facility | Contractor | No | Delayed (permit pending) | Complete |
| Occupancy and operating documents | Documents | Legal | Yes | Complete | Complete |

Delayed delivery:

| Field | Initial | Resolved |
|---|---|---|
| Delivery ID | `DEL-2026-0855` | Same |
| Item | `Walk-in Chiller × 1` | Same |
| Supplier | `ColdLine Equipment` | Same |
| Expected / Received qty | `1` / `0` | `1` / `1` |
| Original / Revised date | `2026-10-22` / `2026-10-25` | Same |
| Status | `Delayed` | `Received` |
| Corrective action note | `Supplier confirmed expedited delivery; Store Manager notified; temporary prep sequence adjusted.` | `Unit received in good condition, installed, tested, and acknowledged by Store Manager.` |

Launch issue:

- ID `ISS-2026-034` — `Walk-in chiller delivery delayed` — Owner `Supply Chain Officer — Joel Navarro` — Priority `Critical` — Status `In Progress` → `Resolved`
- Resolution note: `DEL-2026-0855 received Oct 25; quantity and condition verified; equipment test passed.`

Opening clearance: proposed opening `2026-11-02`; remark `All mandatory launch requirements are complete. Certified staffing, permits, equipment, systems, and opening inventory have been verified. DEL-2026-0855 is received and ISS-2026-034 is resolved.`; readiness `100%`; status after submission `Submitted`.

### 4.6 Post-opening reporting

Daily Operations Report:

| Field | Value |
|---|---|
| Report ID | `DOR-2026-1103-033` |
| Branch | `BR-033 — Bee-to-Bee Baliuag Poblacion` |
| Reporting date | `2026-11-03` |
| Sales status | `On target` |
| Sales summary | `₱121,780 gross sales; 598 transactions; ₱203.65 average ticket` |
| Attendance | `16 present / 17 scheduled; one reliever assigned` |
| Manager note | `Smooth first full day. Saturday tiangge crowd pushed the queue to 11 minutes from 12:00–12:40 PM; second cashier deployed.` |
| Status | `Submitted / For Area Manager Review` |

Incident and corrective action:

| Field | Value |
|---|---|
| Incident ID | `INC-2026-0915` |
| Incident | `Walk-in chiller door-seal gap detected` |
| Category / Priority | `Equipment` / `High` |
| Status | `Action Required` |
| Immediate control | `Affected stock transferred to the backup reach-in; holding temperatures verified.` |
| Corrective action ID | `CA-2026-063` |
| Corrective action | `Replace door seal, recalibrate thermostat, attach 48-hour compliant temperature log.` |
| Owner / Due date | `Store Manager / Technical Team` / `2026-11-07` |
| Area Manager note | `Maintain backup cold storage until two full days of compliant readings are attached.` |
| Final status | `Monitoring`, then `Resolved` after evidence is attached |

### 4.7 Executive lifecycle record

| Field | Value |
|---|---|
| Project / Branch | `PRJ-2026-063 / BR-033` |
| Site / Region | `Bee-to-Bee Baliuag Poblacion / Central Luzon` |
| Target / Actual opening | `2026-11-02 / 2026-11-02` |
| Approval / Staffing / Supply / Launch | `100%` each |
| Early performance | `90%` |
| Project status | `Operational — First 90 Days` |
| Risk | `Medium` |
| Management attention | `Monitor INC-2026-0915 and CA-2026-063 until 48-hour temperature evidence is complete.` |

## 5. Full live presentation script

## Scene 1 — The opportunity

### ELLA — Executive Management
Account: `maria.santos@5joys.com`

1. Start on the login page. Sign in with Maria's real password.
2. **Executive Overview** — the four KPI cards: Total Projects, Approved Sites, Active Projects, High Risk.
3. Click the quarter selector and briefly show Q1–Q4, then return to the current quarter.
4. Point to **Franchise Expansion Pipeline**, **Executive Summary**, **Regional Performance**, and **Executive Alerts**.
5. Open **Branch Expansion** — explain the detailed view of projects moving from application to operational status.
6. Open **Performance Analytics** — franchise performance, regional results, expansion targets.
7. Open **Executive Alerts** — consolidated risks requiring management attention.
8. Open **Reports** — explain that this is where management pulls consolidated reports generated from every module.
9. Open **Settings** — profile and notification preferences.
10. Return to **Executive Overview**.

Narration:

> "We've identified an opportunity to open a new Bee-to-Bee branch in Baliuag, Bulacan. This command center gives management an organization-wide view, but the lifecycle begins with a properly documented site application. We'll evaluate the location, secure four departmental endorsements, recruit and certify the team, complete launch readiness, and monitor the store after opening — and because this system now keeps every dashboard in sync in real time, you'll see each stage actually land on the next role's screen as we go. Business Development, the site is yours."

Handoff: ELLA → ZEL.

## Scene 2 — Module 1: Site application and viability evaluation

### ZEL — Business Development Officer
Account: `sophia.ramirez@5joys.com`

#### Page walkthrough

1. Confirm the identity in the header reads Sophia Ramirez / Business Development.
2. **Overview** — Total Applications, Active Sites, Average AI Score, Pending Analysis, and the Recent Site Applications preview.
3. **Site Applications** — explain the real, live proposal register: location, municipality, status, viability score, and surrounding commercial indicators per card.
4. **Viability Analysis** — the standalone location-analysis workspace (location search, map pin, factor breakdown). Mention it, but perform the live assessment inside the proposal form instead.
5. **Recommendations** — sites with strong potential that Business Development has flagged for endorsement.
6. **Archived Sites** — rejected or deferred locations kept for audit. None of these are Baliuag.
7. **Reports** — Business Development's authorized export types (see below).
8. **Settings** — profile and preferences.
9. Return to **Overview**.

#### Create the Baliuag proposal

1. Click **New Site Proposal**.
2. Site Location: type `Baliuag Poblacion, Bulacan`, click **Search Map**, confirm the pin and the auto-filled latitude/longitude/address.
3. Set Municipality/City to `Baliuag`, Province/Region to `Bulacan / Central Luzon`.
4. Enter every Lease Parameter and Property Dimension from Section 4.1.
5. Select **Commercial Strip** and **Major Road**.
6. Paste the property notes.
7. Upload at least one real prepared file at the Land Title Documents zone — this is a genuine upload now; it will actually be retrievable later from every department tab.
8. Leave Analysis Radius at `1.5 km`.
9. Click **Assess Viability** → in the confirmation dialog, **Run Analysis**.
10. Walk through the real factor breakdown shown (nearby commercial drivers, demographic/traffic/competitor/accessibility/lease/property factors) and read the actual computed score aloud — do not promise exactly 87%; the live analysis is driven by the real map/location inputs you just entered, not a fixed number.
11. Click **Submit Proposal**. This now runs a real transaction (`saveSiteProposal`) that creates the `siteApplications` document with `workflowStatus` set to `Pending Review` for all four departments.
12. Read the generated site ID in the success dialog, then click **View Application** and confirm the new card appears first on **Site Applications**.

Presenter cue: the generated ID is produced at submission time and will not literally read `SP-2026-063` — use the generated ID for the live record, and keep `SP-2026-063` only as this script's shorthand when narrating to the audience.

Optional reporting: open **Export Report**, show the two authorized types (Site Viability Evaluation Report; Cross-Department Approval Status and Decision Report), set the scope to the new Baliuag record, **Generate Report**.

Narration:

> "The application captures more than an address — exact map location, lease exposure, dimensions, access, uploaded evidence, and local commercial indicators, scored and explained by factor rather than as a single opaque number. The moment I submit, this record is live in Firestore — Legal, Engineering, Finance, and Operations will see it appear in their queues without anyone refreshing anything."

Handoff: ZEL → LIA.

## Scene 3 — Module 2: Cross-department review and approval

All four department pages share the same layout — **Overview** (role KPIs, assigned table, attention cards), **Assigned Proposals / Assigned Reviews**, **Approval Progress**, **Needs Attention**, **Reports**, **Settings** — plus, inside a proposal: overview, department checklist, supporting documents, approval progress, prior comments, and decision controls.

### LIA — Operations Head, initial review
Account: `carlos.reyes@5joys.com`

1. **Overview** — Assigned Proposals, Pending Review, Revision Requested, Approved, Overdue Reviews.
2. Click **Review now** in the alert banner → **Needs Attention**.
3. **Assigned Proposals** → search `Baliuag`, demonstrate the Status and Location filters and the sort control, then clear/reset.
4. Open the Baliuag proposal. **It is already there, live, because ZEL's submission a minute ago wrote straight to the collection this page is subscribed to** — point this out explicitly; it is the headline feature of this script.
5. Review address, opening date, submitting officer, viability score, classification, strengths, risks, recommendation.
6. In Supporting Documents, click the eye icon on the file ZEL uploaded — it genuinely opens the real uploaded file in a new tab now.
7. Work the Operations checklist (Section 4.3); change **Staffing feasibility** from its default to **Satisfied**. For this first pass, leave the proposal open without submitting a decision — close the modal.
8. Open **Approval Progress** — explain the consolidated stage view: Business Development → Legal → Engineering → Finance → Operations → Final Approval.
9. Open **Reports** and **Settings** briefly.

Narration:

> "Operations checks whether this is not only a viable location but an operable store — service capacity, staffing feasibility, access, and the proposed operating model. This queue is reading the exact record Business Development just created; there is no second copy of the data anywhere."

Handoff: LIA → ZEL.

### ZEL — Legal Head
Account: `atty.maya.santos@5joys.com`

1. **Overview** — Legal Reviews, Pending Verification, Contract Exceptions, Cleared for Endorsement, Overdue Reviews.
2. **Assigned Reviews** → search `Baliuag` → open the proposal.
3. Review the title/tax declaration, draft lease, and zoning/permit checklist entries.
4. Work the Legal checklist; change **Zoning compliance** to **Satisfied**; enter the Legal remark from Section 4.3.
5. Click **Approve** → **Confirm Submission**. This writes a real `legalReviews/{id}` document inside a transaction and mirrors `workflowStatus.legal` onto the `siteApplications` record.
6. Show the success toast and the row now reading **Approved** — then say plainly that this status is now visible to Executive Management and every other department tab, live.
7. Open **Approval Progress** to show the staged lifecycle.
8. Open **Reports** and **Settings**.

Buttons not used in the happy path: **Request Revision** and **Reject** both require remarks and write a real, differently-statused record; **Cancel**/X discards without saving.

Narration:

> "Legal validates ownership, lease enforceability, zoning, permits, and contractual exposure. The evidence is complete, so I'm recording Legal's approval — and because this write goes straight to Firestore, it's already visible everywhere else."

Handoff: ZEL → JN.

### JN — Finance Head
Account: `carlo.lim@5joys.com`

1. **Overview** — Financial Reviews, Models Pending, Budget Exceptions, Investment Cleared, Overdue Reviews.
2. **Assigned Reviews** → search `Baliuag` → open the proposal.
3. Discuss the ₱92,000 monthly rent, five-year lease, escalation, deposit, and the financial-feasibility document.
4. Work the Finance checklist; change **Operating cost estimate** to **Satisfied**.
5. Fill in the real financial model fields from Section 4.3 (projected investment, annual net return, monthly operating cost, available budget, hurdle rate, source reference) — this is now server-validated: Finance's **Approve** will be refused if the ROI does not actually clear the hurdle rate or the investment exceeds the available budget.
6. Enter the Finance remark, click **Approve** → **Confirm Submission**.
7. Confirm the toast and the Approved row.
8. Open **Reports** — Approval Status report and Executive Franchise Expansion Summary.
9. Open **Settings**.

Narration:

> "Finance checks whether the opportunity remains attractive after lease, fit-out, opening inventory, staffing, and continuing operating costs — and the system itself now checks the arithmetic before it lets me approve. The model clears the threshold, so Finance approves the investment."

Handoff: JN → LIA.

### LIA — Engineering Head
Account: `engr.nina.cruz@5joys.com`

1. **Overview** — Technical Reviews, Site Evidence Pending, Safety Exceptions, Build-Ready Sites, Overdue Reviews.
2. **Assigned Reviews** → search `Baliuag` → open the proposal.
3. Review floor area, frontage, utilities, delivery access, and the engineering assessment document.
4. Work the Engineering checklist; change **Construction suitability** to **Satisfied**; enter the Engineering remark.
5. Click **Approve** → **Confirm Submission**. Confirm the toast and Approved row.
6. Open **Reports** — Approval Status and Launch Readiness reports.
7. Open **Settings**.

Narration:

> "Engineering confirms the approved concept can actually be built and operated safely at this location — dimensions, utilities, delivery access, and facility requirements are acceptable, so Engineering endorses the site."

### LIA — Operations Head, final operating endorsement

Return to the already-open Carlos Reyes tab — **do not reload it**; show that Legal/Finance/Engineering's approvals already appear in its Approval Progress view without any action on this tab.

1. Reopen the Baliuag proposal; confirm every Operations checklist item is Satisfied.
2. Enter the Operations remark, click **Approve** → **Confirm Submission**.
3. Open **Approval Progress** and point to all four departmental approvals now recorded.

Accuracy cue: this is Operations' ordinary **Approve** action, same control the other three departments used — there is still no separate "Final Approve" button in the UI. Frame the next stage as "queued for final approval and branch development" rather than claiming a dedicated final-approval control exists.

Handoff: LIA → ZEL.

## Scene 4 — Module 3: Recruitment

### ZEL — HR Specialist
Account: `angela.santos@5joys.com`

#### Page walkthrough

1. **Overview** — Total Applicants, For Screening, Interview Scheduled, Hired, In Training, Certified, Not Deployment Ready; the Applicant Pipeline chart; **Review readiness** → **Deployment Readiness**.
2. **Applicants** — demonstrate the search plus Status, Position, Branch, Certification filters; filter Branch to Baliuag.
3. **Training Batches** — explain trainer, location, schedule, capacity, assigned, available slots, status per card.
4. **Certification** — training/certification status view; the **Release** control is gated to Certified employees only.
5. **Deployment Readiness** — the final HR gate; uncertified employees stay blocked.
6. **Needs Attention**, **Reports**, **Settings**.

#### Hire a qualified applicant

1. Click **View Applicant** for Via Marquez (or another staged Baliuag applicant).
2. Walk through Applicant Profile, Submitted Documents, Recruitment History, and Available Actions.
3. Click **Record Result**: score `93`, Recommendation `Recommended`, remarks `Strong service orientation; passed branch-readiness interview`, Final Decision `Hired`. Click **Record Result** in the modal.
4. Confirm the toast: hired, employee record generated. This is a real `hrBackend.commit()` write — it is visible to the Store Trainer dashboard's live `hrApplicants` subscription the moment it lands.

#### Create and fill the training batch

1. **Training Batches** → **+ Create Batch** → enter the Section 4.4 values → **Create Batch**.
2. On the new card, **Assign Employees** → select the four staged Baliuag hires → confirm `TRN-2609-C` → **Confirm Assignment**.
3. Open **Certification** and **Deployment Readiness** again to show the newly assigned employees sitting at **In Training**, not yet deployable.

Narration:

> "HR keeps the full recruitment trail together — documents, interview, decision, employee ID, training assignment, certification, and deployment eligibility. Hiring alone doesn't make someone deployable; and the moment I assign this batch, the Store Trainer's dashboard already knows about these four people, live, because it reads the same `hrApplicants` collection I just wrote to."

Handoff: ZEL → LIA.

## Scene 5 — Training and certification

### LIA — Store Trainer
Account: `michael.dela.cruz@5joys.com`

#### Page walkthrough

1. **Overview** — Assigned Trainees, Sessions Completed, Pending Assessments, Certification Rate, Training Batch Progress, Recent Activity, Trainees Requiring Action.
2. **Training Batches** — locate `TRN-2609-C — Baliuag Opening Team — Batch A`, show the four trainees HR just assigned arriving live. **+ Add Batch Note** is real now — add one (e.g. "Confirm uniform sizes before opening week") and show it persist to the batch record.
3. **Training Sessions** — create one live via **+ New Session** with the batch roster, or open an existing session and run **Save Attendance** for a subset of trainees; this writes a real attendance record and recomputes present/absent counts.
4. **Assessments** — explain the live assessment queue, including placeholder rows auto-created for newly assigned trainees who have no score yet.

#### Demonstrate failure and retraining

1. Open Denise Aquino's placeholder assessment, run **Save Assessment** with score `71`, remarks `First attempt below threshold.` — the system computes **Reassessment Required** itself (score < 80).
2. Open **Certifications** — point to the **For Certification / Certified / Requires Retraining / Not Eligible** buckets and show Denise sitting in **Requires Retraining**.
3. Click **Assign Coaching** for Denise with the Section 4.4 coaching note and a due date — this is a real, gated write (`assignCoaching`); it refuses to create a second active plan if one already exists.
4. Move to the pre-staged "after" state: Denise's reassessment at `85%` already recorded (stage this in a second tab beforehand, since you cannot compress two real calendar weeks into the live demo). Open **Complete Retraining**/`completeCoaching` for her plan with closing remarks.
5. Click **Certify** for Denise. This is the real gate: `certifyEmployee()` re-reads her actual persisted assessments, session attendance, and coaching completion before writing the certification — if any of those are missing, the certify call itself throws, not just a UI warning.
6. Open **Training Progress** — overall completion, certification rate, coaching needed, reports submitted, batch ranking, trainer priorities.
7. **Reports**, **Settings**.

Narration:

> "Attendance alone isn't enough — the system itself checks that a real passing assessment, real attendance, and any required retraining actually exist before it will let me certify someone. Denise scored 71% on her first attempt, so Certify would have simply failed if I'd tried it early. After coaching and a verified 85% reassessment, Certify now succeeds, and that status is immediately visible back on HR's Certification and Deployment Readiness screens."

Handoff: LIA → JN.

## Scene 6 — Module 4: Launch readiness

### JN — Store Manager, pre-opening
Account: `ruth.reyes@5joys.com`

#### Page walkthrough

1. Note up front: the current Store Manager backend is hard-wired to a single operating branch record (`BR-001`) rather than per-proposal — narrate this dashboard as "the Store Manager's launch-readiness workspace" rather than claiming every field already says Baliuag; stage the readiness rows' content (requirement text, evidence) to read Baliuag even though the branch header itself may not.
2. **Overview** — Launch Readiness percentage, Remaining Tasks, Open Issues, Clearance Status, Launch Timeline, Today's Priorities, Launch Issues Requiring Attention.
3. **Launch Readiness** — overall completion, mandatory completion, pending verification, critical blockers, and the requirement/category/owner/evidence/status table. **+ Add Requirement** and every row's **Update** are real writes (`storeManagerBackend.createRecord` / `updateRecord`).
4. Open the walk-in chiller requirement; show status `Delayed`, delivery reference `DEL-2026-0855`. Leave it unresolved for now (**Cancel**).
5. **Readiness Tasks** — **+ Add Task** and per-row **Update** for task/owner/status/priority.
6. **Needs Attention**.
7. **Launch Issues** — **Report Issue** creates a real blocker; open `ISS-2026-034 — Walk-in chiller delivery delayed`, leave it Critical/In Progress for now.
8. **Opening Clearance** — show the request is disabled while a mandatory requirement is incomplete and a Critical issue is open.
9. **Post-Launch Reports** (preview only at this point), **Reports**, **Settings**.

Narration:

> "The launch checklist brings staffing, equipment, systems, facilities, documents, and supply evidence into one readiness view, and every update here is a real write other roles can see. The chiller delivery is mandatory and its issue is Critical, so opening clearance is correctly blocked."

Handoff: JN Store Manager → JN Supply Chain Officer.

### JN — Supply Chain Officer
Account: `joel.navarro@5joys.com`

#### Page walkthrough

1. **Overview** — Branches Preparing, Incoming Deliveries, Delayed/Incomplete, Supply Ready, Launch Supply Readiness, Recent Supply Activity, Deliveries Requiring Action.
2. **Needs Attention** → **Supplier Issues** — the issue and corrective-action log; **+ Report Issue** is a real write.
3. **Supply Readiness** — equipment, opening inventory, fixtures/supplies, overall readiness. Click **Confirm Selected Branch** and say plainly that this recomputes and displays a status line — it does **not** persist anything; it is the one clearly-labeled "informational, not a write" control left on this page.
4. **Deliveries** — locate `DEL-2026-0855`.

#### Record the delay, then the receipt

1. **Update** → Delivery Status `Delayed`, Received Quantity `0`, Revised Delivery Date `2026-10-25`, Condition/Corrective Action note from Section 4.5 → **Save Update**. Real write.
2. Reopen the same delivery (or the pre-staged resolved version) → Delivery Status `Received`, Received Quantity `1`, note "Unit received in good condition, installed, tested, and acknowledged by Store Manager." → **Save Update**.
3. **Receiving** — **+ Record Receipt**, **Receive**, **Verify**.
4. **Inventory** — **+ Update Stock**; required/available/pending/variance/status.
5. **Launch Confirmation** — review Recipient/Subject/Message, then click **Confirm Supply Readiness & Notify Store Manager**. Unlike **Confirm Selected Branch**, this one is a real persisted write (`launchConfirmation` with `updatedAt`/`updatedBy`) — say so.
6. **Reports**, **Settings**.

Narration:

> "Supply Chain records both the exception and its corrective action as real data, not just a message. Once the quantity and condition are verified, I change the delivery to Received — and because the store manager's Launch Readiness screen reads this same delivery record by ID, the chiller requirement there will reflect this the moment I save."

#### Return to JN — Store Manager

Return to the open Ruth Reyes tab **without reloading**.

1. **Launch Issues** → open `ISS-2026-034` → Status `Resolved`, resolution note → **Save Update**.
2. **Launch Readiness** → open the walk-in chiller requirement → Status `Complete`, evidence note → **Save Update**; repeat for any other remaining mandatory item.
3. Confirm Overall Completion `100%`, Mandatory Complete = Mandatory Total, Pending Verification `0`, Critical Blockers `0`.
4. **Opening Clearance** — confirm both validation rows pass; Proposed Opening Date `2026-11-02`; enter the clearance remark from Section 4.5; click **Request Opening Clearance**.
5. Show Current Status `Submitted` and the success toast — this is a real write too.

Narration:

> "The supply exception is closed, its evidence is attached to the readiness requirement, and every mandatory item is complete. I can now request opening clearance for November 2."

Handoff: JN → ELLA.

## Scene 7 — Store reporting

### ELLA — Store Manager, post-opening
Account: `ruth.torres@5joys.com`

Accuracy cue up front: this is the same Store Manager dashboard and the same hard-coded operating-branch backend as Scene 6 — say plainly that the "post-opening" distinction here is narrative, not a second branch record in the system. Stage the report content to read Baliuag.

1. **Post-Launch Reports**. If locked, click **Preview Mode**.
2. Walk through the four report cards: Daily Operations Report, Operational Log, Incident Reports, Corrective Actions.
3. **Open** Daily Operations Report → enter the Section 4.6 values → **Save Update**. Real write.
4. **Open** Operational Log → enter a peak-hour queue note → **Save Update**.
5. **Open** Incident Report → enter the chiller door-seal incident and immediate control → **Save Update**.
6. **View** Corrective Actions.
7. Optional: **Export Report** → Daily Branch Operations Report or Incident and Corrective Action Report.

Accuracy cue: these Store Manager reports and the Area Manager's register are still separate collections — the Area Manager's matching Baliuag daily report and incident must be pre-staged for Scene 8, exactly as before. This is the one place in the current build where cross-role live sync does **not** reach, and you should say so rather than imply otherwise.

Narration:

> "Opening the store doesn't end the process — the Store Manager submits the operating summary, meaningful daily events, and incidents through the same system. Here we're escalating a chiller door-seal gap after securing the affected stock."

## Scene 8 — Module 5: Post-opening monitoring

### ELLA — Area Manager
Account: `bea.hernandez@5joys.com`

#### Page walkthrough

1. **Overview** — Branches Monitored, Reports Submitted, Open Incidents, Average Performance, Branch Performance, Recent Activity, Incidents Requiring Review.
2. **Branches** — locate `BR-033 — Bee-to-Bee Baliuag Poblacion`; manager, daily report, performance, status. Click **+ Add Branch Note** and show it persist — this is now a real write (`saveRecord('areaBranches', branch.id, {note}, session)`).
3. **Daily Reports** — locate `DOR-2026-1103-033`, click **Review**, enter the review note from Section 4.6, click **Save Review**. Real write (`saveRecord('areaDailyReports', ...)`).
4. **Incident Logs** — locate `INC-2026-0915`, click **Review**, enter the Area Manager note, **Save Review**. Real write.
5. Demonstrate **+ Log Incident** live for a second, lower-stakes example (e.g. a minor signage issue) — this calls `createWithSequence('areaIncidents', ...)` and mints a real `INC-2026-####` ID on save; show it appear in the register immediately.
6. **Corrective Actions** — identify `CA-2026-063`; owner, due date, progress, status. Demonstrate **+ Create Action** live — real write, mints a real `CA-2026-###` ID.
7. **Performance** — area average, top branch, target attainment, most improved branch, branch ranking, manager priorities. Add a coaching/recognition note on one branch and show it save.
8. **Needs Attention**, **Reports**, **Settings**. Demonstrate **Send Reminder** on the Baliuag daily report — real write (`reminderSent:true`).

Narration:

> "The Area Manager gets one consolidated operating view across assigned branches — and every control on this page that looks like a management action now actually is one. I can log a new incident, open a corrective action, leave a branch note, or send a reminder, and each of those creates a real record the moment I click it."

Handoff: ELLA remains in control and switches to Executive Management.

## Scene 9 — Executive view

### ELLA — Executive Management
Account: `maria.santos@5joys.com`

1. Return to **Executive Overview**; point to the KPI cards and Franchise Expansion Pipeline.
2. **Branch Expansion** — locate or narrate the Baliuag staged lifecycle row; walk the pipeline counts from Applications through Operational.
3. **Performance Analytics** — revenue growth, active franchises, pending approvals, expansion goal, regional ranking, executive priorities.
4. **Executive Alerts** — identify the Baliuag incident/corrective-action risk if staged.
5. Open an executive review note on the Baliuag application (the real **Save Review** modal wired in `executive-management-backend.js`) and enter a short management note — show this persist via a real transaction against `executiveReviews/{id}`.
6. **Reports** → **Export Report** → scroll the ten authorized report types (Site Viability; Cross-Department Approval Status and Decision; Recruitment Pipeline and Applicant Status; Training Completion and Certification; Store Launch Readiness and Opening Clearance; Supply Readiness and Delivery Exception; Daily Branch Operations; Incident and Corrective Action; Branch Performance Summary; Executive Franchise Expansion Summary).
7. Select **Executive Franchise Expansion Summary Report**, set the period and Baliuag scope, **Generate Report**.
8. **Settings**.

Accuracy cue: there is still no dedicated Module-1–5 drill-down page on Executive Management — the five modules are a narrative frame over Overview/Branch Expansion/Performance Analytics/Alerts/Reports, not five literal screens.

Narration:

> "Executive Management sees the complete management picture — the expansion pipeline, departmental decisions, staffing and certification readiness, launch dependencies, operational performance, and active risks, nearly all of it reading the same live records every other role just wrote. The Baliuag project is now Operational and remains monitored through its first 90 days."

## Scene 10 — Final statement

All four presenters stand together.

ZEL:
> "Module 1 identifies and evaluates the right site, and Module 3 builds a documented recruitment path from applicant to deployable employee — and this time, every one of those steps writes a record the next person down the line can already see."

LIA:
> "Module 2 gives every required department a structured, now server-validated review, while training turns hired employees into certified store teams through a certification gate that actually checks its own evidence."

JN:
> "Module 4 coordinates the branch, its tasks, equipment, supplies, issues, and evidence before opening clearance — live, across Store Manager and Supply Chain, without anyone refreshing a page."

ELLA:
> "Module 5 keeps branch operations visible after launch and gives management a consolidated, genuinely synchronized view of performance and risk."

ALL:
> "Bee-to-Bee Operations doesn't just manage a branch — it manages the entire journey from site to store, and now the system itself keeps every role honest about what's actually true at each step."

## 6. Per-role page and button reference

### Common shell and modal controls

- **LOGIN** is real Firebase Authentication now — a wrong password is rejected, and there is no "any non-empty password" shortcut.
- The **notification bell** and **user-profile chevron** are decorative on every dashboard except the Area Manager bell, which still has no dropdown wired in this build — treat both as visual on every page.
- **Export Report** opens Report Type / Period From / Period To / Branch-Project-Regional Scope, then **Generate Report** opens a real printable window; **Print / Save as PDF** uses the browser print dialog.
- **Cancel**, X, clicking the modal backdrop, and Escape close a dialog without applying the pending action.
- **Log Out** now actually ends the Firebase session (`signOut(auth)`) in addition to clearing local session keys.

### 6.1 Sophia Ramirez — Business Development
Pages: Overview · Site Applications · Viability Analysis · Recommendations · Archived Sites · Reports · Settings.
Real writes: **Submit Proposal** (transactional create), document upload (real chunked Firestore file), **Archive**, **Save Recommendations**. **Assess Viability → Run Analysis** computes a live score from the entered inputs.

### 6.2 Carlos Reyes — Operations Head / 6.3 Atty. Maya Santos — Legal Head / 6.4 Carlo Lim — Finance Head / 6.5 Engr. Nina Cruz — Engineering Head
Pages: Overview · Assigned Proposals/Reviews · Approval Progress · Needs Attention · Reports · Settings.
Real writes: **Approve / Request Revision / Reject → Confirm Submission** (transactional; mirrors into `siteApplications.workflowStatus`), **Settings → Save**. The document "eye" icon genuinely opens the uploaded file. Finance's decision additionally validates a real financial model against the hurdle rate.

### 6.6 Angela Santos — HR Specialist
Pages: Overview · Applicants · Training Batches · Certification · Deployment Readiness · Needs Attention · Reports · Settings.
Real writes (all through `hrBackend.commit()`): **Schedule Interview, Record Result, Mark as Hired, Reject Applicant, Assign to Training, Create Batch, Assign Employees, Release, Save Settings**. **View Batch** is read-only by design, not unwired.

### 6.7 Michael Dela Cruz — Store Trainer
Pages: Overview · Training Batches · Training Sessions · Assessments · Certifications · Training Progress · Reports · Settings.
Real, gated writes: **Add Batch Note, Create Session, Save Attendance, Save Session Notes, Create Assessment, Save Assessment, Certify (re-verifies evidence), Assign Coaching, Complete Retraining, Save Settings**.

### 6.8 Ruth Reyes / Ruth Torres — Store Manager
Pages: Overview · Launch Readiness · Readiness Tasks · Launch Issues · Needs Attention · Opening Clearance · Post-Launch Reports · Reports · Settings.
Real writes: every **+ Add…/Update** on Readiness, Tasks, and Issues; **Request Opening Clearance**; every Post-Launch Reports **Open → Save Update**. Both accounts share one hard-coded branch record (`BR-001`) in the current backend — narrate accordingly.

### 6.9 Joel Navarro — Supply Chain Officer
Pages: Overview · Supply Readiness · Deliveries · Receiving · Inventory · Supplier Issues · Launch Confirmation · Needs Attention · Reports · Settings.
Real writes: delivery/receiving/inventory/issue **Save Update**; **Confirm Supply Readiness & Notify Store Manager**. **Confirm Selected Branch** is the one deliberately informational, non-persisting control on this page.

### 6.10 Bea Hernandez — Area Manager
Pages: Overview · Branches · Daily Reports · Incident Logs · Corrective Actions · Performance · Needs Attention · Reports · Settings.
Real writes: **Save Review** (daily reports and incidents), **+ Add Branch Note**, **+ Log Incident** (mints `INC-2026-####`), **+ Create Action** (mints `CA-2026-###`), **Send Reminder**, Performance coaching notes.

### 6.11 Maria Santos — Executive Management
Pages: Executive Overview · Branch Expansion · Performance Analytics · Executive Alerts · Reports · Settings.
Real write: the executive review-note modal (**Save Review**) persists transactionally to `executiveReviews/{id}`. There is no literal Module 1–5 drill-down page.

## 7. Final rehearsal checklist

- [ ] All twelve accounts sign in with their real Firebase passwords (not a placeholder password).
- [ ] The Baliuag proposal submitted live in Scene 2 appears, unprompted, in every department's Assigned Proposals/Reviews list within the same browser session — **without reloading any tab**.
- [ ] A department's **Approve** recorded in one tab appears in another already-open department tab's Approval Progress and in Executive Management's Branch Expansion, live, without a reload.
- [ ] The document uploaded live in Scene 2 actually reopens from the eye icon on at least one department tab.
- [ ] HR's **Assign Employees** in Scene 4 causes the four Baliuag trainees to appear on the Store Trainer's **Training Batches** screen without any manual re-entry.
- [ ] Denise Aquino's certification genuinely fails if attempted before her reassessment is recorded, and genuinely succeeds afterward — rehearse both states once before presenting.
- [ ] Supply Chain's delivery update in Scene 6 is reflected on the Store Manager's Launch Readiness requirement without a reload.
- [ ] Area Manager's **+ Log Incident** and **+ Create Action** produce visibly new rows with real `INC-2026-####` / `CA-2026-###` IDs during the live demo.
- [ ] The Executive review note saved in Scene 9 is still there if you reopen the same proposal later in the same session.
- [ ] Every presenter knows the three genuinely-not-real controls: the notification bell/profile chevron (decorative everywhere except noted), and Supply Chain's **Confirm Selected Branch** (status line only, not a save).
- [ ] Pop-ups are allowed for Export Report and for the document-preview eye icon.
- [ ] No presenter claims the Store Manager dashboard is scoped to a second, Baliuag-specific branch record — it is one shared operating-branch backend narrated as pre-opening and post-opening in sequence.
