/** Shared HR display/report helpers. No changes to persisted records. */
window.HRUI = (() => {
    const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
    const today = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Manila', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
    const timestamp = () => new Intl.DateTimeFormat('en-PH', {timeZone:'Asia/Manila', dateStyle:'medium', timeStyle:'short'}).format(new Date());
    const normalizeApplicant = a => ({...a, name:a.name || 'Unnamed applicant', position:a.position || 'Not provided', branch:a.branch || 'Not assigned', date:a.date || '', status:a.status || 'New Applicant', documents:a.documents || 'Not provided', interview:a.interview || '—', batch:a.batch || '—', certification:a.certification || 'Not Started', history:Array.isArray(a.history) ? a.history : []});
    const isDemo = (record, type) => {
        const fixture = window.hrDemoFixtures?.[type]?.find(item => item.id === record.id);
        // Only unchanged bundled fixtures match. Edited records remain visible.
        return Boolean(fixture && Object.keys(fixture).every(key => JSON.stringify(record[key]) === JSON.stringify(fixture[key])));
    };
    const attentionReason = a => {
        if (a.status === 'Rejected') return '';
        if (a.certification === 'Retraining Required') return 'Retraining is required before this employee can be released to a branch.';
        if (['Incomplete', 'Needs Clarification'].includes(a.documents)) return 'Review the applicant’s document status and follow up on missing requirements.';
        if (['Interview Completed', 'For Further Review'].includes(a.status)) return 'Review the interview assessment and record the next recruitment decision.';
        if (a.employeeId && a.batch === '—' && a.certification !== 'Certified') return 'Assign this employee to an available training batch before deployment.';
        return '';
    };
    const reportModel = (applicants, {type='recruitment', from='', to=''} = {}) => {
        if (from && to && from > to) throw new Error('Period to must be on or after Period from.');
        const records = applicants.filter(a => (!from || a.date >= from) && (!to || (a.date && a.date <= to)) && (type !== 'training' || a.employeeId));
        const training = type === 'training';
        return {
            records,
            title:training ? 'Training and Deployment Readiness Summary Report' : 'Recruitment and Hiring Summary Report',
            prefix:training ? 'TDR' : 'RHR',
            columns:training ? ['Applicant ID', 'Employee ID', 'Employee', 'Position', 'Branch', 'Applied', 'Training Batch', 'Attendance %', 'Certification', 'Deployment'] : ['Applicant ID', 'Applicant', 'Position', 'Branch', 'Applied', 'Recruitment Status', 'Documents', 'Interview', 'Employee ID'],
            rows:records.map(a => training ? [a.id,a.employeeId,a.name,a.position,a.branch,a.date,a.batch,a.attendance ?? null,a.certification,a.deployed?'Released to Branch':a.certification==='Certified'?'Ready for Deployment':'Blocked from Deployment'] : [a.id,a.name,a.position,a.branch,a.date,a.status,a.documents,a.interview,a.employeeId]),
            summary:[['Applications in period', records.length], ['Employee records', records.filter(a=>a.employeeId).length], ['Certified employees', records.filter(a=>a.employeeId && a.certification==='Certified').length], ['Released to branch', records.filter(a=>a.deployed).length]]
        };
    };
    const csvCell = value => {
        let text = String(value ?? 'Not provided');
        if (typeof value !== 'number' && /^[\s]*[=+@\-]/.test(text)) text = "'" + text;
        return '"' + text.replace(/"/g,'""') + '"';
    };
    return {escape, today, timestamp, normalizeApplicant, isDemo, attentionReason, reportModel, csvCell};
})();
