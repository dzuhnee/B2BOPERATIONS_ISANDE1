const sidebar = document.getElementById('sidebar');
const modal = document.getElementById('reviewModal');
const modalTitle = document.getElementById('modalTitle');
const modalDescription = document.getElementById('modalDescription');
const note = document.getElementById('trainerNote');
const toast = document.getElementById('toast');
const pageContent = document.querySelector('.page-content');
const overviewHTML = pageContent.innerHTML;

// Tracks what the review modal is currently being used for, since it is reused
// across "Assess", "Add Batch Note", "New Assessment", "Assign Coaching", "Certify", and Sessions.
let modalMode = null;
let modalContext = {};

// Live Firestore-backed state. Replaced wholesale on every backend snapshot
// (see the DOMContentLoaded handler at the bottom) -- nothing here is demo data.
let latestTrainingBatches = [];
let latestTrainingSessions = [];
let latestTrainingAssessments = [];
let latestTrainingCertifications = [];
let latestTrainingCoaching = [];
let latestTrainingActivities = [];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function formatLocalDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function initIcons() {
  if (window.lucide) lucide.createIcons();
}

/* ---------- Training lifecycle (single source of truth for Overview + Certifications) ----------
   Joins trainingAssessments with trainingCertifications/trainingCoaching so both sections
   render the exact same derived state through the exact same action buttons. */
function buildTrainingLifecycle() {
  const certByEmployee = new Map(latestTrainingCertifications.map(c => [c.employeeId, c]));
  const coachingByEmployee = new Map(latestTrainingCoaching.map(c => [c.employeeId || c.traineeName, c]));

  return latestTrainingAssessments.map(a => {
    const scored = a.score !== null && a.score !== undefined && a.status === 'Completed';

    if (!scored) {
      return { ...a, lifecycle: 'pending' };
    }

    if (a.score >= 80) {
      const certification = certByEmployee.get(a.employeeId);
      return certification
        ? { ...a, lifecycle: 'certified', certification }
        : { ...a, lifecycle: 'for-certification' };
    }

    const coaching = coachingByEmployee.get(a.employeeId || a.traineeName);
    return coaching
      ? { ...a, lifecycle: 'coaching-in-progress', coaching }
      : { ...a, lifecycle: 'needs-coaching' };
  });
}

// Renders the one action-button shape each lifecycle state maps to, shared verbatim
// between the Overview "Trainees Requiring Action" table and the Certifications tab.
function lifecycleActionButton(item) {
  const scoreLabel = item.score != null ? `${item.score}%` : '';

  switch (item.lifecycle) {
    case 'pending':
      return `<button class="review-btn" data-trainee="${escapeHtml(item.traineeName)}" data-assessment-id="${escapeHtml(item.id)}" data-employee-id="${escapeHtml(item.employeeId || '')}" data-batch-name="${escapeHtml(item.batchName || '')}" data-training-type="${escapeHtml(item.trainingType || '')}" data-crew-role="${escapeHtml(item.crewRole || '')}">Assess</button>`;

    case 'needs-coaching':
      return `<button class="review-btn coach-btn" data-name="${escapeHtml(item.traineeName)}" data-employee-id="${escapeHtml(item.employeeId || '')}" data-batch="${escapeHtml(item.batchName || '')}" data-assessment-id="${escapeHtml(item.id)}">Assign Coaching</button>`;

    case 'for-certification':
      return `<button class="review-btn certify-btn" data-name="${escapeHtml(item.traineeName)}" data-employee-id="${escapeHtml(item.employeeId || '')}" data-batch="${escapeHtml(item.batchName || '')}" data-score="${escapeHtml(scoreLabel)}" data-role="${escapeHtml(item.crewRole || '')}" data-assessment-id="${escapeHtml(item.id)}">Certify</button>`;

    case 'certified': {
      const certScore = item.certification?.assessmentScore != null ? `${item.certification.assessmentScore}%` : scoreLabel;
      return `<button class="review-btn cert-download-btn" data-name="${escapeHtml(item.traineeName)}" data-batch="${escapeHtml(item.batchName || '')}" data-score="${escapeHtml(certScore)}" data-role="${escapeHtml(item.crewRole || '')}">Download Certificate</button>`;
    }

    case 'coaching-in-progress': {
      const due = item.coaching?.dueDate ? ` · due ${formatLocalDate(item.coaching.dueDate)}` : '';
      return `<span class="muted-note">Coaching in progress${due}</span>`;
    }

    default:
      return '';
  }
}

function lifecycleStatusBadge(item) {
  switch (item.lifecycle) {
    case 'for-certification': return '<span class="table-status investigating cert-status">For Certification</span>';
    case 'certified': return '<span class="table-status monitoring cert-status">Certified</span>';
    case 'needs-coaching': return '<span class="table-status action cert-status">Reassessment Required</span>';
    case 'coaching-in-progress': return '<span class="table-status action cert-status">Coaching In Progress</span>';
    default: return '<span class="table-status action cert-status">Pending</span>';
  }
}

/* ---------- Stat cards: always recomputed from live data, never bumped by hand ---------- */
function renderStatsGrid(container, cards) {
  if (!container) return;
  container.innerHTML = cards.map(card => `
    <article class="stat-card">
      <div class="stat-icon ${card.tone}"><i data-lucide="${card.icon}"></i></div>
      <div><span>${escapeHtml(card.label)}</span><strong>${card.value}</strong><small>${card.captionHtml || ''}</small></div>
    </article>`).join('');
  initIcons();
}

/* ---------- Modal open/close ---------- */

function showField(id, visible) {
  const field = document.getElementById(id);
  if (field) field.classList.toggle('visible', visible);
}

function openReview(title, description, saveLabel) {
  modalTitle.textContent = title;
  modal.classList.remove('session-modal-active');
  const modalEyebrow = document.getElementById('modalEyebrow');
  if (modalEyebrow) modalEyebrow.textContent = 'TRAINEE ASSESSMENT';
  if (modalDescription) {
    modalDescription.textContent = description || 'Review the trainee’s competency results and record any coaching or certification remarks.';
  }
  note.value = '';
  const saveBtn = document.getElementById('saveReview');
  if (saveBtn) {
    saveBtn.textContent = saveLabel || 'Save Assessment';
    saveBtn.disabled = false;
  }

  showField('modalBatchField', false);
  showField('modalNameField', false);
  showField('modalListField', false);
  showField('modalAssessmentField', false);

  const markAllBtn = document.getElementById('markAllPresentBtn');
  if (markAllBtn) markAllBtn.style.display = 'none';

  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  note.focus();
}

function closeReview() {
  modal.classList.remove('open');
  modal.classList.remove('session-modal-active');
  modal.setAttribute('aria-hidden', 'true');
  modalMode = null;
  modalContext = {};

  showField('modalBatchField', false);
  showField('modalNameField', false);
  showField('modalListField', false);
  showField('modalAssessmentField', false);
  note.placeholder = 'Enter assessment remarks or coaching instructions...';

  const saveBtn = document.getElementById('saveReview');
  if (saveBtn) {
    saveBtn.textContent = 'Save Assessment';
    saveBtn.disabled = false;
  }

  const attendanceSummary = document.getElementById('modalAttendanceSummary');
  if (attendanceSummary) attendanceSummary.textContent = '';

  const markAllBtn = document.getElementById('markAllPresentBtn');
  if (markAllBtn) markAllBtn.style.display = 'none';
}

// Minimal focus trap: keeps Tab/Shift+Tab cycling inside the modal while it's open.
modal.addEventListener('keydown', e => {
  if (e.key !== 'Tab' || !modal.classList.contains('open')) return;
  const focusables = Array.from(modal.querySelectorAll('button, input, select, textarea, [tabindex]'))
    .filter(el => !el.disabled && el.offsetParent !== null);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && modal.classList.contains('open')) closeReview();
});

/* ---------- Roster rendering (session attendance) ---------- */

function traineeInitials(name) {
  return String(name).split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
}

function renderRosterList(names, mode, absentees = []) {
  if (mode === 'expected') {
    return names.map(n => `
      <div class="session-roster-row expected">
        <span class="session-trainee-avatar">${escapeHtml(traineeInitials(n))}</span>
        <span class="session-trainee-name">${escapeHtml(n)}</span>
        <span class="att-tag expected">Expected</span>
      </div>`).join('');
  }

  const readOnly = mode === 'record';
  return names.map(n => {
    const isAbsent = absentees.includes(n);
    return `
      <label class="session-roster-row${readOnly ? ' read-only' : ''}">
        <input type="checkbox" class="attendance-check" data-name="${escapeHtml(n)}" ${isAbsent ? '' : 'checked'} ${readOnly ? 'disabled' : ''}>
        <span class="session-trainee-copy"><span class="session-trainee-avatar">${escapeHtml(traineeInitials(n))}</span><span class="session-trainee-name">${escapeHtml(n)}</span></span>
        <span class="att-tag ${isAbsent ? 'absent' : 'present'}">${isAbsent ? 'Absent' : 'Present'}</span>
      </label>`;
  }).join('');
}

function updateAttendanceSummary(mode, total) {
  const summary = document.getElementById('modalAttendanceSummary');
  if (!summary) return;
  if (mode === 'expected') {
    summary.textContent = `${total} expected`;
    return;
  }
  const present = document.querySelectorAll('#modalListContent .attendance-check:checked').length;
  summary.textContent = mode === 'record' ? `${present} of ${total} present` : `${present} of ${total} marked present`;
}

document.getElementById('markAllPresentBtn').addEventListener('click', () => {
  document.querySelectorAll('#modalListContent .attendance-check:not(:disabled)').forEach(cb => {
    cb.checked = true;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
  });
});

/* ---------- Modal openers ---------- */

function openBatchNoteModal() {
  const select = document.getElementById('modalBatchSelect');

  if (select) {
    select.innerHTML = latestTrainingBatches.map(batch =>
      `<option value="${escapeHtml(batch.id)}" data-name="${escapeHtml(batch.name)}">${escapeHtml(batch.name)}</option>`
    ).join('');
  }

  note.placeholder = 'Enter the note to add to this batch...';
  modalMode = 'batchnote';
  modalContext = {};

  openReview('Add Batch Note', 'Select a batch and add a note visible to trainers and store managers.', 'Save Note');
  document.getElementById('modalEyebrow').textContent = 'BATCH NOTE';
  showField('modalBatchField', true);
}

function openNewAssessmentModal() {
  const nameInput = document.getElementById('modalNameInput');
  if (nameInput) nameInput.value = '';

  note.placeholder = 'Add any notes for this new assessment (optional)...';
  modalMode = 'newassessment';
  modalContext = {};
  openReview('New Assessment', 'Enter the trainee’s name to create a new competency assessment.', 'Create Assessment');
  document.getElementById('modalEyebrow').textContent = 'NEW ASSESSMENT';

  showField('modalNameField', true);
  if (nameInput) setTimeout(() => nameInput.focus(), 0);
}

function openCoachingModal(context) {
  modalMode = 'coaching';
  modalContext = context;
  note.placeholder = 'Describe the coaching plan (what to review, timeline, follow-up)...';
  openReview(
    `Assign Coaching — ${context.name}`,
    `Record a coaching plan for ${context.name} (${context.batch}) before their next certification review.`,
    'Assign Coaching'
  );
  document.getElementById('modalEyebrow').textContent = 'COACHING ASSIGNMENT';
}

function openCertifyModal(context) {
  modalMode = 'certify';
  modalContext = context;
  note.placeholder = 'Add an optional certification remark...';
  openReview(
    `Certify ${context.name}`,
    `Confirm ${context.name} (${context.batch}) is ready for deployment. This generates a Certificate of Completion.`,
    'Certify & Download'
  );
  document.getElementById('modalEyebrow').textContent = 'CERTIFICATION';
}

function openSessionModal(sessionId) {
  const session = latestTrainingSessions.find(item => item.id === sessionId);

  if (!session) {
    showToast('That session could not be found. It may have just been updated — try again.');
    return;
  }

  const listField = document.getElementById('modalListField');
  const listLabel = document.getElementById('modalListLabel');
  const listContent = document.getElementById('modalListContent');
  const markAllBtn = document.getElementById('markAllPresentBtn');

  const hasAttendance = Array.isArray(session.attendance) && session.attendance.length > 0;
  const trainees = hasAttendance ? session.attendance.map(a => a.traineeName) : (session.roster || []);
  const absentees = hasAttendance ? session.attendance.filter(a => a.status === 'Absent').map(a => a.traineeName) : [];

  let title, desc, listLabelText, listMode, saveLabel;

  if (hasAttendance) {
    title = session.name;
    desc = `${session.batchName} • ${trainees.length} trainees`;
    listLabelText = 'Edit Attendance';
    listMode = 'edit';
    saveLabel = 'Update Attendance';
    note.placeholder = 'Add a follow-up remark about this session (optional)...';
  } else if (session.status === 'Scheduled') {
    title = session.name;
    desc = `${session.batchName} • mark today's attendance`;
    listLabelText = 'Mark Attendance';
    listMode = 'mark';
    saveLabel = 'Save Attendance';
    note.placeholder = 'Add session notes (optional)...';
  } else {
    title = session.name;
    desc = `${session.batchName} • ${trainees.length} trainees expected`;
    listLabelText = 'Expected Trainees';
    listMode = 'expected';
    saveLabel = 'Save Prep Notes';
    note.placeholder = 'Add preparation notes (optional)...';
  }

  if (listLabel) listLabel.textContent = listLabelText;

  if (listContent) {
    listContent.innerHTML = renderRosterList(trainees, listMode, absentees);
    updateAttendanceSummary(listMode, trainees.length);

    listContent.querySelectorAll('.attendance-check').forEach(cb => {
      cb.addEventListener('change', () => {
        const tag = cb.closest('label').querySelector('.att-tag');
        if (tag) {
          tag.textContent = cb.checked ? 'Present' : 'Absent';
          tag.classList.toggle('present', cb.checked);
          tag.classList.toggle('absent', !cb.checked);
        }
        updateAttendanceSummary(listMode, trainees.length);
      });
    });
  }

  if (markAllBtn) markAllBtn.style.display = listMode === 'mark' ? '' : 'none';

  modalMode = 'session';
  modalContext = { sessionId, sessionType: hasAttendance ? 'completed' : (session.status === 'Scheduled' ? 'scheduled' : 'upcoming'), sessionName: session.name, batchName: session.batchName };

  openReview(title, desc, saveLabel);

  if (session.trainerNotes) note.value = session.trainerNotes;

  modal.classList.add('session-modal-active');

  const modalEyebrow = document.getElementById('modalEyebrow');
  if (modalEyebrow) {
    modalEyebrow.textContent = hasAttendance
      ? 'SESSION ATTENDANCE'
      : session.status === 'Scheduled'
        ? 'OPEN TRAINING SESSION'
        : 'UPCOMING TRAINING SESSION';
  }

  showField('modalListField', true);
}

function showToast(message = 'Changes saved successfully.') {
  toast.querySelector('span').textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2600);
}

async function getStoreTrainerBackend() {
  if (!window.storeTrainerBackendReady) {
    throw new Error('Store Trainer backend is not available.');
  }
  await window.storeTrainerBackendReady;
  if (!window.storeTrainerBackend) {
    throw new Error('Store Trainer backend failed to initialize.');
  }
  return window.storeTrainerBackend;
}

function showBackendError(error, action) {
  console.error(`Failed to ${action}:`, error);
  const message = error.message || `Could not ${action}.`;
  showToast(`${message} Check your connection and try again — nothing was saved.`);
}

/* ---------- Assessments tab ---------- */

function renderAssessments() {
  const tbody = pageContent.querySelector('#assessmentsTableBody');
  if (!tbody) return;

  const assessments = latestTrainingAssessments;
  tbody.replaceChildren();

  if (!assessments.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 6;
    cell.textContent = 'No assessments have been created yet.';
    row.appendChild(cell);
    tbody.appendChild(row);
  }

  assessments
    .slice()
    .sort((a, b) => (a.traineeName || '').localeCompare(b.traineeName || ''))
    .forEach(item => {
      const row = document.createElement('tr');
      const score = Number.isFinite(Number(item.score)) ? Number(item.score) : null;
      const pending = item.status !== 'Completed' || score === null;
      const result = pending ? 'Not Assessed' : (item.result || (score >= 80 ? 'Passed' : 'Reassessment Required'));
      row.dataset.search = `${item.traineeName || ''} ${item.employeeId || ''} ${item.batchName || ''} ${item.trainingType || ''} ${result} ${score ?? ''}`.toLowerCase();

      const traineeCell = document.createElement('td');
      const name = document.createElement('strong');
      name.textContent = item.traineeName || 'Unnamed trainee';
      const meta = document.createElement('span');
      meta.textContent = [item.employeeId, item.crewRole].filter(Boolean).join(' • ') || 'Trainee';
      traineeCell.append(name, meta);

      const batchCell = document.createElement('td');
      batchCell.textContent = item.batchName || '—';
      const typeCell = document.createElement('td');
      typeCell.textContent = item.trainingType || '—';
      const scoreCell = document.createElement('td');
      scoreCell.textContent = score === null ? 'Pending' : `${score}%`;
      const resultCell = document.createElement('td');
      const status = document.createElement('span');
      status.className = `table-status ${pending ? 'action' : score >= 80 ? 'monitoring' : 'investigating'}`;
      status.textContent = result;
      resultCell.appendChild(status);
      const actionCell = document.createElement('td');
      const button = document.createElement('button');
      button.className = 'review-btn';
      button.dataset.trainee = item.traineeName || '';
      button.dataset.assessmentId = item.id || '';
      button.dataset.employeeId = item.employeeId || '';
      button.dataset.batchName = item.batchName || '';
      button.dataset.trainingType = item.trainingType || '';
      button.dataset.crewRole = item.crewRole || '';
      if (score !== null) button.dataset.score = String(score);
      button.textContent = pending ? 'Assess' : 'Review';
      actionCell.appendChild(button);

      row.append(traineeCell, batchCell, typeCell, scoreCell, resultCell, actionCell);
      tbody.appendChild(row);
    });

  const pendingCount = assessments.filter(item => item.status !== 'Completed' || item.score === null || item.score === undefined).length;
  const alert = pageContent.querySelector('#assessmentAlertCount');
  if (alert) alert.textContent = `${pendingCount} assessment${pendingCount === 1 ? '' : 's'} remain incomplete`;

  const badge = document.querySelector('.nav-item[data-section="assessments"] em');
  if (badge) badge.textContent = String(pendingCount);

  initIcons();
}

/* ---------- Batches tab ---------- */

function batchStatusClass(status) {
  if (status === 'Completed') return 'strong';
  if (status === 'Needs Attention') return 'attention';
  return 'good';
}

function renderBatches() {
  const assignedBatches = latestTrainingBatches.length;
  const activeBatches = latestTrainingBatches.filter(b => b.status === 'Ongoing' || b.status === 'In Progress').length;
  const needsAttention = latestTrainingBatches.filter(b => b.status === 'Needs Attention').length;

  pageContent.innerHTML = `
    <div class="welcome-row"><div><h1 tabindex="-1">Training Batches</h1><p>View the employee batches assigned to Michael Dela Cruz.</p></div><button class="primary-btn compact add-batch-note-btn">+ Add Batch Note</button></div>
    <div class="stats-grid" id="batchesStats"></div>
    <section class="panel"><div class="panel-heading"><div><h2>Assigned Training Batches</h2><p>Training schedule, trainee count, and completion progress</p></div></div><div class="table-wrap"><table><thead><tr><th>Training Batch</th><th>Branch</th><th>Trainees</th><th>Training Period</th><th>Progress</th><th>Status</th><th>Notes</th></tr></thead><tbody id="batchesTableBody">
      ${latestTrainingBatches.map(batch => {
        const notes = Array.isArray(batch.notes) ? batch.notes : [];
        const notesHtml = notes.length
          ? `<ul style="margin:0;padding-left:16px;font-size:13px;line-height:1.5;">${notes.map(n => `<li><b>${escapeHtml(formatLocalDate(n.createdAt) || 'Note')}:</b> ${escapeHtml(n.text || '')}</li>`).join('')}</ul>`
          : '—';
        return `<tr data-search="${escapeHtml(`${batch.name} ${batch.location} ${batch.traineeCount} trainees ${batch.status}`.toLowerCase())}" data-batch-id="${escapeHtml(batch.id)}"><td><strong>${escapeHtml(batch.name)}</strong><span>${escapeHtml(batch.id)}</span></td><td>${escapeHtml(batch.location || '—')}</td><td>${batch.traineeCount ?? '—'}</td><td>${escapeHtml(batch.periodLabel || '—')}</td><td>${batch.progress ?? 0}%</td><td><span class="status ${batchStatusClass(batch.status)}">${escapeHtml(batch.status || '—')}</span></td><td class="batch-notes" data-empty="${notes.length ? 'false' : 'true'}">${notesHtml}</td></tr>`;
      }).join('') || '<tr><td colspan="7">No training batches yet.</td></tr>'}
    </tbody></table></div></section>`;

  renderStatsGrid(document.getElementById('batchesStats'), [
    { label: 'Assigned Batches', value: assignedBatches, icon: 'users', tone: 'red', captionHtml: 'Across current store openings' },
    { label: 'Active Batches', value: activeBatches, icon: 'play-circle', tone: 'green', captionHtml: '<b class="positive">Currently</b> undergoing training' },
    { label: 'Needs Attention', value: needsAttention, icon: 'triangle-alert', tone: 'orange', captionHtml: needsAttention ? '<b class="negative">Below expected progress</b>' : 'None right now' }
  ]);

  initIcons();
}

/* ---------- Sessions tab ---------- */

function sessionAttendanceLabel(session) {
  if (Array.isArray(session.attendance) && session.attendance.length) {
    const present = session.attendance.filter(a => a.status === 'Present').length;
    return `${present}/${session.attendance.length} Present`;
  }
  return `${session.totalTrainees ?? (session.roster || []).length} Expected`;
}

function sessionStatusClass(status) {
  if (status === 'Completed') return 'monitoring';
  if (status === 'Scheduled') return 'investigating';
  return 'action';
}

function sessionButtonLabel(session) {
  if (Array.isArray(session.attendance) && session.attendance.length) return 'Edit Attendance';
  if (session.status === 'Scheduled') return 'Open Session';
  return 'View';
}

function renderSessions() {
  const sessionsToday = latestTrainingSessions.filter(s => /^today/i.test(s.scheduleLabel || '')).length;
  const completed = latestTrainingSessions.filter(s => Array.isArray(s.attendance) && s.attendance.length).length;
  const upcoming = latestTrainingSessions.filter(s => s.status === 'Upcoming').length;
  const absences = latestTrainingSessions.reduce((sum, s) => sum + (Array.isArray(s.attendance) ? s.attendance.filter(a => a.status === 'Absent').length : 0), 0);

  pageContent.innerHTML = `
    <div class="welcome-row"><div><h1 tabindex="-1">Training Sessions</h1><p>Manage scheduled sessions and record trainee attendance.</p></div><div class="date-control"><i data-lucide="calendar-days"></i><span>July 21, 2026</span></div></div>
    <div class="stats-grid" id="sessionsStats"></div>
    <section class="panel"><div class="panel-heading"><div><h2>Scheduled Training Sessions</h2><p>Open a session to record attendance and completion</p></div></div><div class="table-wrap"><table><thead><tr><th>Session</th><th>Batch</th><th>Schedule</th><th>Attendance</th><th>Status</th><th></th></tr></thead><tbody>
      ${latestTrainingSessions.map(session => `<tr data-search="${escapeHtml(`${session.name} ${session.batchName} ${session.scheduleLabel}`.toLowerCase())}"><td><strong>${escapeHtml(session.name)}</strong><span>${escapeHtml(session.id)}</span></td><td>${escapeHtml(session.batchName || '—')}</td><td>${escapeHtml(session.scheduleLabel || '—')}</td><td>${escapeHtml(sessionAttendanceLabel(session))}</td><td><span class="table-status ${sessionStatusClass(session.status)}">${escapeHtml((Array.isArray(session.attendance) && session.attendance.length) ? 'Completed' : session.status)}</span></td><td><button class="review-btn session-btn" data-session-id="${escapeHtml(session.id)}">${sessionButtonLabel(session)}</button></td></tr>`).join('') || '<tr><td colspan="6">No training sessions yet.</td></tr>'}
    </tbody></table></div></section>`;

  renderStatsGrid(document.getElementById('sessionsStats'), [
    { label: 'Sessions Today', value: sessionsToday, icon: 'calendar', tone: 'red', captionHtml: 'Scheduled for today' },
    { label: 'Completed', value: completed, icon: 'circle-check-big', tone: 'green', captionHtml: '<b class="positive">This training cycle</b>' },
    { label: 'Upcoming', value: upcoming, icon: 'clock-3', tone: 'yellow', captionHtml: 'Scheduled ahead' },
    { label: 'Absences', value: absences, icon: 'user-x', tone: 'orange', captionHtml: absences ? '<b class="negative">Require follow-up</b>' : 'None recorded' }
  ]);

  initIcons();
}

/* ---------- Certifications tab ---------- */

function renderCertifications() {
  const lifecycle = buildTrainingLifecycle().filter(item => item.lifecycle !== 'pending');
  const certified = lifecycle.filter(i => i.lifecycle === 'certified').length;
  const forCertification = lifecycle.filter(i => i.lifecycle === 'for-certification').length;
  const needsCoaching = lifecycle.filter(i => i.lifecycle === 'needs-coaching').length;
  const coachingInProgress = lifecycle.filter(i => i.lifecycle === 'coaching-in-progress').length;

  pageContent.innerHTML = `
    <div class="welcome-row"><div><h1 tabindex="-1">Certifications</h1><p>Confirm whether employees are certified or require retraining.</p></div></div>
    <div class="stats-grid" id="certificationsStats"></div>
    <section class="panel"><div class="panel-heading"><div><h2>Employee Certification Status</h2><p>Only certified employees may be deployed to active stores</p></div></div><div class="table-wrap"><table><thead><tr><th>Employee</th><th>Batch</th><th>Assessment Score</th><th>Certification Status</th><th>Deployment</th><th></th></tr></thead><tbody>
      ${lifecycle.map(item => {
        const deployment = item.lifecycle === 'certified' ? 'Ready for Deployment' : item.lifecycle === 'for-certification' ? 'Not Yet Eligible' : 'Not Eligible';
        return `<tr data-search="${escapeHtml(`${item.traineeName} ${item.batchName} ${item.lifecycle}`.toLowerCase())}"><td><strong>${escapeHtml(item.traineeName)}</strong><span>${escapeHtml(item.employeeId || '')} • ${escapeHtml(item.crewRole || '')}</span></td><td>${escapeHtml(item.batchName || '—')}</td><td>${item.score != null ? `${item.score}%` : '—'}</td><td>${lifecycleStatusBadge(item)}</td><td class="deployment-cell">${escapeHtml(deployment)}</td><td>${lifecycleActionButton(item)}</td></tr>`;
      }).join('') || '<tr><td colspan="6">No assessed trainees yet — scores appear here once assessments are submitted.</td></tr>'}
    </tbody></table></div></section>`;

  renderStatsGrid(document.getElementById('certificationsStats'), [
    { label: 'Coaching In Progress', value: coachingInProgress, icon: 'shield-alert', tone: 'red', captionHtml: 'Retraining underway' },
    { label: 'For Certification', value: forCertification, icon: 'clock-3', tone: 'yellow', captionHtml: 'Awaiting final decision' },
    { label: 'Requires Retraining', value: needsCoaching, icon: 'rotate-ccw', tone: 'orange', captionHtml: needsCoaching ? '<b class="negative">Additional coaching needed</b>' : 'None right now' },
    { label: 'Certified', value: certified, icon: 'badge-check', tone: 'green', captionHtml: '<b class="positive">Eligible</b> for deployment' }
  ]);

  initIcons();
}

/* ---------- Progress tab ---------- */

function renderProgress() {
  const lifecycle = buildTrainingLifecycle();
  const needsCoaching = lifecycle.filter(i => i.lifecycle === 'needs-coaching').length;
  const coachingInProgress = lifecycle.filter(i => i.lifecycle === 'coaching-in-progress').length;
  const forCertification = lifecycle.filter(i => i.lifecycle === 'for-certification').length;
  const certified = lifecycle.filter(i => i.lifecycle === 'certified').length;
  const certifiableTotal = certified + forCertification + needsCoaching + coachingInProgress;
  const certRate = certifiableTotal ? Math.round((certified / certifiableTotal) * 100) : 0;
  const overallCompletion = latestTrainingBatches.length
    ? Math.round(latestTrainingBatches.reduce((sum, b) => sum + (b.progress || 0), 0) / latestTrainingBatches.length)
    : 0;

  const ranked = latestTrainingBatches.slice().sort((a, b) => (b.progress || 0) - (a.progress || 0));

  const focusItems = [];
  const pendingCount = lifecycle.filter(i => i.lifecycle === 'pending').length;
  if (pendingCount) focusItems.push({ dot: 'red', icon: 'clipboard-alert', title: 'Complete pending assessments', desc: `${pendingCount} trainee${pendingCount === 1 ? '' : 's'} still need${pendingCount === 1 ? 's' : ''} competency evaluation.`, small: 'High priority' });
  if (needsCoaching) focusItems.push({ dot: 'yellow', icon: 'rotate-ccw', title: 'Coach trainees below standard', desc: `${needsCoaching} trainee${needsCoaching === 1 ? '' : 's'} scored below the 80% passing requirement.`, small: 'Due this week' });
  if (forCertification) focusItems.push({ dot: 'green', icon: 'badge-check', title: 'Review certification-ready trainees', desc: `${forCertification} trainee${forCertification === 1 ? '' : 's'} passed assessment and ${forCertification === 1 ? 'is' : 'are'} awaiting certification.`, small: 'Ready for review' });

  pageContent.innerHTML = `
    <div class="welcome-row"><div><h1 tabindex="-1">Training Progress</h1><p>Monitor completion rates, certification results, and coaching needs.</p></div><div class="date-control"><i data-lucide="calendar-range"></i><span>July 2026</span></div></div>
    <div class="stats-grid" id="progressStats"></div>
    <div class="dashboard-grid"><section class="panel"><div class="panel-heading"><div><h2>Batch Completion Ranking</h2><p>Current completion percentage by training batch</p></div></div><div class="branch-list">
      ${ranked.map((batch, index) => `<article class="branch-row"><div class="branch-rank">${index + 1}</div><div class="branch-name"><strong>${escapeHtml(batch.name)}</strong><span>${escapeHtml(batch.id)} • ${batch.traineeCount ?? 0} trainees</span></div><div class="score"><strong>${batch.progress ?? 0}%</strong><div><span style="width:${batch.progress ?? 0}%"></span></div></div><span class="status ${batchStatusClass(batch.status)}">${escapeHtml(batch.status || '—')}</span></article>`).join('') || '<p>No batches yet.</p>'}
    </div></section><section class="panel"><div class="panel-heading"><div><h2>Trainer Focus</h2><p>Recommended training priorities</p></div></div><div class="timeline">
      ${focusItems.map(item => `<div class="timeline-item"><span class="dot ${item.dot}"><i data-lucide="${item.icon}"></i></span><div><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.desc)}</p><small>${escapeHtml(item.small)}</small></div></div>`).join('') || '<p>No outstanding training priorities right now.</p>'}
    </div></section></div>`;

  renderStatsGrid(document.getElementById('progressStats'), [
    { label: 'Overall Completion', value: `${overallCompletion}%`, icon: 'trending-up', tone: 'red', captionHtml: 'Average across assigned batches' },
    { label: 'Certification Rate', value: `${certRate}%`, icon: 'badge-check', tone: 'green', captionHtml: `<b class="positive">${certified} certified</b> trainees` },
    { label: 'Coaching Needed', value: needsCoaching + coachingInProgress, icon: 'users', tone: 'orange', captionHtml: 'Across all batches' }
  ]);

  initIcons();
}

/* ---------- Settings tab ---------- */

function renderSettingsSection() {
  pageContent.innerHTML = `
    <div class="welcome-row"><div><h1 tabindex="-1">Settings</h1><p>Manage Michael Dela Cruz's Store Trainer dashboard preferences.</p></div></div>
    <div class="settings-grid"><section class="panel settings-card"><div class="panel-heading"><div><h2>Profile Information</h2><p>Displayed in training and certification reports</p></div></div><div class="settings-form"><label>Full Name</label><input value="Michael Dela Cruz"><label>Role</label><input value="Store Trainer" disabled><label>Email Address</label><input value="michael.delacruz@5joys.com"><button class="primary-btn compact save-settings">Save Changes</button></div></section><section class="panel settings-card"><div class="panel-heading"><div><h2>Notifications</h2><p>Select the training updates you want to receive</p></div></div><div class="settings-form toggles"><label><input type="checkbox" checked> Upcoming training session reminders</label><label><input type="checkbox" checked> Pending assessment alerts</label><label><input type="checkbox" checked> Certification deadline reminders</label><label><input type="checkbox"> Weekly training progress summary</label><button class="primary-btn compact save-settings">Update Preferences</button></div></section></div>`;

  initIcons();

  getStoreTrainerBackend()
    .then(backend => backend.loadTrainerSettings(pageContent))
    .catch(error => showBackendError(error, 'load saved settings'));
}

/* ---------- Overview ---------- */

function renderOverviewBatchList() {
  const container = document.getElementById('batchList');
  if (!container) return;
  const ranked = latestTrainingBatches.slice().sort((a, b) => (b.progress || 0) - (a.progress || 0));
  container.innerHTML = ranked.map((batch, index) => `
    <article class="branch-row" data-search="${escapeHtml(`${batch.name} ${batch.status} ${batch.progress}`.toLowerCase())}">
      <div class="branch-rank">${index + 1}</div>
      <div class="branch-name"><strong>${escapeHtml(batch.name)}</strong><span>${escapeHtml(batch.id)} • ${batch.traineeCount ?? 0} trainees</span></div>
      <div class="score"><strong>${batch.progress ?? 0}%</strong><div><span style="width:${batch.progress ?? 0}%"></span></div></div>
      <span class="status ${batchStatusClass(batch.status)}">${escapeHtml(batch.status || '—')}</span>
    </article>`).join('') || '<p>No training batches yet.</p>';
}

const ACTIVITY_ICONS = {
  'Batch note added': { dot: 'gray', icon: 'message-square' },
  'Session attendance recorded': { dot: 'green', icon: 'check' },
  'Session notes updated': { dot: 'gray', icon: 'calendar-check' },
  'Assessment created': { dot: 'yellow', icon: 'clipboard-list' },
  'Employee certified': { dot: 'green', icon: 'badge-check' },
  'Coaching assigned': { dot: 'red', icon: 'rotate-ccw' },
  'Trainer settings updated': { dot: 'gray', icon: 'settings' }
};

function renderOverviewActivity() {
  const container = document.getElementById('overviewActivity');
  if (!container) return;

  const items = latestTrainingActivities.slice(0, 4).map(item => {
    let { dot, icon } = ACTIVITY_ICONS[item.action] || { dot: 'gray', icon: 'activity' };
    if (item.action === 'Assessment submitted') {
      const failed = /Required/i.test(item.details || '');
      dot = failed ? 'yellow' : 'green';
      icon = failed ? 'rotate-ccw' : 'clipboard-check';
    }
    const when = item.createdAt ? formatWhenLocal(item.createdAt) : '';
    return `<div class="timeline-item"><span class="dot ${dot}"><i data-lucide="${icon}"></i></span><div><strong>${escapeHtml(item.action || 'Activity')}</strong><p>${escapeHtml(item.details || '')}</p><small>${escapeHtml(when)}</small></div></div>`;
  }).join('');

  container.innerHTML = items || '<p>No activity yet.</p>';
}

// trainingActivities records carry a real Firestore serverTimestamp() once written;
// seeded rows have none, so this renders no (rather than a misleading "Just now") timestamp for them.
function formatWhenLocal(value) {
  if (!value || typeof value.toDate !== 'function') return '';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(value.toDate());
}

function renderOverviewActionTable() {
  const tbody = document.getElementById('traineeTable');
  const alertTitle = document.getElementById('overviewAlertTitle');
  const alertBody = document.getElementById('overviewAlertBody');
  if (!tbody) return;

  const order = { pending: 0, 'needs-coaching': 1, 'for-certification': 2 };
  const actionable = buildTrainingLifecycle()
    .filter(item => item.lifecycle in order)
    .sort((a, b) => order[a.lifecycle] - order[b.lifecycle])
    .slice(0, 5);

  const requirementLabel = {
    pending: 'Competency Assessment',
    'needs-coaching': 'Coaching Required',
    'for-certification': 'Final Certification'
  };

  tbody.innerHTML = actionable.map(item => `
    <tr data-search="${escapeHtml(`${item.traineeName} ${item.batchName} ${item.lifecycle}`.toLowerCase())}">
      <td><strong>${escapeHtml(item.traineeName)}</strong><span>${escapeHtml(item.employeeId || '')} • ${escapeHtml(item.crewRole || '')}</span></td>
      <td>${escapeHtml(item.batchName || '—')}</td>
      <td>${requirementLabel[item.lifecycle]}</td>
      <td>${escapeHtml(formatLocalDate(item.createdAt) || '—')}</td>
      <td>${lifecycleStatusBadge(item)}</td>
      <td>${lifecycleActionButton(item)}</td>
    </tr>`).join('') || '<tr><td colspan="6">No trainees currently require action.</td></tr>';

  if (alertTitle && alertBody) {
    if (actionable.length) {
      alertTitle.textContent = `${actionable.length} trainee${actionable.length === 1 ? '' : 's'} require action`;
      alertBody.textContent = 'Complete their competency evaluations, coaching, or certification before deployment.';
    } else {
      alertTitle.textContent = 'All trainees are on track';
      alertBody.textContent = 'No pending assessments, coaching, or certifications right now.';
    }
  }

  initIcons();
}

function renderOverview() {
  pageContent.innerHTML = overviewHTML;

  const lifecycle = buildTrainingLifecycle();
  const assignedTrainees = latestTrainingBatches.reduce((sum, b) => sum + (b.traineeCount || 0), 0);
  const activeBatches = latestTrainingBatches.filter(b => b.status === 'Ongoing' || b.status === 'In Progress').length;
  const sessionsCompleted = latestTrainingSessions.filter(s => Array.isArray(s.attendance) && s.attendance.length).length;
  const sessionsUpcoming = latestTrainingSessions.filter(s => s.status === 'Upcoming' || s.status === 'Scheduled').length;
  const pendingCount = lifecycle.filter(i => i.lifecycle === 'pending').length;
  const certified = lifecycle.filter(i => i.lifecycle === 'certified').length;
  const certifiableTotal = lifecycle.filter(i => ['certified', 'for-certification', 'needs-coaching', 'coaching-in-progress'].includes(i.lifecycle)).length;
  const certRate = certifiableTotal ? Math.round((certified / certifiableTotal) * 100) : 0;

  renderStatsGrid(document.getElementById('overviewStats'), [
    { label: 'Assigned Trainees', value: assignedTrainees, icon: 'users', tone: 'red', captionHtml: `<b class="positive">${activeBatches} active batch${activeBatches === 1 ? '' : 'es'}</b> this month` },
    { label: 'Sessions Completed', value: `${sessionsCompleted}/${latestTrainingSessions.length}`, icon: 'calendar-check', tone: 'yellow', captionHtml: `${sessionsUpcoming} session${sessionsUpcoming === 1 ? '' : 's'} upcoming` },
    { label: 'Pending Assessments', value: pendingCount, icon: 'clipboard-list', tone: 'orange', captionHtml: pendingCount ? '<b class="negative">Due before deployment</b>' : 'All caught up' },
    { label: 'Certification Rate', value: `${certRate}%`, icon: 'badge-check', tone: 'green', captionHtml: `<b class="positive">${certified} certified</b> employees` }
  ]);

  renderOverviewBatchList();
  renderOverviewActivity();
  renderOverviewActionTable();
}

/* ---------- Certificate generation (jsPDF) ---------- */

let cachedLogoDataUrl;
function loadLogoDataUrl() {
  if (cachedLogoDataUrl !== undefined) return Promise.resolve(cachedLogoDataUrl);
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext('2d').drawImage(img, 0, 0);
        cachedLogoDataUrl = { url: canvas.toDataURL('image/png'), ratio: img.naturalHeight / img.naturalWidth };
      } catch (err) {
        cachedLogoDataUrl = null;
      }
      resolve(cachedLogoDataUrl);
    };
    img.onerror = () => {
      cachedLogoDataUrl = null;
      resolve(null);
    };
    img.src = 'images/b2b-logo.webp';
  });
}

async function generateCertificatePDF({ name, batch, score, role }) {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    showToast('Certificate library failed to load. Check your connection and try again.');
    return false;
  }

  try {
    const logo = await loadLogoDataUrl();
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const w = doc.internal.pageSize.getWidth();
    const h = doc.internal.pageSize.getHeight();

    doc.setFillColor(255, 250, 240);
    doc.rect(0, 0, w, h, 'F');

    doc.setDrawColor(196, 155, 33);
    doc.setLineWidth(4);
    doc.rect(24, 24, w - 48, h - 48);
    doc.setLineWidth(1);
    doc.setDrawColor(150, 110, 20);
    doc.rect(34, 34, w - 68, h - 68);

    let cursorY = 68;

    if (logo && logo.url) {
      const logoW = 62;
      const logoH = logoW * logo.ratio;
      doc.addImage(logo.url, 'PNG', w / 2 - logoW / 2, cursorY - logoH + 10, logoW, logoH);
      cursorY += 16;
    }

    doc.setFont('times', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(178, 34, 34);
    doc.text('BEE-TO-BEE OPERATIONS', w / 2, cursorY + 22, { align: 'center' });

    doc.setFont('times', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(90, 90, 90);
    doc.text('Employee Training & Certification Program', w / 2, cursorY + 40, { align: 'center' });

    doc.setFont('times', 'bold');
    doc.setFontSize(28);
    doc.setTextColor(30, 30, 30);
    doc.text('Certificate of Completion', w / 2, cursorY + 82, { align: 'center' });

    doc.setFont('times', 'italic');
    doc.setFontSize(14);
    doc.setTextColor(60, 60, 60);
    doc.text('This certifies that', w / 2, cursorY + 112, { align: 'center' });

    doc.setFont('times', 'bolditalic');
    doc.setFontSize(32);
    doc.setTextColor(178, 34, 34);
    doc.text(String(name || 'Employee'), w / 2, cursorY + 150, { align: 'center' });

    doc.setDrawColor(196, 155, 33);
    doc.setLineWidth(0.75);
    doc.line(w / 2 - 140, cursorY + 159, w / 2 + 140, cursorY + 159);

    doc.setFont('times', 'normal');
    doc.setFontSize(13);
    doc.setTextColor(40, 40, 40);
    doc.text(`has successfully completed the ${batch || 'assigned'} training program`, w / 2, cursorY + 184, { align: 'center' });
    doc.text(`with an assessment score of ${score || 'Passing'}, meeting all competency`, w / 2, cursorY + 202, { align: 'center' });
    doc.text(`requirements for deployment as ${role || 'Crew'}.`, w / 2, cursorY + 220, { align: 'center' });

    const dateStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    doc.setFontSize(10.5);
    doc.setTextColor(90, 90, 90);
    doc.text(`Issued on ${dateStr}`, w / 2, cursorY + 244, { align: 'center' });

    doc.setDrawColor(60, 60, 60);
    doc.setLineWidth(0.6);

    const leftX = w * 0.22;
    doc.line(leftX - 75, h - 88, leftX + 75, h - 88);
    doc.setFont('times', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(30, 30, 30);
    doc.text('Michael Dela Cruz', leftX, h - 74, { align: 'center' });
    doc.setFont('times', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(90, 90, 90);
    doc.text('Store Trainer', leftX, h - 61, { align: 'center' });

    const rightX = w * 0.78;
    doc.line(rightX - 75, h - 88, rightX + 75, h - 88);
    doc.setFont('times', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(30, 30, 30);
    doc.text('Operations Manager', rightX, h - 74, { align: 'center' });
    doc.setFont('times', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(90, 90, 90);
    doc.text('Bee-to-Bee Operations', rightX, h - 61, { align: 'center' });

    doc.save(`Certificate_${String(name || 'Employee').replace(/\s+/g, '_')}.pdf`);
    return true;
  } catch (err) {
    console.error('Certificate generation failed:', err);
    showToast('The certificate file could not be created. The certification itself was still saved — try "Download Certificate" again from the Certifications tab.');
    return false;
  }
}

/* ---------- Section router ---------- */

const SECTION_RENDERERS = {
  overview: renderOverview,
  batches: renderBatches,
  sessions: renderSessions,
  assessments: null, // assessments tab's static shell lives in HTML markup rendered below
  certifications: renderCertifications,
  progress: renderProgress,
  settings: renderSettingsSection
};

const ASSESSMENTS_SHELL = `
  <div class="welcome-row"><div><h1 tabindex="-1">Assessments</h1><p>Evaluate trainee performance using standardized criteria.</p></div><button class="primary-btn compact new-assessment-btn">+ New Assessment</button></div>
  <div class="alert-banner"><div class="alert-icon"><i data-lucide="clipboard-alert"></i></div><div><strong id="assessmentAlertCount">Loading…</strong><span>Complete the evaluations before final certification.</span></div></div>
  <section class="panel">
    <div class="panel-heading"><div><h2>Competency Assessment List</h2><p>Evaluate trainees based on their assigned training type.</p></div></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Trainee</th><th>Batch</th><th>Training Type</th><th>Training Score</th><th>Overall Result</th><th></th></tr></thead>
        <tbody id="assessmentsTableBody"><tr><td colspan="6">Loading saved assessments...</td></tr></tbody>
      </table>
    </div>
  </section>`;

function renderSection(section, { preserveScroll = false } = {}) {
  const target = section || 'overview';

  if (target === 'assessments') {
    pageContent.innerHTML = ASSESSMENTS_SHELL;
    renderAssessments();
  } else {
    (SECTION_RENDERERS[target] || renderOverview)();
  }

  pageContent.dataset.currentSection = target;
  initIcons();

  if (!preserveScroll) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const heading = pageContent.querySelector('h1[tabindex="-1"]');
    if (heading) heading.focus({ preventScroll: true });
  }
}

/* ---------- Shell wiring ---------- */

B2B.initShell({ onNavigate: renderSection });

document.addEventListener('click', e => {
  const opener = e.target.closest('[data-open-section]');
  if (opener) {
    const target = document.querySelector(`.nav-item[data-section="${opener.dataset.openSection}"]`);
    if (target) target.click();
    return;
  }

  // --- Certifications: certify (opens the confirmation modal; see saveReview's 'certify' case) ---
  const certifyBtn = e.target.closest('.certify-btn');
  if (certifyBtn) {
    const { name, employeeId, batch, score, role, assessmentId } = certifyBtn.dataset;
    openCertifyModal({ name, employeeId, batch, score: Number(String(score).replace('%', '')), role, assessmentId });
    return;
  }

  // --- Certifications: re-download certificate for an already-certified employee ---
  const downloadBtn = e.target.closest('.cert-download-btn');
  if (downloadBtn) {
    const { name, batch, score, role } = downloadBtn.dataset;
    generateCertificatePDF({ name, batch, score, role }).then(ok => {
      if (ok) showToast(`Certificate for ${name} downloaded.`);
    });
    return;
  }

  // --- Certifications: assign coaching to an employee who needs retraining ---
  const coachBtn = e.target.closest('.coach-btn');
  if (coachBtn) {
    const { name, employeeId, batch, assessmentId } = coachBtn.dataset;
    openCoachingModal({ name, employeeId, batch, assessmentId });
    return;
  }

  // --- Batches: add a note to a specific batch ---
  const addNoteBtn = e.target.closest('.add-batch-note-btn');
  if (addNoteBtn) {
    openBatchNoteModal();
    return;
  }

  // --- Assessments: create a new assessment entry ---
  const newAssessmentBtn = e.target.closest('.new-assessment-btn');
  if (newAssessmentBtn) {
    openNewAssessmentModal();
    return;
  }

  // --- Assessments/Overview/Certifications: assess a pending trainee (shared across all three) ---
  const trainee = e.target.closest('[data-trainee]');
  if (trainee) {
    const currentScore = Number(trainee.dataset.score);
    modalMode = 'assessment';
    modalContext = {
      name: trainee.dataset.trainee,
      assessmentId: trainee.dataset.assessmentId || '',
      employeeId: trainee.dataset.employeeId || '',
      batchName: trainee.dataset.batchName || '',
      trainingType: trainee.dataset.trainingType || '',
      crewRole: trainee.dataset.crewRole || ''
    };
    openReview(
      `${trainee.dataset.trainee} Assessment`,
      'Record the demonstrated competency score. The passing requirement is 80%.',
      'Save Assessment'
    );
    const scoreInput = document.getElementById('modalScoreInput');
    const saveBtn = document.getElementById('saveReview');
    const assessmentField = document.getElementById('modalAssessmentField');
    if (scoreInput) scoreInput.value = Number.isFinite(currentScore) ? currentScore : '';
    if (saveBtn) saveBtn.disabled = !scoreInput || scoreInput.value === '';
    if (assessmentField) assessmentField.classList.add('visible');
    const savedAssessment = latestTrainingAssessments.find(item => item.id === modalContext.assessmentId);
    if (savedAssessment?.remarks) note.value = savedAssessment.remarks;
    updateAssessmentPreview();
    return;
  }

  // --- Sessions: view attendance / open session / view upcoming session ---
  const sessionBtn = e.target.closest('.session-btn');
  if (sessionBtn) {
    openSessionModal(sessionBtn.dataset.sessionId);
    return;
  }

  // --- Settings: save profile/notification changes ---
  if (e.target.closest('.save-settings')) {
    getStoreTrainerBackend()
      .then(backend => backend.saveTrainerSettings(pageContent))
      .then(() => showToast('Settings updated successfully.'))
      .catch(error => showBackendError(error, 'save your settings'));
    return;
  }

  // --- Topbar: notification bell (notifications.js owns the real dropdown; this is the pre-swap fallback) ---
  if (e.target.closest('.notification-btn')) {
    showToast('You have 3 items requiring your attention.');
    return;
  }

  // --- Overview: "more options" on the activity panel ---
  if (e.target.closest('.activity-more-btn')) {
    showToast('No additional activity options right now.');
    return;
  }
});

document.getElementById('closeModal').addEventListener('click', closeReview);
document.getElementById('cancelModal').addEventListener('click', closeReview);

function updateAssessmentPreview() {
  const scoreInput = document.getElementById('modalScoreInput');
  const preview = document.getElementById('modalScorePreview');
  const saveBtn = document.getElementById('saveReview');
  if (!scoreInput || !preview) return;

  if (scoreInput.value === '') {
    preview.classList.remove('passed');
    preview.innerHTML = '<i data-lucide="clipboard-list"></i><span><strong>No score entered yet</strong><small>Enter a score from 0–100 to preview the result.</small></span>';
    if (saveBtn && modalMode === 'assessment') saveBtn.disabled = true;
    initIcons();
    return;
  }

  const score = Math.max(0, Math.min(100, Number(scoreInput.value) || 0));
  const passed = score >= 80;
  preview.classList.toggle('passed', passed);
  preview.innerHTML = `<i data-lucide="${passed ? 'circle-check' : 'rotate-ccw'}"></i><span><strong>${score}% — ${passed ? 'Passed' : 'Reassessment Required'}</strong><small>${passed ? 'Eligible to proceed to certification review.' : 'Scores below 80% cannot proceed to certification.'}</small></span>`;
  if (saveBtn && modalMode === 'assessment') saveBtn.disabled = false;
  initIcons();
}

document.getElementById('modalScoreInput').addEventListener('input', updateAssessmentPreview);

modal.addEventListener('click', event => {
  if (event.target === modal) closeReview();
});

document.getElementById('saveReview').addEventListener('click', async () => {
  const mode = modalMode;
  const context = modalContext;

  switch (mode) {
    case 'batchnote': {
      const select = document.getElementById('modalBatchSelect');
      const batchId = select?.value;
      const selectedOption = select?.selectedOptions[0];
      const batchName = selectedOption?.dataset.name;
      const noteText = note.value.trim();

      if (!batchId || !batchName || !noteText) {
        showToast('Select a batch and enter a note before saving.');
        return;
      }

      try {
        const backend = await getStoreTrainerBackend();
        await backend.addBatchNote(batchId, batchName, noteText);
        closeReview();
        showToast(`Note added to ${batchName}.`);
      } catch (error) {
        showBackendError(error, 'save the batch note');
      }
      break;
    }

    case 'session': {
      const { sessionId, sessionType, sessionName, batchName } = context;
      const session = latestTrainingSessions.find(item => item.id === sessionId);

      try {
        const backend = await getStoreTrainerBackend();
        const sessionNotes = note.value.trim();
        const checks = document.querySelectorAll('#modalListContent .attendance-check');
        const absentees = Array.from(checks).filter(cb => !cb.checked).map(cb => cb.dataset.name);
        const trainees = session?.attendance?.map(a => a.traineeName) || session?.roster || [];

        if (sessionType === 'scheduled' || sessionType === 'completed') {
          const result = await backend.saveAttendance({
            sessionId,
            sessionName,
            batchName,
            trainees,
            absentees,
            notes: sessionNotes
          });

          closeReview();
          showToast(
            sessionType === 'completed'
              ? `Attendance updated: ${result.presentCount}/${result.total} present for ${sessionName}.`
              : `Attendance saved: ${result.presentCount}/${result.total} present for ${sessionName}.`
          );
        } else {
          await backend.saveSessionNotes(sessionId, sessionName, sessionNotes);
          closeReview();
          showToast(`Preparation notes saved for ${sessionName}.`);
        }
      } catch (error) {
        showBackendError(error, 'save the training session');
      }
      break;
    }

    case 'coaching': {
      const plan = note.value.trim();
      if (!plan) {
        showToast('Describe the coaching plan before saving.');
        note.focus();
        return;
      }
      try {
        const backend = await getStoreTrainerBackend();
        await backend.assignCoaching({
          employeeId: context.employeeId,
          traineeName: context.name,
          batchName: context.batch,
          plan
        });
        closeReview();
        showToast(`Coaching plan assigned to ${context.name}. They'll stay off the certification list until it's completed.`);
      } catch (error) {
        showBackendError(error, 'assign this coaching plan');
      }
      break;
    }

    case 'certify': {
      try {
        const backend = await getStoreTrainerBackend();
        const data = await backend.certifyEmployee({
          employeeId: context.employeeId,
          traineeName: context.name,
          batchName: context.batch,
          score: context.score,
          crewRole: context.role
        });

        const ok = await generateCertificatePDF({ name: context.name, batch: context.batch, score: `${data.assessmentScore}%`, role: context.role });
        closeReview();
        showToast(ok
          ? `${context.name} certified. Their certificate downloaded — deployment is now unblocked.`
          : `${context.name} is certified, but the certificate file didn't download. Try "Download Certificate" from the Certifications tab.`);
      } catch (error) {
        showBackendError(error, 'certify this employee');
      }
      break;
    }

    case 'newassessment': {
      const nameInput = document.getElementById('modalNameInput');
      const traineeName = nameInput ? nameInput.value.trim() : '';

      if (!traineeName) {
        showToast('Enter a trainee name before creating the assessment.');
        if (nameInput) nameInput.focus();
        return;
      }

      try {
        const backend = await getStoreTrainerBackend();
        await backend.createAssessment({ traineeName, notes: note.value.trim() });
        closeReview();
        showToast(`Assessment created for ${traineeName}.`);
      } catch (error) {
        showBackendError(error, 'create the assessment');
      }
      break;
    }

    case 'assessment': {
      const scoreInput = document.getElementById('modalScoreInput');
      const rawScore = scoreInput?.value;
      if (rawScore === '' || rawScore === null || rawScore === undefined || !Number.isFinite(Number(rawScore)) || Number(rawScore) < 0 || Number(rawScore) > 100) {
        showToast('Enter a valid score from 0 to 100.');
        scoreInput?.focus();
        return;
      }

      const score = Number(rawScore);
      try {
        const backend = await getStoreTrainerBackend();
        if (!context.assessmentId) {
          closeReview();
          showToast('This record could not be found. Refresh the page and try again.');
          break;
        }

        const saved = await backend.saveAssessment({
          assessmentId: context.assessmentId,
          traineeName: context.name,
          employeeId: context.employeeId,
          batchName: context.batchName,
          trainingType: context.trainingType,
          score,
          remarks: note.value.trim()
        });

        closeReview();
        showToast(`${context.name} recorded at ${saved.score}% — ${saved.result}.`);
      } catch (error) {
        showBackendError(error, 'save the assessment');
      }
      break;
    }

    default:
      closeReview();
      showToast('Changes saved successfully.');
      break;
  }
});

document.getElementById('globalSearch').addEventListener('input', event => {
  const query = event.target.value.trim().toLowerCase();
  document.querySelectorAll('[data-search]').forEach(item =>
    item.classList.toggle('hidden-by-search', query && !item.dataset.search.toLowerCase().includes(query))
  );
});

initIcons();

document.addEventListener('DOMContentLoaded', () => {
  getStoreTrainerBackend()
    .then(backend => {
      backend.onData(data => {
        latestTrainingBatches = data.batches || [];
        latestTrainingSessions = data.sessions || [];
        latestTrainingAssessments = data.assessments || [];
        latestTrainingCertifications = data.certifications || [];
        latestTrainingCoaching = data.coaching || [];
        latestTrainingActivities = data.activities || [];

        renderSection(pageContent.dataset.currentSection || 'overview', { preserveScroll: true });
      });
    })
    .catch(error => {
      showBackendError(error, 'load saved training records');
    });
});
