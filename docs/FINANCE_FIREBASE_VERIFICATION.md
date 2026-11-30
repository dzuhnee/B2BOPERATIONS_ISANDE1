# Finance Firebase verification

## Completed locally

The dashboard reads submitted figures from `siteApplications` and Finance assessments from `financeReviews`. Finance saves the review, financial snapshot, history entry and `siteApplications/{id}.workflowStatus.finance` in one transaction. If the proposal update is denied or the proposal no longer exists, the review is not saved.

Four controller/backend tests and five Firestore emulator tests passed. The SDK checks use integer amounts as well as decimal values; the ROI security rule avoids integer division.

Local checks use only `demo-b2b-operations` and the Firestore emulator. They never write production records.

```sh
node --test scripts/tests/finance-review.cjs
npx firebase emulators:exec --only firestore --project demo-b2b-operations 'node --test scripts/tests/finance-firestore.cjs'
```

## Prepare the live check

1. Deploy the updated frontend through this repository's normal Vercel deployment process, or serve `src` locally with `python3 -m http.server 8000 --directory src` and open `http://localhost:8000`. The frontend's Firebase configuration points to the live `b2b-operations` project, even when served locally.
2. Deploy the Firestore rules to the **explicit live project** from the repository root:

   ```sh
   npx firebase login
   npx firebase deploy --only firestore:rules --project b2b-operations
   ```

   The repository default in `.firebaserc` is `demo-b2b-operations`. Keep that default for emulator work; explicitly name `b2b-operations` for the live rules deployment. Review the rules diff before deploying.
3. Sign in through the application's login page using the existing Finance account, `carlo.lim@5joys.com`. Use the account's actual password or password reset flow; never send credentials in chat.
4. Use a designated verification proposal, with valid site coordinates and supporting documents. Avoid changing a real investment decision just to test the UI. The authenticated check creates genuine records and history.

## Run the live check

1. Open Finance Head and wait for the queue. Compare one proposal's rent and annual rent (monthly rent × 12) with its actual `siteApplications` record. Missing values must stay blank or read Not provided.
2. Open the proposal's uploaded documents. Confirm they load for the Finance account and the source supports the entered figures.
3. Leave a requirement Not Reviewed and confirm Approve is disabled. Enter only verified investment, annual net return, monthly operating costs, available budget, required annual ROI and source references. Review each requirement explicitly. Approval should remain blocked if funding is insufficient or annual ROI is below the required return.
4. On the designated verification record, enter remarks and choose Request Revision, then confirm. This verifies persistence without granting an approval for testing.
5. In Firebase Console → project `b2b-operations` → Firestore Database → Data, inspect:
   - `financeReviews/{proposalId}`: status, remarks, checklist, financialAssessment, updatedBy and the new history entry.
   - `siteApplications/{proposalId}`: `workflowStatus.finance` matches the saved review. Other departments' statuses remain unchanged.
6. Reload the page, reopen the proposal and confirm the same assessment, checklist, status and history appear. No duplicated history should appear after another reload.
7. Amend the designated verification decision with a second set of remarks. Confirm history retains both entries and their financial snapshots.
8. Export Finance CSV. Compare the proposal ID, figures, status and source reference with the saved record. Empty figures must not become zero. Only saved assessments appear in the queue export.

The automated emulator suite covers valid review writes, invalid approvals, unauthorized users, read permissions, actual Finance transaction writes, preservation of other workflow statuses, and rollback when an application update is denied. There is no need to deliberately attack live rules during the manual check.

## If something fails

Report the step, proposal ID, exact visible error, and any `permission-denied`, `unauthenticated` or network error from the browser console. Do not include passwords, tokens or confidential financial attachments. If saving fails, keep the form open so the entered figures can be corrected and retried.

A rules deployment or Firebase project access error requires an account with permission to deploy rules to `b2b-operations`. If login fails, confirm that the Finance user exists and is enabled under Firebase Authentication → Users. The application and rules authorize the exact email listed above.
