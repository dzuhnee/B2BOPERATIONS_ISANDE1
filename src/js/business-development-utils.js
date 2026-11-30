/* Business Development only: data provenance, period filtering and safe exports. */
(() => {
    const escape = value => String(value ?? 'Not available').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const csvCell = value => {
        let text = String(value ?? 'Not available');
        if (typeof value !== 'number' && /^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = "'" + text;
        return '"' + text.replace(/"/g, '""') + '"';
    };
    const day = value => {
        if (!value) return '';
        if(typeof value === 'string'){
            const iso=value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
            const legacy=value.match(/^([A-Za-z]+) (\d{1,2}),? (\d{4})$/);
            if(iso || legacy){
                const months=['january','february','march','april','may','june','july','august','september','october','november','december'];
                const year=Number(iso ? iso[1] : legacy[3]),month=iso ? Number(iso[2])-1 : months.indexOf(legacy[1].toLowerCase()),date=Number(iso ? iso[3] : legacy[2]);
                const parsed=new Date(Date.UTC(year,month,date));
                if(month<0 || parsed.getUTCFullYear()!==year || parsed.getUTCMonth()!==month || parsed.getUTCDate()!==date)return '';
                return `${year}-${String(month+1).padStart(2,'0')}-${String(date).padStart(2,'0')}`;
            }
        }
        const date = value?.toDate ? value.toDate() : new Date(value);
        if (!Number.isFinite(date.getTime())) return '';
        // Date-only legacy submissions are calendar dates, not UTC instants.
        return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
    };
    const submissionDay = record => day(record.submittedAt || record.submittedDate);
    const same = (a,b) => {
        if (a === b) return true;
        if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
        const keys = Object.keys(a).sort(), other = Object.keys(b).sort();
        return keys.join('|') === other.join('|') && keys.every(key => same(a[key],b[key]));
    };
    const isFixture = (record, fixtures, evidenceIds = new Set()) => {
        if (evidenceIds.has(record.id) || record.createdBy || record.updatedBy || record.submittedAt || record.documentCount) return false;
        const fixture = fixtures.find(item => item.id === record.id);
        if (!fixture) return false;
        const source = {...record};
        delete source.order; // Only metadata added by the old seeder.
        return same(source,fixture);
    };
    const attention = records => records.flatMap(record => {
        const reasons = [];
        if (Object.values(record.workflowStatus || {}).some(s => /revision requested/i.test(s))) reasons.push('A department requested revisions. Review the recorded workflow and evidence.');
        if (Array.isArray(record.incompleteRequirements) && record.incompleteRequirements.length) reasons.push('Incomplete requirements: ' + record.incompleteRequirements.join(', '));
        if (record.status === 'Needs Validation' || record.aiAnalysis?.evaluated === false) reasons.push('Site validation is incomplete.');
        // Stalled means an explicitly pending application with no recorded update for 30 calendar days.
        const last = [submissionDay(record),...['updatedAt','legalUpdatedAt','engineeringUpdatedAt','financeUpdatedAt','operationsUpdatedAt'].map(key=>day(record[key]))].filter(Boolean).sort().at(-1);
        if (/pending|under review/i.test(record.status || '') && last && (Date.now()-new Date(last+'T00:00:00+08:00').getTime())/86400000 >= 30) reasons.push('Pending for at least 30 days since the last recorded update; confirm progress.');
        return reasons.length ? [{record,reasons,status:reasons.some(r=>r.startsWith('A department'))?'Revision Requested':'Needs Attention'}] : [];
    });
    const reportModel = (records, {type='register',from='',to=''} = {}) => {
        if (from && to && from > to) throw new Error('Period to must be on or after Period from.');
        const selected = records.filter(r => { const d = submissionDay(r); return (!from && !to) || (d && (!from || d >= from) && (!to || d <= to)); });
        const progress = type === 'progress';
        const columns = progress ? ['Application ID','Site name','Submitted date','Application status','Legal','Engineering','Finance','Operations'] : ['Application ID','Site name','Street / selected address','Municipality / City','Province / Region','Latitude','Longitude','Submitted date','Submitted by','Status','Attached documents'];
        const rows = selected.map(r => progress ? [r.id,r.siteName || r.location,submissionDay(r) || null,r.status,...['legal','engineering','finance','operations'].map(d=>r.workflowStatus?.[d])] : [r.id,r.siteName || r.location,r.formattedAddress || r.location,r.municipality,r.province,r.latitude,r.longitude,submissionDay(r) || null,r.submittedBy,r.status,r.documentCount]);
        return {title:progress?'Site Evaluation & Approval Progress':'Site Application Register',columns,rows,records:selected,period:`${from || 'All dates'} to ${to || 'All dates'}`,missingDates:records.filter(r=>!submissionDay(r)).length,summary:[['Applications',selected.length],['Application status Approved',selected.filter(r=>r.status==='Approved').length],['Revision requests',selected.filter(r=>Object.values(r.workflowStatus || {}).includes('Revision Requested')).length],['Attached documents',selected.every(r=>Number.isInteger(r.documentCount))?selected.reduce((n,r)=>n+r.documentCount,0):'Not available'],['Verified sites / opened stores','Not available']]};
    };
    window.BDUI = {escape,csvCell,day,submissionDay,isFixture,attention,reportModel};
})();
