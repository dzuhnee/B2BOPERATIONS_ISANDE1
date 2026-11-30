/* ==========================================================
   ASK BEE — DOMAIN KNOWLEDGE BASE

   Loaded as a plain global script (not type="module", matching
   ask-bee.js) so it can run on every dashboard without changing how
   scripts are wired up. ask-bee.js reads window.AskBeeKnowledge and
   merges it into its existing keyword-matched FAQ lookup — same
   matching mechanism, same {k: keywords, s: section, a: answer}
   shape as the roleFaq object already in that file.

   Answer rule for anything surfaced from here: answer from this
   knowledge base and the app's real screens, using the exact screen
   and button names as they appear in the UI; if a question is
   outside Bee-to-Bee Operations or outside the signed-in user's
   role, say so briefly instead of guessing.

   Role keys below must match document.documentElement.dataset.role
   exactly (see auth-roles.js / each dashboard's <html data-role>).
========================================================== */
(() => {
  // Any user — applies regardless of signed-in role.
  const shared = [
    {k:['how do i log in','log in','sign in','how do i sign in'],a:'Go to the Login screen and sign in with your email and password, or use "Sign in with Google." There’s no role selector — your account’s role is set by your sign-in email, and you’re taken straight to that role’s dashboard. Check "Remember me" to stay signed in on this device.'},
    {k:['other departments','other modules','cant see','can’t see','why cant i see'],a:'Bee-to-Bee only shows the screens, data, and actions that fit your signed-in role — this is enforced both in the app and in the Firestore rules behind it, so there’s no way to switch roles or peek at another department from here.'},
    {k:['button disabled','button grayed out','button greyed out','why is a button'],a:'A disabled button means a workflow rule hasn’t been met yet. For example, Release for Deployment only turns on once an employee’s certification is Certified, and Request Full Opening Clearance stays off until every mandatory readiness item is Complete and no Critical issue is still unresolved. Check the helper text near the button for what’s missing.'},
    {k:['status colors','status color','what do the colors mean','badge colors'],a:'Status badges follow what they say: green for completed, approved, certified, ready, or resolved; orange or red for at-risk, overdue, or blocked; yellow for items needing attention. Every badge also carries a text label, not just a color.'},
    {k:['what does bee-to-bee cover','what does this app cover','what does this app do','what modules does'],a:'Bee-to-Bee Operations covers five modules end to end: Smart Site Pre-Qualification, Multi-Department Site Approval, Recruitment and Training Management, Store Launch Readiness, and Post-Opening Operations Monitoring for a branch’s first 90 days. It records operational summaries only — it doesn’t replace your POS, accounting, payroll, or enterprise inventory systems.'},
    {k:['learn to use','how do i learn','app tutorial','how do i use this dashboard'],a:'Click "Take a tour" in the top bar of your dashboard for a short guided walkthrough of your role’s screens. There isn’t a separate video-tutorial library inside the app today.'},
    {k:['forgot my password','forgot password','reset my password','reset password'],a:'On the Login screen, click "Forgot password?", enter your email, and submit. If that email has a password sign-in account, a reset link is sent to it — check your inbox and spam folder.'}
  ];

  // Shared across the four department-head reviewer roles.
  const deptShared = [
    {k:['assigned proposals','proposals assigned to me','where do i find proposals'],s:'proposals',a:'They’re listed in Assigned Proposals (your assigned reviews) on your dashboard — use the search, status, location, and sort controls to prioritize, and you’ll get a notification whenever a new one is assigned to you.'},
    {k:['what can i see when i review','what do i see on a proposal'],s:'proposals',a:'Opening a proposal shows the address, proposed opening date, submitting Business Development Officer, viability score and classification, strengths, risks, recommendations, submitted documents, the Approval Progress sequence, and prior reviewers’ comments and decisions.'},
    {k:['record my decision','how do i decide','how do i approve a proposal'],s:'proposals',a:'Set each checklist item to Satisfied, Needs Clarification, Incomplete, or Not Applicable, add Remarks, then choose Approve, Request Revision, or Reject. Remarks are required to Reject or Request Revision; Approve can be confirmed without typed remarks.'},
    {k:['decide without writing remarks','without remarks'],s:'proposals',a:'Remarks are required only for Reject and Request Revision — Approve can be confirmed on its own.'},
    {k:['does it move on as soon as i approve','move on as soon as i approve'],s:'progress',a:'No — proposals are reviewed in parallel by every assigned department, and a site only advances once every required department has approved. A Reject or Request Revision blocks it until that’s resolved.'},
    {k:['which proposals are overdue','overdue reviews'],s:'progress',a:'Open Approval Progress to see every stage, or Needs Attention to see just the overdue, incomplete, or clarification items.'},
    {k:['is compliance a reviewer','compliance department','compliance review'],s:'proposals',a:'No — Bee-to-Bee’s cross-department review is Operations, Legal, Finance, and Engineering only; there’s no separate Compliance reviewer screen in the app.'},
    {k:['change a decision after submitting','undo my decision','edit my decision'],s:'proposals',a:'No — once you Approve or Reject, the proposal shows "View Decision" and that decision is locked. Only Request Revision brings it back to you for another look.'}
  ];

  const byRole = {
    'Business Development': [
      {k:['submit a new franchise site','new site proposal','submit a new site'],s:'applications',a:'Open "New Site Proposal" from Overview or the Site Application Register and complete the Site Location, Lease Parameters, Property Dimensions, Supporting Documents, and Location Intelligence sections, then run the viability assessment before you submit.'},
      {k:['set the site location','map pin','search for the address'],s:'applications',a:'Search the address or drop the pin on the map — latitude and longitude are read-only and come from wherever the pin lands, along with the municipality and province it resolves to.'},
      {k:['lease parameters','property dimensions','what lease details','what property details'],s:'applications',a:'Lease fields cover monthly rent, lease term, annual escalation, advance and deposit, security deposit, and target availability date. Property fields cover lot area, floor area, frontage, parking slots, and property type.'},
      {k:['what file types','upload documents','supporting documents','file format'],s:'applications',a:'The Supporting Documents section accepts PDF, JPG, JPEG, and PNG files.'},
      {k:['save a draft','finish it later','save draft'],s:'applications',a:'Yes — your entries are kept as a draft as you fill the form, so you can leave and come back before submitting once every required field is complete.'},
      {k:['how is the site viability score computed','viability score calculated','how is viability','calculate the viability'],s:'analysis',a:'The assessment scores location signals — foot traffic, accessibility, nearby competitors, malls, schools, and transit — and, where available, lease and property fit, into one overall score out of 100. A score of 85 or higher is classified Highly Viable, 70–84 is Moderate Potential, and below 70 is Needs Further Review.'},
      {k:['pin looks wrong','score looks wrong','recalculate','move the pin'],s:'analysis',a:'Adjust the pin or the lease/property fields on the proposal and run the assessment again — the score, breakdown, and recommendation all update to match the new inputs.'},
      {k:['conditionally viable','conditional'],s:'analysis',a:'The assessment doesn’t actually produce a "Conditionally Viable" result — the real classifications are Highly Viable (85+), Moderate Potential (70–84), and Needs Further Review (below 70). If you’re seeing different wording somewhere, treat this breakdown on Viability Analysis as the current source of truth.'},
      {k:['send a site for approval','submit for approval','site recommendations'],s:'recommendations',a:'Once a site is assessed, submit it from Site Recommendations into department review — the submit action only enables after a completed viability assessment.'},
      {k:['track my applications','application status'],s:'applications',a:'The Site Application Register shows each application’s current status; open a proposal to see the department-by-department decision history.'},
      {k:['department asked for a revision','revision requested','resubmit'],s:'applications',a:'Open the proposal to read the reviewer’s decision remarks, update the flagged details, and resubmit — it returns to that department’s queue.'},
      {k:['rejected sites','archived sites','where do rejected sites go'],s:'archives',a:'Sites that don’t move forward are kept in Archived Sites, where you can still search and view them.'}
    ],
    'Operations Head': deptShared,
    'Legal Head': deptShared,
    'Engineering Head': deptShared,
    'Finance Head': [
      ...deptShared,
      {k:['finance approve requirements','budget exception','what does finance need to approve'],s:'proposals',a:'Approving as Finance also requires supporting evidence on file, a projected investment within the available budget, and an annual return that meets the required hurdle rate — Approve is blocked until all three are satisfied.'}
    ],
    'HR Specialist': [
      {k:['see all applicants','applicant register'],s:'applicants',a:'The Recruitment and Training Dashboard shows applicant counts by stage, and the Applicant Register below it filters by status, position, branch, and certification.'},
      {k:['schedule an interview'],s:'applicants',a:'Open the applicant and click "Schedule Interview," then set the date, time, method, interviewer, and notes.'},
      {k:['record interview results','record result'],s:'applicants',a:'Use "Record Result": enter a numeric score from 0–100, a recommendation, remarks, and the final decision (For Further Review, Hired, or Rejected).'},
      {k:['how do i hire someone','mark as hired'],s:'applicants',a:'Click "Mark as Hired" on the applicant — it generates an employee ID and creates their employee record.'},
      {k:['assign new hires to training','assign to training'],s:'batches',a:'Open the training batch, confirm it has open slots, then assign eligible employees — assignment is disabled once a batch reaches its capacity.'},
      {k:['why cant i release','release for deployment'],s:'deployment',a:'Release for Deployment only enables once an employee’s certification status is Certified and they haven’t already been released; it stays disabled for anyone still In Training or marked Retraining Required.'},
      {k:['check training progress','certification progress'],s:'certification',a:'Training & Certification Monitoring combines attendance, assessment results, and certification status so you can see each employee’s deployment readiness in one place.'}
    ],
    'Store Trainer': [
      {k:['my batches and sessions','assigned trainees'],s:'overview',a:'Your dashboard lists assigned trainees, active batches, pending assessments, and certification progress; Training Sessions breaks each batch down by session, schedule, attendance, and status.'},
      {k:['record attendance'],s:'sessions',a:'Open the session, mark each trainee present or absent, then mark the session complete.'},
      {k:['assess a trainee','competency assessment'],s:'assessments',a:'Open the trainee under Competency Assessment, score their kitchen and customer-service performance, add remarks and any coaching note, and save.'},
      {k:['what score passes certification','passing score'],s:'certifications',a:'An assessment score of 80% or higher passes — scores below 80% can’t proceed to certification and are marked Reassessment Required.'},
      {k:['trainee doesnt pass','trainee fails','failed assessment'],s:'certifications',a:'A trainee scoring below 80% is marked Reassessment Required and stays ineligible for deployment until they’re reassessed and pass.'},
      {k:['who sees my certification results'],s:'certifications',a:'Certification results update the employee’s deployment eligibility, which the HR Specialist uses on their Certification and Deployment Readiness screens.'},
      {k:['training completion report'],s:'progress',a:'Training Progress shows each batch’s completion rate, certification rate, and pending report submissions.'}
    ],
    'Store Manager': [
      {k:['how ready is my branch','branch readiness'],s:'overview',a:'Overview shows your overall launch readiness percentage, mandatory requirements complete, open issues, and your current Opening Clearance status.'},
      {k:['add a readiness requirement','readiness checklist','launch readiness checklist'],s:'readiness',a:'Add or edit an item in the Launch Readiness Checklist with its category, owner, mandatory flag, and status — the completion percentage recalculates automatically.'},
      {k:['report a launch problem','launch issue'],s:'issues',a:'Click "Report Issue" and record the problem, category, responsible team, priority, status, and resolution details. An unresolved Critical issue blocks the opening clearance request.'},
      {k:['cant request opening clearance','why cant i request clearance'],s:'clearance',a:'Request Full Opening Clearance only enables once every mandatory readiness item is Complete and no Critical issue is still unresolved — the Opening Clearance screen shows exactly what’s left.'},
      {k:['who gives the final opening approval','who approves opening clearance'],s:'clearance',a:'You submit "Request Full Opening Clearance" from the Opening Clearance screen, which records the request as submitted. The app doesn’t show a separate in-app approval step from another role for this — if your organization has an additional sign-off outside the app, check with your administrator.'},
      {k:['how do i know my crew is ready','staffing readiness'],s:'overview',a:'Staffing readiness on your Overview reflects certified, deployable crew — only employees HR has released as Certified can be assigned to your branch.'},
      {k:['how do i know supplies have arrived','supply status'],s:'overview',a:'Your Overview reflects the Supply Chain Officer’s readiness status, and you’re notified once they confirm readiness from Launch Confirmation.'},
      {k:['start submitting daily reports','post launch reports','post-launch reports'],s:'postlaunch',a:'Post-Launch Reports unlocks once your branch has Full Opening Clearance (or is in the post-launch stage) — from there you can submit Daily Operations Reports, Operational Logs, and Incident Reports.'},
      {k:['what goes in the daily report'],s:'postlaunch',a:'One report per operating day: sales summary, crew attendance, checklist completion, key activities, compliance notes, incidents, evidence, and your remarks.'},
      {k:['re-enter pos sales','reenter pos sales','pos sales here'],s:'postlaunch',a:'No — Bee-to-Bee records operational summaries only; it doesn’t replace your POS, accounting, payroll, or inventory systems.'},
      {k:['report an incident'],s:'postlaunch',a:'Create an Incident Report, choose a category, add details and evidence, and submit it — it goes to your Area Manager.'},
      {k:['feedback and corrective actions'],s:'postlaunch',a:'Corrective Actions shows the Area Manager’s feedback and the actions assigned to you; update its status as you complete the work.'},
      {k:['what happens after the 90 days','after the 90-day'],a:'I’m not sure how reporting continues in the app after the 90-day monitoring window — ask your administrator about what happens after that point.'}
    ],
    'Supply Chain Officer': [
      {k:['deliveries still pending'],s:'deliveries',a:'Check Deliveries for each shipment’s status: Scheduled, In Transit, Received, Incomplete, Delayed, or Damaged.'},
      {k:['record a delivery that arrived','receiving'],s:'receiving',a:'In Receiving, compare expected vs. received quantities, note the item’s condition, and update the delivery status.'},
      {k:['delivery is late','delivery is short','delivery is damaged','supplier issue'],s:'issues',a:'Log it under Supplier Issues with the supplier, affected branch, corrective action, revised date, and resolution status.'},
      {k:['inventory view show','what does inventory show'],s:'inventory',a:'Inventory tracks required, available, pending, and variance quantities for launch stock categories only — it isn’t the branch’s ongoing inventory system.'},
      {k:['confirm supply readiness'],s:'launch',a:'Finish the final supply checklist in Launch Confirmation, then click "Confirm Supply Readiness & Notify Store Manager" — that notifies the Store Manager directly.'},
      {k:['pos mandatory','pos blocker','why is pos'],s:'readiness',a:'POS terminals are a mandatory launch item — a short POS delivery keeps the branch at Conditional Clearance until all required units arrive and are verified.'}
    ],
    'Area Manager': [
      {k:['which branches need attention'],s:'branches',a:'Overview and Branches list each branch’s Store Manager, latest daily-report status, performance score, and status label (Strong, Good, or Needs Attention).'},
      {k:['review a daily report'],s:'reports',a:'Open the report under Daily Reports, add your feedback in the management note, and save — its review status updates.'},
      {k:['handle an incident'],s:'incidents',a:'Open the incident under Incident Logs, set its priority, assign an owner, add a management note, and create a corrective action with a priority and deadline.'},
      {k:['follow up on corrective actions'],s:'actions',a:'Corrective Actions tracks each action’s progress so you can see what’s open or completed, and spot recurring issues.'},
      {k:['branch performance score calculated'],s:'performance',a:'The app describes it as a composite score from reports, incidents, and compliance for each branch — the exact formula and weighting aren’t documented in the app. Ask your administrator if you need the precise calculation.'},
      {k:['why is a branch needs attention','branch status needs attention'],s:'branches',a:'Needs Attention is a status set on the branch record rather than a threshold I can point you to in the app — in practice it tends to line up with a lower performance score, open incidents, and lower compliance. Ask your administrator if you need the exact rule.'},
      {k:['what reports can i pull'],s:'area-reports',a:'Reports lets you export branch and incident/corrective-action summaries for your area.'}
    ],
    'Executive Management': [
      {k:['overall expansion status'],s:'overview',a:'Executive Overview shows site and project counts, high-risk items, the expansion pipeline, pending decisions, delayed projects, and alerts.'},
      {k:['which openings are delayed'],s:'expansion',a:'Branch Expansion follows each site from application through approval, construction, training, launch, and operations; Executive Alerts separately lists delayed openings and high-priority risks.'},
      {k:['summary report','franchise expansion summary'],s:'reports',a:'Go to Reports, choose Cross Department Summary or Executive Franchise Expansion Summary, set the period, and download it as CSV or print/save it as PDF.'},
      {k:['leave notes on reports','executive notes'],s:'overview',a:'Yes — executive notes can be added against a site application, but they’re informational only and don’t change the proposal’s approval status.'},
      {k:['approve sites from my dashboard','can i approve a site'],a:'No — the Executive Management dashboard is for monitoring and adding notes; it doesn’t include an approve action, and executive notes don’t move a site’s approval status.'}
    ]
  };

  window.AskBeeKnowledge = { shared, byRole };
})();
