(() => {
  // Behavior contract for every answer below: answer from ask-bee-knowledge.js
  // (window.AskBeeKnowledge) and the app's real screens, using the exact
  // screen and button names as they appear in the UI; if a question is
  // outside Bee-to-Bee Operations or outside the signed-in user's role,
  // say so briefly instead of guessing.
  const role = document.documentElement.dataset.role || 'Team member';
  const navItems = [...document.querySelectorAll('.nav-item[data-section]')].filter(item => !item.closest('#beePanel'));
  if (!navItems.length || document.getElementById('beeLauncher')) return;
  const roleGuides = {
    'Business Development': 'I can help you find site applications, viability analysis, recommendations, archived sites, and reports.',
    'Operations Head': 'I can help you find assigned proposals, approval progress, items needing attention, and reports.',
    'HR Specialist': 'I can help you find applicants, training batches, certification, deployment, attention items, and reports.',
    'Store Trainer': 'I can help you find training batches, sessions, assessments, certifications, progress, and reports.',
    'Store Manager': 'I can help you find launch readiness, tasks, issues, opening clearance, and post-launch reports.',
    'Supply Chain Officer': 'I can help you find supply readiness, deliveries, receiving, inventory, supplier issues, and launch confirmation.',
    'Area Manager': 'I can help you find branches, daily reports, incidents, corrective actions, performance, and attention items.',
    'Engineering Head': 'I can help you find assigned proposals, approval progress, attention items, and engineering reports.',
    'Executive Management': 'I can help you find portfolio overview, branch expansion, performance analytics, executive alerts, and reports.',
    'Finance Head': 'I can help you find assigned proposals, approval progress, attention items, and finance reports.',
    'Legal Head': 'I can help you find assigned proposals, approval progress, attention items, and legal reports.'
  };
  const deptFaq = reqs => [
    {k:['what am i reviewing','what do i check','requirements','review for'],s:'proposals',a:`Each assigned proposal is checked against: ${reqs.join(', ')}.`},
    {k:['revision requested','sent back','returned'],s:'proposals',a:'Revision Requested means a reviewer found something incomplete and sent the proposal back for updated evidence — it stays assigned to you until it’s resubmitted.'},
    {k:['needs attention','assigned reviews','difference between'],s:'attention',a:'Assigned Reviews is your full queue; Needs Attention flags the ones that are overdue or carry an exception you should act on first.'},
    {k:['approve','happens when i approve'],s:'progress',a:'Approving a proposal advances it to the next stage in Approval Progress, until every department has signed off and Executive Management gives Final Approval.'},
    {k:['overdue'],s:'attention',a:'A review turns Overdue when its deadline passes without a decision — escalate it rather than let it sit.'}
  ];
  const roleFaq = {
    'Business Development': [
      {k:['viability score','calculate','how is viability'],s:'analysis',a:'A viability score weighs location, demand, and site factors — including map-based signals like nearby competitors and traffic — into one rating: Highly Viable, Viable, or Conditionally Viable. Open Viability Analysis for the full breakdown.'},
      {k:['after i submit','happens after','next step','submit a site'],s:'applications',a:'After you submit, the site moves into department review — Legal, Engineering, and Finance review it, Operations gives the operating recommendation, then Executive Management gives Final Approval. Track its stage in Site Applications.'},
      {k:['conditionally viable','conditional'],s:'analysis',a:'Conditionally Viable means the site clears the baseline but has an open risk — like a missing document or unresolved zoning question — that needs to close before it can move to Viable or Highly Viable.'},
      {k:['archive','rejected','shelved','declined'],s:'archives',a:'Sites that don’t move forward go to Archived Sites, with the reason kept on record in case conditions change later.'},
      {k:['blocking','stuck','pending','blocker'],s:'applications',a:'Open the site in Site Applications or Viability Analysis — its risks, required documents, and department history show exactly what’s pending.'},
      {k:['recommendation','ai suggest'],s:'recommendations',a:'Recommendations surfaces the sites your analysis supports moving forward, with the reasoning behind each one, so you can decide which to submit for department review.'}
    ],
    'Operations Head': [...deptFaq(['Regional expansion alignment','Operational capacity','Staffing feasibility','Accessibility and service potential','Store operating suitability']),
      {k:['operational capacity','staffing feasibility'],s:'proposals',a:'Operations checks whether a site can actually run day-to-day — staffing feasibility, service capacity, and accessibility — before giving the operating recommendation.'}
    ],
    'Legal Head': [...deptFaq(['Ownership verification','Lease agreement validity','Zoning compliance','Permit requirements','Contractual risks']),
      {k:['contract exception','contractual risk'],s:'proposals',a:'A Contract Exception is a lease, ownership, or permit issue outside standard terms that needs an explicit legal position before the site can be cleared for endorsement.'}
    ],
    'Finance Head': [...deptFaq(['Projected investment','Expected return','Operating cost estimate','Financial feasibility','Budget availability']),
      {k:['budget exception'],s:'proposals',a:'A Budget Exception is an investment or cost assumption outside the approved budget or hurdle rate — it needs an explicit finance decision rather than routine approval.'}
    ],
    'Engineering Head': [...deptFaq(['Site dimensions','Utility availability','Construction suitability','Safety requirements','Facility compliance']),
      {k:['safety exception'],s:'proposals',a:'A Safety Exception flags a site condition that doesn’t meet facility or safety requirements and needs a mitigation plan before build-ready sign-off.'}
    ],
    'Executive Management': [
      {k:['branch expansion','expansion pipeline'],s:'expansion',a:'Branch Expansion is the pipeline of sites moving toward or past Final Approval, with each one’s stage and target opening date.'},
      {k:['executive alert'],s:'alerts',a:'Executive Alerts are overdue reviews, risk exceptions, or launch blockers escalated from department heads that need an executive decision.'},
      {k:['performance analytics','portfolio performance'],s:'performance',a:'Performance Analytics shows branch and portfolio-level trends across the network, not a single site’s numbers.'},
      {k:['final approval'],s:'expansion',a:'Final Approval is the last step after Legal, Engineering, Finance, and Operations have all approved — once you approve, the site moves into launch preparation.'},
      {k:['decision history','provenance'],s:'expansion',a:'Each proposal carries a full decision history showing every department’s action and timestamp, so you can see exactly how it reached you.'}
    ],
    'HR Specialist': [
      {k:['for screening','interview scheduled','pipeline stage','applicant status'],s:'applicants',a:'Applicant stages run: For Screening (document review), Interview Scheduled, Interview Completed, then Hired, which creates an employee record.'},
      {k:['after i hire','after hiring'],s:'batches',a:'Once hired, an applicant gets an employee ID and is assigned to a Training Batch with Store Trainer.'},
      {k:['retraining required'],s:'certification',a:'Retraining Required means they completed training but failed a module — like food safety — and need to redo it before they can be certified.'},
      {k:['deployment readiness'],s:'deployment',a:'Deployment Readiness shows which certified hires are cleared to staff an opening branch, and any staffing gaps against the required headcount.'},
      {k:['needs attention'],s:'attention',a:'Needs Attention here means incomplete applicant documents, unfilled batches, or certification gaps blocking an upcoming launch.'}
    ],
    'Store Trainer': [
      {k:['difference between a batch','batch and a session','batch vs session'],s:'batches',a:'A Batch is the group of trainees hired together for a branch opening; a Session is one training module — like Kitchen Operations or Food Safety — within that batch.'},
      {k:['training progress'],s:'progress',a:'Training Progress tracks each batch’s percent completion across its required modules against its start and end dates.'},
      {k:['how is someone certified','how do i certify'],s:'certifications',a:'A trainee is Certified once they pass the Assessments for every required module.'},
      {k:['fail an assessment','failed assessment'],s:'assessments',a:'A failed assessment flags the trainee for retraining or coaching instead of certifying them, and HR Specialist’s deployment readiness reflects that gap.'},
      {k:['behind schedule'],s:'progress',a:'A batch running behind shows as Needs Attention — log it there and it rolls into your reports.'}
    ],
    'Store Manager': [
      {k:['launch readiness','readiness tasks'],s:'readiness',a:'Launch Readiness is your branch’s overall percentage and status (Ready/Conditional); Readiness Tasks is the checklist of individual items behind that percentage.'},
      {k:['opening clearance'],s:'clearance',a:'Opening Clearance is the final sign-off confirming every mandatory task — like POS terminals and kitchen equipment — is complete before the branch can open.'},
      {k:['launch issue'],s:'issues',a:'A Launch Issue is a blocker, like a short or delayed delivery or a failed equipment check, that puts your opening date at risk.'},
      {k:['post-launch','post launch report'],s:'postlaunch',a:'Post-Launch Reports cover performance and issues after opening — separate from the pre-opening Launch Readiness checklist.'},
      {k:['cannot clear','clear opening','blocked opening'],s:'clearance',a:'Opening can’t clear while a mandatory item — commonly POS terminals — is still open in Readiness Tasks or Issues.'}
    ],
    'Supply Chain Officer': [
      {k:['difference between deliveries','deliveries and receiving'],s:'deliveries',a:'Deliveries tracks what’s scheduled or in transit; Receiving confirms what actually arrived and matches it against the order.'},
      {k:['supplier issue'],s:'issues',a:'A Supplier Issue is a short shipment, delay, or quality problem logged against a delivery that needs a corrective delivery or supplier follow-up.'},
      {k:['supply readiness'],s:'readiness',a:'Supply Readiness measures how much of a branch’s mandatory opening equipment and inventory — like POS terminals and kitchen equipment — has been delivered and verified.'},
      {k:['launch confirmation'],s:'launch',a:'Launch Confirmation is your sign-off that supply-side requirements are met, which feeds into the Store Manager’s Opening Clearance.'},
      {k:['pos mandatory','pos blocker','why is pos'],s:'readiness',a:'POS terminals are a mandatory opening item — a branch can’t get Launch Confirmation without them, so a short POS delivery blocks the launch.'}
    ],
    'Area Manager': [
      {k:['difference between an incident','incident and a corrective action'],s:'incidents',a:'Incident Logs record what happened at a branch — like an equipment fault or staffing gap; Corrective Actions track the fix assigned to resolve it, with an owner, due date, and progress.'},
      {k:['branch performance','performance score'],s:'performance',a:'A branch’s score and status — Strong, Good, or Needs Attention — comes from its daily reporting and any open issues.'},
      {k:['report pending','daily report pending','not submitted'],s:'reports',a:'A branch that hasn’t submitted shows as Pending, and Needs Attention flags it so you can send a reminder.'},
      {k:['needs my attention','across my branches'],s:'attention',a:'Needs Attention consolidates overdue corrective actions, unsubmitted reports, and open high-priority incidents across your branches.'},
      {k:['reports here','area reports'],s:'area-reports',a:'Reports rolls up daily branch reports, incidents, and corrective action status for your whole region.'}
    ]
  };
  const launcher = document.createElement('button');
  launcher.id='beeLauncher'; launcher.className='bee-launcher'; launcher.type='button'; launcher.setAttribute('aria-label','Ask Bee, your dashboard assistant');
  const beeIcon='<svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="bee-wing" d="M14 12C9 4 5 7 7 12c1 2 3 3 6 3m5-3c5-8 9-5 7 0-1 2-3 3-6 3"/><path d="M16 12c-4 0-7 3-7 8s3 8 7 8 7-3 7-8-3-8-7-8Z"/><path d="M9.5 18h13m-12.5 5h12M13 11l-2-3m8 3 2-3"/></svg>';
  launcher.innerHTML=`<span class="bee-launcher-icon">${beeIcon}</span><span>Ask Bee</span><span class="bee-launcher-dot" aria-hidden="true"></span>`;
  const panel=document.createElement('section'); panel.id='beePanel'; panel.className='bee-panel'; panel.hidden=true; panel.setAttribute('aria-label',`${role} conversational assistant`);
  panel.innerHTML=`<header class="bee-header"><div class="bee-avatar" aria-hidden="true">${beeIcon}</div><div class="bee-heading"><strong>Ask Bee</strong><span>${role} assistant <i></i> Ready to help</span></div><button class="bee-close" type="button" aria-label="Close assistant">×</button></header><div class="bee-tour-slot"></div><div class="bee-messages" role="log" aria-live="polite" aria-relevant="additions"></div><div class="bee-suggestions"><button type="button" data-bee-prompt="Where should I start?">Where should I start?</button><button type="button" data-bee-prompt="Show me reports">Find reports</button></div><form class="bee-form"><label class="sr-only" for="beeInput">Ask a question</label><input id="beeInput" type="text" placeholder="Ask where to find something…" autocomplete="off" maxlength="240"><button type="submit" aria-label="Send question"><span>↑</span></button></form><p class="bee-disclaimer">I can guide you around the app. I can’t access live records.</p>`;
  document.body.append(launcher,panel);
  const tourTrigger=document.querySelector('.tour-launcher');
  if(tourTrigger){
    panel.querySelector('.bee-tour-slot').append(tourTrigger);
    tourTrigger.addEventListener('click',()=>{panel.hidden=true;launcher.setAttribute('aria-expanded','false');launcher.focus();},{capture:true});
  }
  const messages=panel.querySelector('.bee-messages'), input=panel.querySelector('#beeInput');
  const escapeHtml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const sectionLabel=item=>item.innerText.trim().replace(/\s+/g,' ').replace(/\s0$/,'');
  const addMessage=(text,who='bee',item=null)=>{
    const bubble=document.createElement('div'); bubble.className=`bee-message bee-message-${who}`;
    bubble.innerHTML=`<div class="bee-bubble">${escapeHtml(text)}${item?`<button class="bee-jump" type="button" data-bee-section="${escapeHtml(item.dataset.section)}">Open ${escapeHtml(sectionLabel(item))}<span aria-hidden="true"> ↗</span></button>`:''}</div>`;
    messages.append(bubble); messages.scrollTop=messages.scrollHeight;
  };
  const sectionText=item=>`${item.dataset.section} ${item.innerText}`.toLowerCase().replace(/\s+/g,' ');
  function findTarget(question){
    const q=question.toLowerCase();
    const aliases={
      overview:['start','overview','home','dashboard','summary'], report:['report','export','download','analytics'], attention:['attention','urgent','alert','issue','problem','follow up'],
      applicant:['applicant','recruit','hiring','candidate','employee'], batch:['batch','cohort'], session:['session','attendance','class'], assess:['assessment','score','exam','competency'], certif:['certif','license','retrain','coaching'], deploy:['deploy','deployment','release','staffing'],
      proposal:['proposal','approval','site application','expansion application'], progress:['approval progress','workflow','approval status'], viability:['viability','analysis','location score'], recommend:['recommendation'], archive:['archive'],
      readiness:['readiness','ready','launch checklist'], task:['task','to do','checklist'], issue:['issue','blocker'], clearance:['clearance','opening'], postlaunch:['post launch','daily report'], branch:['branch','store'], incident:['incident'], action:['corrective action'], performance:['performance'],
      delivery:['deliver','shipment'], receiving:['receiv'], inventory:['inventory','stock'], supplier:['supplier'], launch:['launch confirmation'], alert:['executive alert']
    };
    let best=null, score=0;
    for(const item of navItems){
      const text=sectionText(item); let current=0;
      for(const [key,words] of Object.entries(aliases)) if(words.some(word=>q.includes(word)) && text.includes(key)) current+=3;
      const label=text.split(' ').filter(word=>word.length>3 && q.includes(word)).length; current+=label*2;
      if(current>score){score=current;best=item;}
    }
    return score?best:null;
  }
  function findFaq(q){
    const kb=window.AskBeeKnowledge||{shared:[],byRole:{}};
    // Knowledge-base entries are checked first so a corrected/more detailed
    // answer wins over an older roleFaq entry on a tied keyword match; the
    // shared "any user" set is checked last since role-specific answers
    // should be favored over generic ones.
    const list=[...(kb.byRole?.[role]||[]), ...(roleFaq[role]||[]), ...(kb.shared||[])];
    if(!list.length) return null;
    let best=null, score=0;
    for(const entry of list){
      let current=0;
      for(const word of entry.k) if(q.includes(word)) current+=word.includes(' ')?3:2;
      if(current>score){score=current;best=entry;}
    }
    return score?best:null;
  }
  function answer(question){
    const q=question.toLowerCase();
    if(/\b(hello|hi|hey|good morning|good afternoon)\b/.test(q)){addMessage(`Hi! I’m here to help you navigate your ${role} dashboard. What are you looking for?`);return;}
    const faq=findFaq(q);
    if(faq){const item=faq.s?navItems.find(i=>i.dataset.section===faq.s):null;addMessage(faq.a,'bee',item);return;}
    if(/\b(live|record|records|data|status|how many|who is|which branch|current)\b/.test(q) && !/where|find|open|go to|navigate/.test(q)){
      addMessage('I can guide you to the right section, but I can’t read live records or account data. Tell me what you want to find and I’ll point you there.');return;
    }
    const target=findTarget(q);
    if(target){addMessage(`For ${role}, open “${sectionLabel(target)}” to work on that.`, 'bee', target);return;}
    if(/where|start|help|do|find|navigate|what can/.test(q)){
      const choices=navItems.slice(0,4).map(item=>item.innerText.trim().replace(/\s+/g,' ')).join(', ');
      addMessage(`I can help with ${choices || 'your dashboard sections'}, plus the role-specific areas listed in your sidebar. Try asking for a section by name, such as “Where are my reports?”`);return;
    }
    addMessage(`That’s outside Bee-to-Bee Operations or outside what I know for the ${role} role. I can help you navigate the ${role} dashboard — try a section name such as “reports,” “attention,” or “${navItems[1]?.innerText.trim().replace(/\s+/g,' ') || 'overview'}.”`);
  }
  function open(){panel.hidden=false;launcher.setAttribute('aria-expanded','true');input.focus();if(!messages.childElementCount){addMessage(`Hi! I’m Bee, your ${role} guide. Ask where to find a task, or what a dashboard area is for.`);addMessage(roleGuides[role] || 'I can help you find your way around this dashboard.');}}
  function close(){panel.hidden=true;launcher.setAttribute('aria-expanded','false');launcher.focus();}
  launcher.setAttribute('aria-expanded','false'); launcher.addEventListener('click',open); panel.querySelector('.bee-close').addEventListener('click',close);
  panel.querySelector('.bee-form').addEventListener('submit',event=>{event.preventDefault();const text=input.value.trim();if(!text)return;addMessage(text,'user');input.value='';answer(text);});
  panel.querySelectorAll('[data-bee-prompt]').forEach(button=>button.addEventListener('click',()=>{const text=button.dataset.beePrompt;addMessage(text,'user');answer(text);}));
  panel.addEventListener('click',event=>{const button=event.target.closest('[data-bee-section]');if(!button)return;close();document.querySelector(`.nav-item[data-section="${CSS.escape(button.dataset.beeSection)}"]`)?.click();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden)close();});
})();
