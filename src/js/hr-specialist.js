(()=>{
const data=window.hrSpecialistData;let activeSection='overview',selected=null,workflow=null,saving=false;
const escapeHtml=HRUI.escape;
window.hrDemoFixtures=structuredClone(data);
data.applicants=[];data.batches=[];
const loadState=window.hrLoadState={applicants:false,batches:false,errors:{}};
const loaded=()=>loadState.applicants&&loadState.batches&&!Object.keys(loadState.errors).length;
const loadMessage=()=>Object.values(loadState.errors)[0]||'';
const setError=message=>{document.getElementById('workflowError').textContent=message;};
const identityName=()=>window.hrBackend?.session?.name||document.getElementById('userName').textContent;

const snapshot=()=>({applicants:structuredClone(data.applicants),batches:structuredClone(data.batches)});
const WORKFLOW_NOTIFY_SECTION={scheduleAny:'applicants',interview:'applicants',result:'applicants',hire:'applicants',reject:'applicants',assign:'certification',create:'batches',editBatch:'batches',release:'deployment',addApplicant:'applicants',editApplicant:'applicants',withdraw:'applicants'};
async function persist(before,subject='save this HR change'){
  const button=document.getElementById('workflowSubmit'),label=button.textContent;
  const locked=[...document.querySelectorAll('#workflowFields input, #workflowFields select, #workflowFields textarea')].map(node=>[node,node.disabled]);locked.forEach(([node])=>node.disabled=true);
  saving=true;window.hrSaving=true;button.disabled=true;button.textContent='Saving…';document.getElementById('workflowModal').setAttribute('aria-busy','true');setError('');
  try{
    await window.hrBackend.commit(before);B2B.closeModal('workflowModal');render(activeSection);B2B.toast('HR change saved to Firestore.');
    const subjectLine=subject.charAt(0).toUpperCase()+subject.slice(1)+(/[.!?]$/.test(subject)?'':'.');
    if(typeof window!=='undefined'&&window.B2BNotify)window.B2BNotify({title:subjectLine,icon:'user-round-search',section:WORKFLOW_NOTIFY_SECTION[workflow?.flow]||'applicants'});
    return true;
  }
  catch(error){data.applicants=before.applicants;data.batches=before.batches;if(selected)selected=data.applicants.find(a=>a.id===selected.id);setError(window.hrBackend.describeError(error,subject));return false}
  finally{locked.forEach(([node,disabled])=>node.disabled=disabled);saving=false;window.hrSaving=false;window.hrBackend?.flushUpdates?.();button.disabled=false;button.textContent=label;document.getElementById('workflowModal').setAttribute('aria-busy','false')}
}
window.addEventListener('hr-data-changed',()=>{if(!saving&&activeSection!=='settings')render(activeSection)});
const notReady=()=>data.applicants.filter(a=>a.employeeId&&a.certification!=='Certified');
const summary=()=>[{l:'Total Applicants',v:data.applicants.length,i:'users',t:'red'},{l:'For Screening',v:data.applicants.filter(a=>a.status==='For Screening').length,i:'scan-search',t:'yellow'},{l:'Interview Scheduled',v:data.applicants.filter(a=>a.status==='Interview Scheduled').length,i:'calendar-check',t:'orange'},{l:'Hired',v:data.applicants.filter(a=>a.status==='Hired').length,i:'user-check',t:'green'},{l:'In Training',v:data.applicants.filter(a=>a.certification==='In Training').length,i:'graduation-cap',t:'yellow'},{l:'Certified',v:data.applicants.filter(a=>a.certification==='Certified').length,i:'badge-check',t:'green'},{l:'Not Deployment Ready',v:notReady().length,i:'shield-alert',t:'red'}];
const stats=()=>`<div class="stats-grid seven">${summary().map(s=>`<article class="stat-card"><div class="stat-icon ${s.t}"><i data-lucide="${s.i}"></i></div><div><span>${s.l}</span><strong>${loaded()?s.v:'—'}</strong></div></article>`).join('')}</div>`;
const intro=(withDate=true)=>`<div class="welcome-row"><div><h1>Recruitment and Training Dashboard</h1><p>Manage applicants, hiring decisions, training assignments, and employee deployment readiness.</p></div>${withDate?`<div class="date-control"><i data-lucide="calendar-days"></i><span>${new Intl.DateTimeFormat('en-PH',{dateStyle:'long'}).format(new Date())}</span></div>`:''}</div>`;
const notReadyBanner=()=>{const list=attentionRecords(),sample=data.applicants.some(record=>record._sample);return`<div class="alert-banner"><div class="alert-icon"><i data-lucide="triangle-alert"></i></div><div><strong>${!loaded()?(loadMessage()?'HR records are unavailable':'Loading HR records…'):`${list.length} HR item${list.length===1?' requires':'s require'} attention`}</strong><span>${sample?'Create a new record to save HR work to Firestore.':'Recruitment decisions, document requirements, and training follow-up'}</span></div><button data-jump="attention">Review now <i data-lucide="arrow-right"></i></button></div>`};
const pipeline=()=>{const stages=['New Applicant','For Screening','Shortlisted','Interview Scheduled','Interview Completed','Hired','Rejected','Assigned to Training'];return`<section class="panel" ><div class="panel-heading"><div><h2>Applicant Pipeline</h2><p>Recruitment volume by current stage</p></div></div><div class="pipeline">${stages.map(s=>`<div class="pipeline-step ${data.applicants.some(a=>a.status===s)?'active':''}"><strong>${loaded()?data.applicants.filter(a=>a.status===s).length:'—'}</strong><span>${s}</span></div>`).join('')}</div></section>`};
const applicantTable=()=>`<section class="panel"><div class="panel-heading"><div><h2>Applicant Register</h2><p>Profiles, recruitment actions, training, and certification</p></div><div class="hr-header-actions"><button class="secondary-btn compact add-applicant-btn" ${loaded()?'':'disabled'}>+ Add Applicant</button><button class="primary-btn compact schedule-interview-btn" ${loaded()?'':'disabled'}>+ Schedule Interview</button></div></div><div class="filter-bar"><div class="filter-control has-icon"><i data-lucide="search"></i><input id="appSearch" type="search" aria-label="Search applicants" placeholder="Search applicant or position..."></div>${[['statusFilter','All statuses',[...new Set(data.applicants.map(a=>a.status))]],['positionFilter','All positions',[...new Set(data.applicants.map(a=>a.position))]],['branchFilter','All branches',[...new Set(data.applicants.map(a=>a.branch))]],['certFilter','All certifications',[...new Set(data.applicants.map(a=>a.certification))]]].map(x=>`<div class="filter-control"><select id="${x[0]}" aria-label="${x[1]}"><option value="">${x[1]}</option>${x[2].map(v=>`<option>${escapeHtml(v)}</option>`).join('')}</select></div>`).join('')}</div><div class="table-wrap" tabindex="0" role="region" aria-label="HR records table"><table><thead><tr><th>Applicant</th><th>Position</th><th>Branch</th><th>Applied</th><th>Recruitment Status</th><th>Documents</th><th>Interview</th><th>Training Batch</th><th>Certification</th><th></th></tr></thead><tbody id="applicantRows"></tbody></table></div><div class="empty-state" id="appEmpty"><strong>${loadMessage()?escapeHtml(loadMessage()):!loadState.applicants?'Loading applicants…':!data.applicants.length?'No applicants in the HR register':'No applicants match these filters'}</strong><p>${loadMessage()?'Check your connection, then reload to retry.':!loadState.applicants?'Your applicant register will appear when loading completes.':!data.applicants.length?'New applicant records will appear here when available.':'Change your search or filters to see more applicants.'}</p></div></section>`;
function applicantRows(){const node=document.getElementById('applicantRows');if(!node)return;node.innerHTML=[...data.applicants].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).map(a=>`<tr data-id="${escapeHtml(a.id)}" data-search="${escapeHtml(a.name)} ${escapeHtml(a.position)} ${escapeHtml(a.branch)} ${escapeHtml(a.id)}" data-status="${escapeHtml(a.status)}" data-position="${escapeHtml(a.position)}" data-branch="${escapeHtml(a.branch)}" data-cert="${escapeHtml(a.certification)}"><td><strong>${escapeHtml(a.name)}</strong><span>${escapeHtml(a.id)}${a._sample?' · Sample (read-only)':''}</span></td><td>${escapeHtml(a.position)}</td><td>${escapeHtml(a.branch)}</td><td>${escapeHtml(a.date)}</td><td>${B2B.badge(escapeHtml(a.status))}</td><td>${B2B.badge(escapeHtml(a.documents))}</td><td>${escapeHtml(a.interview)}</td><td>${escapeHtml(a.batch)}</td><td>${B2B.badge(escapeHtml(a.certification))}</td><td><button class="review-btn applicant-view" data-id="${escapeHtml(a.id)}">View Applicant</button></td></tr>`).join('');filterApplicants()}
const SEARCH_SCOPE={overview:'Search applicants, positions, or branches...',applicants:'Search applicants, positions, or branches...',batches:'Search training batches...',certification:'Search certification records...',deployment:'Search deployment readiness...',attention:'Search HR items needing attention...',reports:'Search unavailable on Reports',settings:'Search unavailable on Settings'};
function updateSearchScope(section){const box=document.getElementById('globalSearch');if(!box)return;box.placeholder=SEARCH_SCOPE[section]||SEARCH_SCOPE.overview;box.disabled=['settings','reports'].includes(section);if(box.disabled)box.value=''}
function filterApplicants(){const q=(document.getElementById('appSearch')?.value||document.getElementById('globalSearch')?.value||'').toLowerCase();
  if(activeSection==='overview'||activeSection==='applicants'){
    const filters={status:document.getElementById('statusFilter')?.value||'',position:document.getElementById('positionFilter')?.value||'',branch:document.getElementById('branchFilter')?.value||'',cert:document.getElementById('certFilter')?.value||''};let n=0;
    document.querySelectorAll('#applicantRows tr').forEach(r=>{const show=(!q||r.dataset.search.toLowerCase().includes(q))&&Object.entries(filters).every(([k,v])=>!v||r.dataset[k]===v);r.hidden=!show;if(show)n++});
    document.getElementById('appEmpty')?.classList.toggle('visible',!n);
  }else if(activeSection==='batches'){
    document.querySelectorAll('.batch-card').forEach(card=>card.style.display=!q||card.textContent.toLowerCase().includes(q)?'':'none');
  }else if(activeSection==='certification'){
    document.querySelectorAll('#certRows tr').forEach(r=>r.hidden=Boolean(q)&&!r.textContent.toLowerCase().includes(q));
  }else if(activeSection==='attention'){
    document.querySelectorAll('.attention-card[data-id]').forEach(card=>card.hidden=Boolean(q)&&!card.textContent.toLowerCase().includes(q));
  }else if(activeSection==='deployment'){
    document.querySelectorAll('.readiness-card').forEach(card=>card.style.display=!q||card.textContent.toLowerCase().includes(q)?'':'none');
  }
}
const batchCards=()=>`<div class="batch-grid">${data.batches.map(b=>`<article class="batch-card"><div style="display:flex;justify-content:space-between;gap:8px"><div><h3>${escapeHtml(b.name)}</h3><p>${escapeHtml(b.id)}${b._sample?' · Sample (read-only)':''}</p></div>${B2B.badge(escapeHtml(b.status))}</div><div class="batch-meta"><span>Store Trainer<strong>${escapeHtml(b.trainer)}</strong></span><span>Location<strong>${escapeHtml(b.location)}</strong></span><span>Schedule<strong>${escapeHtml(b.start)} – ${escapeHtml(b.end)}</strong></span><span>Available Slots<strong>${Math.max(0,b.capacity-b.assigned)} of ${b.capacity}</strong></span></div><div class="capacity-bar"><span style="width:${(b.capacity>0?Math.min(100,b.assigned/b.capacity*100):0)}%"></span></div><div class="card-actions"><button class="review-btn view-batch" data-batch="${escapeHtml(b.id)}">View Batch</button><button class="review-btn assign-batch" data-batch="${escapeHtml(b.id)}" ${b._sample||b.assigned>=b.capacity?'disabled':''}>Assign Employees</button><button class="review-btn edit-batch" data-batch="${escapeHtml(b.id)}" ${b._sample?'disabled':''}>Edit Schedule</button></div></article>`).join('')}</div>`;
const batches=()=>`${intro(false)}<div class="hr-section-actions"><button class="primary-btn compact create-batch" ${loaded()?'':'disabled'}>+ Create Batch</button></div><section class="panel"><div class="panel-heading"><div><h2>Training Batches</h2><p>Schedules, trainers, capacity, and available slots</p></div></div><div style="padding:18px">${data.batches.length?batchCards():hrEmpty('batches','No training batches yet','Create a batch to define its trainer, schedule, location, and capacity.')}</div></section>`;
const releaseLabel=a=>a.deployed?'Released to Branch':'Release for Branch Assignment';
const monitoring=()=>`${intro()}<section class="panel"><div class="panel-heading"><div><h2>Training & Certification Monitoring</h2><p>Only Certified employees qualify as ready for deployment</p></div></div><div class="table-wrap" tabindex="0" role="region" aria-label="HR records table"><table><thead><tr><th>Employee</th><th>Batch</th><th>Attendance</th><th>Assessment</th><th>Certification</th><th>Deployment Readiness</th><th></th></tr></thead><tbody id="certRows">${data.applicants.filter(a=>a.employeeId).map(a=>`<tr><td><strong>${escapeHtml(a.name)}</strong><span>${escapeHtml(a.employeeId)}</span></td><td>${escapeHtml(a.batch)}</td><td>${a.attendanceSessions?`${a.attendance}% <span>${a.attendanceSessions} session${a.attendanceSessions===1?'':'s'}</span>`:'—'}</td><td>${a.certification==='Certified'?`Passed${a.assessmentScore!=null?` (${a.assessmentScore}%)`:''}`:a.certification==='Retraining Required'?'Retraining assigned':a.certification==='In Training'?'In progress':'Pending'}</td><td>${B2B.badge(escapeHtml(a.certification))}</td><td>${B2B.badge(a.deployed?'Released to Branch':a.certification==='Certified'?'Ready for Deployment':'Blocked from Deployment')}</td><td><button class="review-btn ${a.certification==='Certified'&&!a.deployed?'release-employee':''}" data-id="${escapeHtml(a.id)}" title="Marks this employee as released for branch deployment. This action cannot be undone from this dashboard." ${a.certification!=='Certified'||a.deployed?'disabled':''}>${releaseLabel(a)}</button></td></tr>`).join('')}</tbody></table></div>${!data.applicants.some(a=>a.employeeId)?hrEmpty('applicants','No employee records yet','Hired applicants with employee records will appear here.'):''}</section>`;
const deployment=()=>`${intro()}<div class="alert-banner"><div class="alert-icon"><i data-lucide="shield-alert"></i></div><div><strong>Certification is required before deployment</strong><span>Uncertified, assessment-pending, and retraining employees cannot be released.</span></div></div><div class="readiness-grid">${data.applicants.filter(a=>a.employeeId).map(a=>`<article class="readiness-card"><div style="display:flex;justify-content:space-between;gap:8px"><h3>${escapeHtml(a.name)}</h3>${B2B.badge(escapeHtml(a.deployed?'Released to Branch':a.certification))}</div><p>${escapeHtml(a.employeeId)} • ${escapeHtml(a.position)}<br>${escapeHtml(a.branch)}</p>${a.certification!=='Certified'?`<div class="blocked-note"><i data-lucide="lock"></i><span>Blocked until certification is completed.</span></div>`:a.deployed?`<div class="blocked-note"><i data-lucide="circle-check"></i><span>Released for assignment to ${escapeHtml(a.branch)}.</span></div>`:`<button class="primary-btn compact release-employee" data-id="${escapeHtml(a.id)}" title="Marks this employee as released for branch deployment. This action cannot be undone from this dashboard.">${releaseLabel(a)}</button>`}</article>`).join('')}${!data.applicants.some(a=>a.employeeId)?hrEmpty('applicants','No employee records yet','Hired applicants will appear here as they progress toward certification.'):''}</div>`;
function render(section){
const same=section===activeSection;
const preserved=same?['appSearch','statusFilter','positionFilter','branchFilter','certFilter','hrReportType','hrReportFrom','hrReportTo'].map(id=>[id,document.getElementById(id)?.value]):[];
activeSection=section;
document.querySelectorAll('.nav-item[data-section]').forEach(item=>{const current=item.dataset.section===section;item.classList.toggle('active',current);if(current)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current')});
document.querySelector('.nav-item[data-section="applicants"] em').textContent=loaded()?data.applicants.length:'—';
document.querySelector('.nav-item[data-section="deployment"] em').textContent=loaded()?notReady().length:'—';
document.getElementById('hrAttentionCount').textContent=loaded()?attentionRecords().length:'—';
let html;if(section==='overview'||section==='applicants')html=`${intro()}${section==='overview'?`${notReadyBanner()}${stats()}${pipeline()}`:''}${applicantTable()}${section==='overview'?attentionPanel():''}`;else if(section==='batches')html=batches();else if(section==='certification')html=monitoring();else if(section==='deployment')html=deployment();else if(section==='attention')html=`${intro()}${attentionPanel()}`;else if(section==='reports')html=reportsPanel();else{const identity=window.hrBackend?.session;html=`${intro()}<div class="settings-grid"><section class="panel"><div class="panel-heading"><div><h2>Profile Information</h2><p>Used in applicant and training records</p></div></div><div class="settings-form"><label>Full Name<input value="${escapeHtml(identity?.name||'')}"></label><label>Role<input value="HR Specialist" disabled></label><label>Email<input value="${escapeHtml(identity?.email||'')}" disabled></label><button class="primary-btn compact save-settings">Save Changes</button></div></section><section class="panel"><div class="panel-heading"><div><h2>Notifications</h2><p>Recruitment and training alerts</p></div></div><div class="settings-form toggles"><label><input type="checkbox" checked> Interview reminders</label><label><input type="checkbox" checked> Batch capacity alerts</label><label><input type="checkbox" checked> Certification result alerts</label><label><input type="checkbox"> Weekly pipeline summary</label><button class="primary-btn compact save-settings">Update Preferences</button></div></section></div>`}document.getElementById('pageContent').innerHTML=html;if(section==='settings')window.hrBackend?.applySettings(document.getElementById('pageContent'));if(document.getElementById('applicantRows'))applicantRows();preserved.forEach(([id,value])=>{const node=document.getElementById(id);if(node&&value!==undefined)node.value=value});updateSearchScope(section);filterApplicants();B2B.icon()}
function applicantDetail(id){if(saving)return;selected=data.applicants.find(a=>a.id===id);if(!selected)return;document.getElementById('applicantId').textContent=selected.id;document.getElementById('applicantTitle').textContent=selected.name;document.getElementById('applicantHeaderMeta').innerHTML=`${B2B.badge(escapeHtml(selected.status))} <span style="font-size:10px;color:#777;margin-left:7px">${escapeHtml(selected.position)} • ${escapeHtml(selected.branch)}</span>`;document.getElementById('applicantDetail').innerHTML=`<div class="detail-grid"><div><section class="detail-section"><h3>Applicant Profile</h3><div class="detail-section-body info-grid"><div class="info-item"><span>Contact Number</span><strong>${escapeHtml(selected.phone)}</strong></div><div class="info-item"><span>Email</span><strong>${escapeHtml(selected.email)}</strong></div><div class="info-item"><span>Applied Position</span><strong>${escapeHtml(selected.position)}</strong></div><div class="info-item"><span>Preferred Branch</span><strong>${escapeHtml(selected.branch)}</strong></div><div class="info-item"><span>Application Date</span><strong>${escapeHtml(selected.date)}</strong></div><div class="info-item"><span>Current Status</span><strong>${escapeHtml(selected.status)}</strong></div>${selected.employeeId?`<div class="info-item full"><span>Employee Record</span><strong>${escapeHtml(selected.employeeId)}</strong></div>`:''}</div></section><section class="detail-section"><h3>Submitted Documents</h3><div class="detail-section-body document-list"><p>Document status: ${escapeHtml(selected.documents)}.</p><p>No attached files are available in this HR register. Request the original documents before verification.</p></div></section></div><div><section class="detail-section"><h3>Recruitment History</h3><div class="detail-section-body history-list">${selected.history.map(h=>`<div class="history-row"><span class="history-marker"><i data-lucide="history"></i></span><div><strong>${escapeHtml(h.event)}</strong><p>${escapeHtml(h.note)}</p><small>${escapeHtml(h.date)}</small></div></div>`).join('')}</div></section><section class="detail-section"><h3>Available Actions</h3><div class="detail-section-body"><div class="decision-actions" style="flex-wrap:wrap"><button class="secondary-btn workflow" data-flow="editApplicant">Edit Profile</button><button class="primary-btn workflow" data-flow="interview">Schedule Interview</button><button class="secondary-btn workflow" data-flow="result">Record Result</button><button class="secondary-btn workflow" data-flow="assign" title="Requires an employee record and an open training batch slot." ${!selected.employeeId||selected.batch!=='—'?'disabled':''}>Assign to Training</button><button class="approve-btn workflow" data-flow="hire" title="Generates a new employee record and unlocks training assignment.">Mark as Hired</button></div><div class="decision-actions terminal"><button class="reject-btn workflow" data-flow="reject" title="Terminal decision — cannot be undone from this dashboard.">Reject Applicant</button><button class="reject-btn workflow" data-flow="withdraw" title="${selected.employeeId?'Already hired; withdraw from the Deployment or Certification view instead.':'Removes this applicant from the active register. The record is kept for audit, not deleted.'}" ${selected.employeeId?'disabled':''}>Withdraw Applicant</button></div></div></section>${selected.employeeId&&selected.certification!=='Certified'?`<div class="blocked-note"><i data-lucide="lock"></i><span>${escapeHtml(selected.name)} cannot be released for deployment until certification status is Certified.</span></div>`:''}</div></div>`;if(selected._sample){document.getElementById('applicantDetail').querySelectorAll('.workflow').forEach(button=>button.disabled=true);document.getElementById('applicantHeaderMeta').insertAdjacentHTML('beforeend',' <span>Sample (read-only)</span>')}B2B.openModal('applicantModal');B2B.icon()}
function hrEmpty(kind,title,description){return `<div class="hr-state" role="status"><strong>${loadMessage()?'HR records are unavailable':!loadState[kind]?'Loading HR records…':title}</strong><p>${loadMessage()?escapeHtml(loadMessage())+' Reload to retry.':!loadState[kind]?'Records will appear when loading completes.':description}</p></div>`}
function attentionRecords(){return data.applicants.filter(a=>HRUI.attentionReason(a))}
function attentionPanel(){
 const list=attentionRecords();
 return `<section class="panel focus-panel"><div class="panel-heading"><div><h2>HR items needing attention</h2><p>Recruitment decisions, document requirements, and training follow-up</p></div><span class="focus-count">${loaded()?`${list.length} open item${list.length===1?'':'s'}`:'Not yet available'}</span></div><div class="attention-grid focus-grid">${!loaded()?`<div class="hr-state" role="status"><strong>${loadMessage()?'Could not check HR records':'Checking HR records…'}</strong><p>${loadMessage()?escapeHtml(loadMessage())+' Reload to retry.':'Your records must load before we can identify items needing attention.'}</p></div>`:list.length?list.map(a=>`<article class="attention-card" data-id="${escapeHtml(a.id)}"><div class="focus-card-top"><i data-lucide="user-round-search"></i><span class="hr-status ${a.certification==='Retraining Required'?'revision':'pending'}">${escapeHtml(a.certification==='Retraining Required'?'Retraining Required':a.status)}</span></div><h3>${escapeHtml(a.name)}</h3><p>${escapeHtml(HRUI.attentionReason(a))}</p><button class="review-btn applicant-view" data-id="${escapeHtml(a.id)}"><i data-lucide="eye"></i>Review Item</button></article>`).join(''):`<div class="hr-state"><strong>No HR items need attention</strong><p>${data.applicants.length?'No records currently meet the follow-up criteria.':'There are no applicants in the HR register yet.'}</p></div>`}</div></section>`;
}
function reportsPanel(){return `<div class="welcome-row"><div><h1>HR reports</h1><p>Download HR records or export a report for printing or saving as PDF.</p></div></div><section class="panel hr-reports"><div class="panel-heading"><div><h2>Recruitment and employee readiness</h2><p>Reports include loaded HR records within the selected application-date period.</p></div></div><div class="hr-report-filters"><label for="hrReportType">Report Type<select id="hrReportType"><option value="recruitment">Recruitment and hiring</option><option value="training">Training and deployment readiness</option></select></label><label for="hrReportFrom">Period from<input id="hrReportFrom" type="date"></label><label for="hrReportTo">Period to<input id="hrReportTo" type="date"></label></div><div class="hr-report-actions"><button class="csv-download-btn" id="downloadHrCSV" type="button" ${loaded()?'':'disabled'}>Download HR CSV</button><button class="primary-btn" id="exportHrReport" type="button" ${loaded()?'':'disabled'}>Export report</button></div><p id="hrReportError" role="alert">${!loaded()?(loadMessage()?escapeHtml(loadMessage())+' Reload to retry.':'Loading HR records…'):''}</p></section>`}
// Keep workflow drafts intact while saving, and make dialogs keyboard operable.
document.addEventListener('click',e=>{if(saving&&(e.target.closest('[data-close-modal]')||e.target.classList.contains('modal'))){e.preventDefault();e.stopImmediatePropagation()}},true);
document.addEventListener('keydown',e=>{
 const modal=document.querySelector('#workflowModal.open')||document.querySelector('#applicantModal.open');
 if(!modal)return;
 if(e.key==='Escape'){
   const openCombo=modal.querySelector('.combo-options:not([hidden])');
   if(openCombo){e.preventDefault();e.stopImmediatePropagation();closeComboLists(null);return}
   e.preventDefault();e.stopImmediatePropagation();if(!saving){B2B.closeModal(modal.id);document.querySelector(`.nav-item[data-section="${activeSection}"]`)?.focus()}return
 }
 if(e.key!=='Tab')return;
 const controls=[...modal.querySelectorAll('button,input,select,textarea,a[href],summary,[tabindex="0"]')].filter(n=>!n.disabled&&n.offsetParent!==null);
 if(!controls.length)return;
 const first=controls[0],last=controls[controls.length-1];
 if(e.shiftKey&&(document.activeElement===first||!modal.contains(document.activeElement))){e.preventDefault();last.focus()}else if(!e.shiftKey&&(document.activeElement===last||!modal.contains(document.activeElement))){e.preventDefault();first.focus()}
},true);
const FLOW_META={scheduleAny:['calendar-check','SCHEDULE INTERVIEW'],interview:['calendar-check','SCHEDULE INTERVIEW'],result:['clipboard-check','INTERVIEW RESULT'],hire:['user-check','HIRING DECISION'],reject:['user-x','REJECTION DECISION'],assign:['graduation-cap','TRAINING ASSIGNMENT'],create:['calendar-plus','NEW TRAINING BATCH'],viewBatch:['calendar-range','BATCH DETAILS'],editBatch:['pencil','EDIT TRAINING BATCH'],document:['file-text','DOCUMENT PREVIEW'],release:['store','DEPLOYMENT RELEASE'],addApplicant:['user-round-plus','NEW APPLICANT'],editApplicant:['pencil','EDIT APPLICANT'],withdraw:['user-round-x','WITHDRAW APPLICANT']};
function openWorkflow(flow,batchId='',payload={}){
  if(saving)return;
  if(selected?._sample && ['interview','result','hire','reject','assign','release','editApplicant','withdraw'].includes(flow)){
    B2B.toast('Sample applicants are read-only. Add a new applicant to save to Firestore.');return;
  }
  if(data.batches.find(batch=>batch.id===batchId)?._sample && ['assign','editBatch'].includes(flow)){
    B2B.toast('Sample batches are read-only. Create a new batch to save to Firestore.');return;
  }
  workflow={flow,batchId,payload};setError('');
  const title=document.getElementById('workflowTitle'),desc=document.getElementById('workflowDescription'),fields=document.getElementById('workflowFields'),submit=document.getElementById('workflowSubmit');
  const[iconName,eyebrow]=FLOW_META[flow]||['calendar-check','HR WORKFLOW'];
  document.querySelector('#workflowModal .modal-icon').innerHTML=`<i data-lucide="${iconName}"></i>`;
  document.getElementById('workflowEyebrow').textContent=eyebrow;
  // Terminal, hard-to-reverse decisions get a visibly different modal weight from
  // routine scheduling/assignment flows, even though they share the same component.
  document.querySelector('#workflowModal .modal-card').classList.toggle('severity-high',['reject','release','withdraw'].includes(flow));
  const today=HRUI.today();
  if(flow==='scheduleAny'){
    const eligible=data.applicants.filter(a=>!a._sample && !['Interview Scheduled','Hired','Rejected'].includes(a.status));
    title.textContent='Schedule Interview';desc.textContent='Select an applicant and set the interview details.';
    fields.innerHTML=`<div class="form-grid"><label class="full">Applicant<select name="applicant" required>${eligible.map(a=>`<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)} — ${escapeHtml(a.position)} (${escapeHtml(a.branch)})</option>`).join('')||'<option disabled>No eligible applicants</option>'}</select></label><label>Date<input name="date" type="date" min="${today}" value="${today}" required></label><label>Time<input name="time" type="time" value="10:00" required></label><label>Method / Location<select name="method"><option>On-site — HR Office</option><option>Video call</option><option>Branch interview</option></select></label><label>Interviewer<input name="interviewer" value="${escapeHtml(identityName())}" required></label><label class="full">Notes<textarea name="notes" placeholder="Interview preparation notes..."></textarea></label></div>`;submit.textContent='Save Schedule';
  }else if(flow==='interview'){
    title.textContent='Schedule Interview';desc.textContent=`Set interview details for ${selected.name}.`;
    fields.innerHTML=`<div class="form-grid"><label>Date<input name="date" type="date" min="${today}" value="${today}" required></label><label>Time<input name="time" type="time" value="10:00" required></label><label>Method / Location<select name="method"><option>On-site — HR Office</option><option>Video call</option><option>Branch interview</option></select></label><label>Interviewer<input name="interviewer" value="${escapeHtml(identityName())}" required></label><label class="full">Notes<textarea name="notes" placeholder="Interview preparation notes..."></textarea></label></div>`;submit.textContent='Save Schedule';
  }else if(flow==='result'){
    title.textContent='Interview Result & Decision';desc.textContent=`Record the assessment for ${selected.name}.`;
    fields.innerHTML=`<div class="form-grid"><label>Interview Score<input name="score" type="number" min="0" max="100" required></label><label>Recommendation<select name="recommendation"><option>Recommended</option><option>For Further Review</option><option>Not Recommended</option></select></label><label class="full">Interview Remarks<textarea name="remarks" required placeholder="Summarize strengths and concerns..."></textarea></label><label class="full">Final Decision<select name="decision"><option>For Further Review</option><option>Hired</option><option>Rejected</option></select></label></div>`;submit.textContent='Record Result';
  }else if(flow==='assign'){
    const eligible=data.applicants.filter(a=>a.employeeId&&a.batch==='—');
    title.textContent='Assign Employees to Training';desc.textContent='Select hired employees and an available training batch.';
    fields.innerHTML=`<label>Training Batch<select name="batch" required>${data.batches.map(b=>`<option value="${escapeHtml(b.id)}" ${b.id===batchId?'selected':''} ${b.assigned>=b.capacity?'disabled':''}>${escapeHtml(b.id)} — ${escapeHtml(b.name)} (${b.capacity-b.assigned} slots${b.assigned>=b.capacity?', Full':''})</option>`).join('')}</select></label><label>Select Employees</label><div class="selection-list">${eligible.map(a=>`<label class="selection-row"><input type="checkbox" name="employees" value="${escapeHtml(a.id)}" ${selected?.id===a.id?'checked':''}>${escapeHtml(a.name)} — ${escapeHtml(a.position)}</label>`).join('')||'<div class="selection-row">No eligible unassigned employees.</div>'}</div>`;submit.textContent='Confirm Assignment';
  }else if(flow==='create'){
    title.textContent='Create Training Batch';desc.textContent='Add a trainer, schedule, location, and capacity.';
    fields.innerHTML=`<div class="form-grid"><label>Batch Name<input name="name" required></label><label>Store Trainer<input name="trainer" required></label><label class="full">Training Location<input name="location" required></label><label>Start Date<input name="start" type="date" required></label><label>End Date<input name="end" type="date" required></label><label>Capacity<input name="capacity" type="number" min="1" value="12" required></label></div>`;submit.textContent='Create Batch';
  }else if(flow==='viewBatch'){
    const batch=data.batches.find(b=>b.id===batchId),roster=data.applicants.filter(a=>a.batch===batchId);
    if(!batch)return;
    title.textContent=batch.name;desc.textContent=`${escapeHtml(batch.id)} training batch details`;
    fields.innerHTML=`<div class="info-grid"><div class="info-item"><span>Store Trainer</span><strong>${escapeHtml(batch.trainer)}</strong></div><div class="info-item"><span>Status</span><strong>${escapeHtml(batch.status)}</strong></div><div class="info-item full"><span>Location</span><strong>${escapeHtml(batch.location)}</strong></div><div class="info-item"><span>Schedule</span><strong>${escapeHtml(batch.start)} – ${escapeHtml(batch.end)}</strong></div><div class="info-item"><span>Capacity</span><strong>${batch.assigned} of ${batch.capacity} assigned</strong></div><div class="info-item full"><span>HR roster records</span><strong>${roster.length?roster.map(a=>a.name).join(', '):'No employees in the HR register yet'}</strong></div></div>`;submit.textContent='Done';
  }else if(flow==='editBatch'){
    const batch=data.batches.find(b=>b.id===batchId);if(!batch)return;
    title.textContent='Edit Training Batch';desc.textContent=`Update ${escapeHtml(batch.id)}. Capacity cannot be lower than its ${batch.assigned} assigned employees.`;
    fields.innerHTML=`<div class="form-grid"><label>Batch Name<input name="name" value="${escapeHtml(batch.name)}" required></label><label>Store Trainer<input name="trainer" value="${escapeHtml(batch.trainer)}" required></label><label class="full">Training Location<input name="location" value="${escapeHtml(batch.location)}" required></label><label>Start Date<input name="start" type="date" value="${escapeHtml(batch.start)}" required></label><label>End Date<input name="end" type="date" value="${escapeHtml(batch.end)}" required></label><label>Capacity<input name="capacity" type="number" min="${batch.assigned}" value="${batch.capacity}" required></label></div>`;submit.textContent='Save Batch';
  }else if(flow==='release'){
    const employee=data.applicants.find(a=>a.id===payload.id);if(!employee)return;
    title.textContent='Confirm Release to Branch';desc.textContent=`Release ${employee.name} for assignment to ${employee.branch}. This action cannot be undone.`;
    fields.innerHTML=`<label>Release Notes<textarea name="remarks" required placeholder="Confirm branch readiness and handover notes..."></textarea></label>`;submit.textContent='Release for Branch Assignment';
  }else if(flow==='document'){
    title.textContent='Supporting documents';desc.textContent='No source file is attached to this HR register.';
    fields.innerHTML='<p>Request the original document before verification.</p>';submit.textContent='Done';
  }else if(flow==='addApplicant'||flow==='editApplicant'){
    const editing=flow==='editApplicant';
    if(editing&&!selected)return;
    const target=editing?selected:{name:'',position:'',branch:'',date:today,phone:'',email:''};
    const positions=[...new Set(data.applicants.map(a=>a.position).filter(Boolean))];
    const branches=[...new Set(data.applicants.map(a=>a.branch).filter(Boolean))];
    title.textContent=editing?'Edit Applicant':'Add New Applicant';
    desc.textContent=editing?`Update ${target.name}'s profile information.`:'Record a new candidate into the HR register.';
    const comboField=(name,value,placeholder,options)=>`<div class="combo-field"><input name="${name}" value="${escapeHtml(value)}" required maxlength="80" placeholder="${placeholder}" autocomplete="off"><button type="button" class="combo-toggle" aria-label="Show suggested ${name === 'position' ? 'positions' : 'branches'}" aria-expanded="false" ${options.length?'':'disabled'}><i data-lucide="chevron-down"></i></button><ul class="combo-options" role="listbox" hidden>${options.map(o=>`<li role="option"><button type="button" class="combo-option">${escapeHtml(o)}</button></li>`).join('')}</ul></div>`;
    fields.innerHTML=`<div class="form-grid">
      <label class="full">Full Name<input name="name" value="${escapeHtml(target.name)}" required maxlength="100" placeholder="e.g., Juan Dela Cruz"></label>
      <label>Position Applied${comboField('position',target.position,'e.g., Service Crew',positions)}</label>
      <label>Preferred Branch${comboField('branch',target.branch,'e.g., Pulilan, Bulacan',branches)}</label>
      <label>Application Date<input name="date" type="date" max="${today}" value="${escapeHtml(target.date||today)}" required></label>
      <label>Contact Number<input name="phone" type="tel" value="${escapeHtml(target.phone)}" required maxlength="20" placeholder="09XX XXX XXXX"></label>
      <label>Email Address<input name="email" type="email" value="${escapeHtml(target.email)}" required maxlength="100" placeholder="name@email.com"></label>
    </div>`;
    submit.textContent=editing?'Save Changes':'Add Applicant';
  }else if(flow==='withdraw'){
    if(!selected)return;
    title.textContent='Withdraw Applicant';
    desc.textContent=`Remove ${selected.name} from the active HR register. The record is kept for audit, not deleted, and no longer appears in applicant lists, attention items, or reports.`;
    fields.innerHTML=`<label class="full">Reason <small>Optional</small><textarea name="remarks" placeholder="e.g., Candidate withdrew, duplicate entry, hired elsewhere..."></textarea></label>`;
    submit.textContent='Withdraw Applicant';
  }else{
    title.textContent=flow==='hire'?'Confirm Hiring Decision':'Reject Applicant';desc.textContent=`Record the final decision for ${selected.name}.`;
    fields.innerHTML=`<label>HR Remarks<textarea name="remarks" required placeholder="Enter required decision remarks..."></textarea></label>`;submit.textContent=flow==='hire'?'Generate Employee Record':'Reject Applicant';
  }
  fields.querySelectorAll('textarea').forEach(node=>{node.maxLength=1000;node.setAttribute('aria-describedby','workflowError')});fields.querySelectorAll('input:not([type]),input[type="text"]').forEach(node=>node.maxLength=200);
  B2B.closeModal('applicantModal');B2B.openModal('workflowModal');B2B.icon();
}
document.getElementById('workflowForm').addEventListener('submit',async e=>{
  e.preventDefault();if(saving||!workflow)return;if(['viewBatch','document'].includes(workflow.flow)){B2B.closeModal('workflowModal');return}if(!e.target.reportValidity())return;setError('');if(!window.hrBackend?.ready){B2B.toast('Still loading HR records. Try again in a moment.');return}const before=snapshot();if(selected)selected=data.applicants.find(a=>a.id===selected.id);if(['interview','result','hire','reject','editApplicant','withdraw'].includes(workflow.flow)&&!selected){setError('This applicant is no longer available. Close this form and refresh the register.');return}const form=new FormData(e.target),flow=workflow.flow;let subject='save this HR change';
  if(flow==='scheduleAny'){
    const app=data.applicants.find(a=>a.id===form.get('applicant'));if(!app){B2B.toast('Select an applicant to schedule.');return}
    app.interview=`${form.get('date')} ${form.get('time')}`;app.status='Interview Scheduled';app.history.push({event:'Interview scheduled',date:HRUI.timestamp(),note:`${form.get('method')} with ${form.get('interviewer')}.`});subject=`schedule ${app.name}'s interview`;
  }else if(flow==='interview'){
    selected.interview=`${form.get('date')} ${form.get('time')}`;selected.status='Interview Scheduled';selected.history.push({event:'Interview scheduled',date:HRUI.timestamp(),note:`${form.get('method')} with ${form.get('interviewer')}.`});subject=`schedule ${selected.name}'s interview`;
  }else if(flow==='result'){
    const score=Number(form.get('score'));if(!Number.isFinite(score)||score<0||score>100){setError('Enter an interview score from 0 to 100.');return}const decision=form.get('decision');selected.status=decision;selected.history.push({event:'Interview result recorded',date:HRUI.timestamp(),note:`Score ${form.get('score')}. ${form.get('remarks')}`});if(decision==='Hired'&&!selected.employeeId)selected.employeeId=`EMP-${crypto.randomUUID()}`;subject=`record ${selected.name}'s interview result`;
  }else if(flow==='hire'){
    selected.status='Hired';selected.employeeId=selected.employeeId||`EMP-${crypto.randomUUID()}`;selected.history.push({event:'Hired',date:HRUI.timestamp(),note:form.get('remarks')});subject=`hire ${selected.name}`;
  }else if(flow==='reject'){
    selected.status='Rejected';selected.history.push({event:'Rejected',date:HRUI.timestamp(),note:form.get('remarks')});subject=`reject ${selected.name}`;
  }else if(flow==='addApplicant'){
    const name=form.get('name').trim();
    const applicant={id:`APP-${crypto.randomUUID().split('-')[0].toUpperCase()}`,name,position:form.get('position').trim(),branch:form.get('branch').trim(),date:form.get('date'),phone:form.get('phone').trim(),email:form.get('email').trim(),status:'New Applicant',documents:'Incomplete',interview:'—',batch:'—',certification:'Not Started',history:[{event:'Application received',date:HRUI.timestamp(),note:`Added by ${identityName()}.`}]};
    data.applicants.push(applicant);subject=`add ${name} as a new applicant`;
  }else if(flow==='editApplicant'){
    selected.name=form.get('name').trim();selected.position=form.get('position').trim();selected.branch=form.get('branch').trim();selected.date=form.get('date');selected.phone=form.get('phone').trim();selected.email=form.get('email').trim();
    selected.history.push({event:'Profile updated',date:HRUI.timestamp(),note:`Updated by ${identityName()}.`});subject=`update ${selected.name}'s profile`;
  }else if(flow==='withdraw'){
    selected.withdrawn=true;selected.history.push({event:'Withdrawn',date:HRUI.timestamp(),note:form.get('remarks')?.trim()||'Removed from the active HR register.'});subject=`withdraw ${selected.name}`;
  }else if(flow==='release'){
    const employee=data.applicants.find(a=>a.id===workflow.payload.id);if(!employee||employee.certification!=='Certified'||employee.deployed){setError('Release blocked: the employee must be certified and not already released.');return}
    employee.deployed=true;employee.history.push({event:'Released to branch',date:HRUI.timestamp(),note:form.get('remarks')});subject=`release ${employee.name} to ${employee.branch}`;
  }else if(flow==='assign'){
    const batch=data.batches.find(b=>b.id===form.get('batch')),ids=form.getAll('employees');if(!ids.length){B2B.toast('Select at least one employee.');return}if(!batch||batch.assigned+ids.length>batch.capacity){B2B.toast('Assignment blocked: selected batch does not have enough capacity.');return}
    if(ids.some(id=>{const applicant=data.applicants.find(a=>a.id===id);return !applicant?.employeeId||applicant.batch!=='—'})){setError('Select only hired employees without an existing batch assignment.');return}
    ids.forEach(id=>{const a=data.applicants.find(x=>x.id===id);a.batch=batch.id;a.status='Assigned to Training';a.certification='In Training';a.attendance=0;a.history.push({event:'Assigned to training',date:HRUI.timestamp(),note:`${batch.id}, ${batch.start}–${batch.end}.`})});batch.assigned+=ids.length;if(batch.assigned===batch.capacity)batch.status='Full';subject=`assign ${ids.length} employee(s) to ${batch.id}`;
  }else if(flow==='create'){
    if(form.get('end')<form.get('start')){B2B.toast('End date must be on or after the start date.');return}
    const name=form.get('name');data.batches.push({id:`TRN-${crypto.randomUUID()}`,name,trainer:form.get('trainer'),location:form.get('location'),start:form.get('start'),end:form.get('end'),capacity:Number(form.get('capacity')),assigned:0,status:'Upcoming'});subject=`create the ${name} training batch`;
  }else if(flow==='editBatch'){
    const batch=data.batches.find(b=>b.id===workflow.batchId),capacity=Number(form.get('capacity'));if(!batch)return;if(form.get('end')<form.get('start')){setError('End date must be on or after the start date.');return}if(capacity<batch.assigned){B2B.toast(`Capacity cannot be lower than ${batch.assigned}.`);return}
    Object.assign(batch,{name:form.get('name'),trainer:form.get('trainer'),location:form.get('location'),start:form.get('start'),end:form.get('end'),capacity});batch.status=batch.assigned>=capacity?'Full':batch.status==='Full'?'Upcoming':batch.status;subject=`update the ${batch.id} training batch`;
  }
  const committed=await persist(before,subject);
  // Withdrawn must persist to Firestore first (the generic commit() diff needs
  // it still present in data.applicants to write it), then disappear from the
  // active register immediately -- not just whenever the next snapshot arrives.
  if(committed&&flow==='withdraw'){
    const index=data.applicants.indexOf(selected);
    if(index>-1)data.applicants.splice(index,1);
    selected=null;
    render(activeSection);
  }
});
function closeComboLists(exceptField){
  document.querySelectorAll('.combo-field').forEach(field=>{
    if(field===exceptField)return;
    field.querySelector('.combo-options')?.setAttribute('hidden','');
    field.querySelector('.combo-toggle')?.setAttribute('aria-expanded','false');
  });
}
document.addEventListener('click',async e=>{
  const comboToggle=e.target.closest('.combo-toggle');
  if(comboToggle){
    const field=comboToggle.closest('.combo-field'),list=field.querySelector('.combo-options'),willOpen=list.hasAttribute('hidden');
    closeComboLists(field);
    if(willOpen){list.removeAttribute('hidden');comboToggle.setAttribute('aria-expanded','true')}
    else{list.setAttribute('hidden','');comboToggle.setAttribute('aria-expanded','false')}
    return;
  }
  const comboOption=e.target.closest('.combo-option');
  if(comboOption){
    const field=comboOption.closest('.combo-field'),input=field.querySelector('input');
    input.value=comboOption.textContent;
    closeComboLists(null);
    input.focus();
    return;
  }
  closeComboLists(null);
  if(saving)return;
  const view=e.target.closest('.applicant-view');if(view)applicantDetail(view.dataset.id);
  const documentButton=e.target.closest('.view-document');if(documentButton)openWorkflow('document','',{name:documentButton.dataset.document,status:documentButton.dataset.status});
  const w=e.target.closest('.workflow');if(w&&!w.disabled)openWorkflow(w.dataset.flow);
  const scheduleAny=e.target.closest('.schedule-interview-btn');if(scheduleAny){selected=null;openWorkflow('scheduleAny')}
  const addApplicant=e.target.closest('.add-applicant-btn');if(addApplicant&&!addApplicant.disabled){selected=null;openWorkflow('addApplicant')}
  const viewBatch=e.target.closest('.view-batch');if(viewBatch)openWorkflow('viewBatch',viewBatch.dataset.batch);
  const assign=e.target.closest('.assign-batch');if(assign&&!assign.disabled){selected=data.applicants.find(a=>!a._sample&&a.employeeId&&a.batch==='—')||null;openWorkflow('assign',assign.dataset.batch)}
  if(e.target.closest('.create-batch')){selected=null;openWorkflow('create')}
  const edit=e.target.closest('.edit-batch');if(edit)openWorkflow('editBatch',edit.dataset.batch);
  const release=e.target.closest('.release-employee');if(release){const a=data.applicants.find(x=>x.id===release.dataset.id);if(!a||a._sample||a.certification!=='Certified'){B2B.toast('Deployment blocked: employee is not certified.');return}if(a.deployed){B2B.toast(`${escapeHtml(a.name)} has already been released.`);return}if(!window.hrBackend?.ready){B2B.toast('Still loading HR records.');return}openWorkflow('release','',{id:a.id})}
  const jump=e.target.closest('[data-jump]');if(jump)document.querySelector(`.nav-item[data-section="${jump.dataset.jump}"]`)?.click();
  if(e.target.closest('.save-settings')){try{await window.hrBackend.saveSettings();B2B.toast('Settings saved to Firestore.')}catch(error){B2B.toast(window.hrBackend.describeError(error,'save settings'),'error')}}
});
document.addEventListener('input',e=>{if(e.target.matches('#appSearch,#statusFilter,#positionFilter,#branchFilter,#certFilter'))filterApplicants()});document.addEventListener('change',e=>{if(e.target.matches('#statusFilter,#positionFilter,#branchFilter,#certFilter'))filterApplicants()});document.getElementById('globalSearch').addEventListener('input',filterApplicants);B2B.bindModal('applicantModal');B2B.bindModal('workflowModal');B2B.initShell({onNavigate:render});render('overview');
})();
