/* Store Trainer report model: shared by CSV, preview and PDF. */
window.TrainerReports = (() => {
  const missing = 'Not available';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function day(value) {
    if (!value) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const date = value.toDate ? value.toDate() : new Date(value);
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
  }
  const csvCell = value => '"' + String(typeof value === 'string' && /^[\s]*[=+@-]/.test(value) ? "'" + value : value ?? missing).replace(/"/g,'""') + '"';
  function model(data, {type='attendance',from='',to=''} = {}) {
    if (from && to && from > to) throw new Error('Period to must be on or after Period from.');
    const certification = type === 'certification';
    const title = certification ? 'Certification & Retraining' : 'Training Attendance & Assessment';
    const basis = certification ? 'certifiedAt for certifications; assignedAt for retraining' : 'sessionDate for sessions; assessedAt for assessments';
    const rows = []; let undated = 0;
    function add(record, value, row) {
      const date = day(value);
      if (!date) { undated++; if (from || to) return; }
      if (date && ((from && date < from) || (to && date > to))) return;
      rows.push([record.id || missing, ...row, date || missing]);
    }
    if (!certification) {
      (data.sessions || []).forEach(s => {
        // Human labels such as “Today” are not date evidence.
        const attendance = Array.isArray(s.attendance) ? s.attendance : [];
        const names = [...new Set([...(s.roster || []), ...attendance.map(a=>a.traineeName)])];
        (names.length ? names : [missing]).forEach(name => {
          const matches = attendance.filter(a=>a.traineeName===name);
          const status = matches.length === 1 && ['Present','Absent'].includes(matches[0].status) ? matches[0].status : missing;
          add(s,s.sessionDate,['Session',name,s.batchName || missing,s.name || missing,status,missing]);
        });
      });
      (data.assessments || []).forEach(a => add(a,a.assessedAt,['Assessment',a.traineeName || missing,a.batchName || missing,a.trainingType || missing,a.status || missing,a.score != null && a.score !== '' && Number.isFinite(Number(a.score)) ? Number(a.score) : missing]));
    } else {
      (data.certifications || []).forEach(c=>add(c,c.certifiedAt,['Certification',c.traineeName || missing,c.batchName || missing,c.certificationStatus || missing,c.assessmentScore ?? missing,c.certifiedBy || missing]));
      (data.coaching || []).forEach(c=>add(c,c.assignedAt,['Retraining',c.traineeName || missing,c.batchName || missing,c.status || missing,missing,c.assignedBy || missing]));
    }
    const headers = certification ? ['Record ID','Type','Trainee','Batch','Status','Score','Responsible user','Event date (Manila)'] : ['Record ID','Type','Trainee','Batch','Session / training type','Attendance / status','Score','Event date (Manila)'];
    const summary = certification ? `Certifications: ${rows.filter(r=>r[1]==='Certification').length}; Retraining assignments: ${rows.filter(r=>r[1]==='Retraining').length}` : `Attendance entries: ${rows.filter(r=>r[1]==='Session').length}; Present: ${rows.filter(r=>r[5]==='Present').length}; Absent: ${rows.filter(r=>r[5]==='Absent').length}; Assessments: ${rows.filter(r=>r[1]==='Assessment').length}; Recorded scores: ${rows.filter(r=>r[1]==='Assessment' && typeof r[6]==='number').length}`;
    return {title,basis,headers,rows,summary,undated,period:`${from || 'Open start'} to ${to || 'Open end'} (inclusive)`,scope:'All records readable by the authenticated Store Trainer in the six training collections. No employee assignment restriction is inferred. Unchanged known fixtures excluded. Missing dates are excluded when a period boundary is selected.'};
  }
  return {model,day,csvCell,escape};
})();
