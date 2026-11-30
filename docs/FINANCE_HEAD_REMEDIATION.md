# Finance Head critique follow-up

Source: `.impeccable/critique/2026-11-30T01-13-06Z__src-finance-head-html.md` (20/40 original assessment).

Continued the existing implementation on November 30, 2026. The original critique remains unchanged; no new heuristic score is claimed.

| Finding | Implementation |
| --- | --- |
| P0: no numeric financial data | Existing submitted rent now has a queue-level annual exposure total, with missing-rent counts and calculation limits. Finance can record investment, annual net return, monthly operating costs, available funding and a required ROI, with document references and assumptions. These are saved with the decision and its historical snapshot. No financial figures are invented. |
| P0: pre-satisfied checklist | Preserved neutral Not Reviewed defaults. Fixed the missing change handler so approval gating updates as each requirement is reviewed. |
| P1: reactive gate | Approval remains disabled for unresolved checklist rows, missing evidence, insufficient budget, or ROI below the entered requirement. Inline explanations and highlighted checklist rows identify blockers. Backend validation and Firestore approval rules enforce the same financial constraints. |
| P2: crowded modal and disconnected figures | Collapsed overview, workflow and history into disclosure sections. Financial evidence, submitted lease figures and requirements stay in the review. Finance's export uses loaded application/review records rather than the existing sample report generator. |
| P3: generic confirmation/success | Confirmation includes annual lease exposure and entered investment; the saved confirmation reports investment. |
| No amendment path | Added explicit instructions for submitting a replacement decision; history retains previous decisions and financial snapshots. |
| Small checklist text | Finance checklist text is 14px, with 44px controls and 16px inputs on phones; improved contrast, focus visibility and wrapping. |
| No terminology help | Inline definitions distinguish investment, net return, operating cost, confirmed budget, required ROI and the AI lease score. |
| Generic site viability | Overall site viability is labeled separately from financial ROI. ROI and budget headroom are computed from the entered assessment, without invented weighting. |
| No loading/error state | Preserved initial loading state, added persistent load failure messaging, and stopped converting absent deadlines into today's date. |
| Financial exceptions hard to find | Needs Attention includes missing financial evidence, budget shortfalls and below-hurdle returns for undecided proposals. |
| Saved state disappears | Application and saved-review listeners now merge independently of arrival order; subsequent application updates preserve review state and avoid duplicate history. |

## Verification

- `node --test scripts/tests/finance-review.cjs`: four passing tests covering financial persistence/history, invalid approval rejection, listener ordering/refresh, and rejecting deleted proposals before writes.
- JavaScript syntax checks and `git diff --check`: pass.
- Impeccable detector: one confirmation icon-tile warning; removed that icon tile.
- Direct headless Chrome: 1440px and 390px, using isolated test records only. Checked initial disabled approval, complete assessment enabling approval, insufficient budget blocking approval, and no page JavaScript errors. Inspected screenshots; corrected mobile export placement and evidence text styling.

## Firebase follow-up

Five additional Firestore emulator tests passed, including the actual Finance save function with the Firebase SDK. Verified role permissions, missing-evidence rejection, ROI and budget checks, saved review reload/amendment, atomic workflow updates, preservation of other department statuses, and rollback on denied application writes. Fixed a security-rule integer-division issue by comparing return × 100 against required ROI × investment. Finance now commits the review and application status in one transaction.

Use [Finance Firebase verification](FINANCE_FIREBASE_VERIFICATION.md) for the exact live project, account and verification steps. The emulator default project and the frontend's live project are different; the guide explicitly targets the live project for rules deployment.

## Remaining release checks

No production data was edited and no deployment was performed. Authenticated Firebase round trips, deployed security rules and actual uploaded document access still need verification with the Finance account. Deploy the changed `firestore.rules` with the application so the financial approval checks are also enforced by Firestore. Fields unavailable in existing records remain blank until an authorized reviewer supplies verified values; rent is not treated as the complete investment forecast.
