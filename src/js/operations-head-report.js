/* Operations exports use the same immutable snapshot for CSV and print. */
window.OperationsReports = (() => {
    const escape = value => String(value ?? 'Not available').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const cell = value => {
        let text = String(value ?? 'Not available');
        if (/^[\s\u0000-\u001f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
        return '"' + text.replace(/"/g, '""') + '"';
    };
    const unresolved = p => (window.departmentRole?.config.requirements || []).filter(r => !['Satisfied','Not Applicable'].includes(p.checklists?.Operations?.[r]));
    const readiness = p => p.status === 'Approved' && !unresolved(p).length ? 'Operations requirements resolved; launch readiness not established' : p.status === 'Rejected' ? 'Operations rejected' : 'Operations requirements unresolved';
    const render = () => `<div class="welcome-row"><div><h1>Operations reports</h1><p>Recorded reviews and operational requirements for loaded proposals.</p></div></div>
      <section class="panel"><div class="panel-heading"><div><h2>Operational review exports</h2><p>Scope: proposals returned by the existing authorized Operations data source. No per-user assignment field is connected.</p></div></div>
      <div class="operations-report-filters"><label>Report type<select id="operationsReportType"><option value="register">Operational Review Register</option><option value="readiness">Expansion Readiness Summary</option></select></label><label>Period from<input id="operationsReportFrom" type="date"></label><label>Period to<input id="operationsReportTo" type="date"></label></div>
      <p class="operations-report-note">Period uses proposal submitted date (submittedDate, falling back to createdAt), in Asia/Manila. Both dates are inclusive. Records without a submission date are included only for an unbounded period. Search filters do not restrict exports.</p>
      <div class="operations-report-actions"><button type="button" class="csv-download-btn" id="operationsCSV">Download CSV</button><button type="button" class="primary-btn" id="operationsPrint">Print / Save as PDF</button></div><p id="operationsReportError" class="operations-report-note" role="alert"></p></section>`;
    function snapshot(type, from, to) {
        const proposals = structuredClone(window.departmentHeadData?.proposals || []).filter(p => (!from || p.submitted >= from) && (!to || (p.submitted && p.submitted <= to)));
        const requirements = window.departmentRole.config.requirements;
        const title = type === 'readiness' ? 'Expansion Readiness Summary' : 'Operational Review Register';
        const columns = type === 'readiness'
          ? ['Proposal ID','Site','Submitted date','Operations decision','Requirement assessments','Operational assessment','Overall approval','Launch readiness']
          : ['Proposal ID','Site','Submitted date','Deadline','Operations decision','Unresolved requirements','Operations decision history','Recorded department decisions'];
        const rows = proposals.map(p => type === 'readiness'
          ? [p.id,p.site,p.submitted,p.status,requirements.map(r=>r + ': ' + (p.checklists?.Operations?.[r] || 'Not Reviewed')).join('; '),readiness(p),'Not available','Not available']
          : [p.id,p.site,p.submitted,p.deadline || 'Not available',p.status,unresolved(p).join('; ') || 'None',p.history?.filter(h=>h[0]==='Operations').map(h=>`${h[4]} | ${h[1]} | ${h[2]} | ${h[3]}`).join('\n') || 'Not available',['legal','engineering','finance'].map(d=>d + ': ' + (p.workflowStatus?.[d] || 'Not available')).join('; ')]);
        return {title,columns,rows,proposals};
    }
    let busy = false;
    document.addEventListener('click', async event => {
        const button = event.target.closest('#operationsCSV, #operationsPrint');
        if (!button || busy) return;
        const error = document.getElementById('operationsReportError'); error.textContent = '';
        if (!window.operationsLoadState?.loaded || window.operationsLoadState.error) {error.textContent = 'Reviews are unavailable or still loading. Retry loading before exporting.'; return;}
        const from = document.getElementById('operationsReportFrom').value;
        const to = document.getElementById('operationsReportTo').value;
        if (from && to && from > to) {error.textContent = 'Period to must be on or after Period from.';document.getElementById('operationsReportTo').focus();return;}
        const type = document.getElementById('operationsReportType').value;
        const data = snapshot(type,from,to);
        const period = `${from || 'All dates'} to ${to || 'All dates'} (submitted date, inclusive; Asia/Manila)`;
        const generated = new Intl.DateTimeFormat('en-PH',{timeZone:'Asia/Manila',dateStyle:'long',timeStyle:'long'}).format(new Date());
        const id = `OPS-${type === 'readiness' ? 'ERS' : 'ORR'}-${new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila'}).format(new Date())}-${crypto.randomUUID().slice(0,8)}`;
        const scope = 'Loaded proposals returned by the authorized Operations source; no per-user assignment field is available.';
        const responsible = document.getElementById('userName').textContent || 'Not available';
        const summary = [['Proposals',data.proposals.length],['Operations approved',data.proposals.filter(p=>p.status==='Approved').length],['Revision requested',data.proposals.filter(p=>p.status==='Revision Requested').length],['Operations rejected',data.proposals.filter(p=>p.status==='Rejected').length],['Unresolved requirement records',data.proposals.filter(p=>unresolved(p).length).length],['Launch ready','Not available'],['Staffing headcount / resource inventory','Not available']];
        const metadata = [['Report identifier',id],['Reporting period',period],['Generated',`${generated} (Asia/Manila)`],['Responsible user',responsible],['Department','Operations'],['Scope',scope]];
        const note = 'Operations decisions and checklist assessments only. Finance approval and site viability do not establish operational readiness. Overall approval, verified launch readiness, staffing headcounts and resource inventories have no connected source.';
        if (button.id === 'operationsCSV') {
            const csv = [[data.title],...metadata,[],['Summary'],...summary,[],[note],[],data.columns,...data.rows].map(row=>row.map(cell).join(',')).join('\r\n');
            const url = URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));
            const link = document.createElement('a');link.href=url;link.download=`${id}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;
        }
        const report = window.open('','_blank');
        if(!report){error.textContent='Allow pop-ups to open the printable report, then try again.';return;}
        report.opener=null;busy=true;button.disabled=true;
        report.document.body.textContent='Preparing the branded Operations report…';
        try {
            const [logoResponse,stylesResponse] = await Promise.all([fetch(new URL('images/b2b-logo.webp',location.href)),fetch(new URL('css/finance-report.css',location.href))]);
            if(!logoResponse.ok || !stylesResponse.ok) throw Error('Report assets unavailable');
            const logo = await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;logoResponse.blob().then(blob=>reader.readAsDataURL(blob)).catch(reject);});
            const styles = await stylesResponse.text() + `\nth,td{overflow-wrap:normal;word-break:normal}td:nth-child(1),td:nth-child(3){white-space:nowrap}th{white-space:normal}td:nth-child(2){overflow-wrap:anywhere} .report-table table{min-width:960px} @media print{.report-table table{min-width:0;table-layout:fixed}th:first-child{width:9%}th:nth-child(2){width:15%}th:nth-child(3){width:9%}th:nth-child(5){width:23%}td,th{font-size:9px}td{white-space:normal!important}}`;
            const list = entries => entries.map(([k,v])=>`<div><dt>${escape(k)}</dt><dd>${escape(v)}</dd></div>`).join('');
            report.document.open();report.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(data.title)} · ${escape(id)}</title><style>${styles}</style></head><body><p style="background:#fef3c7;color:#78350f;padding:8px 12px;margin:0;font:600 12px system-ui">DEMO DATA — Fictional sample records; edits reset on reload</p><div class="report-toolbar"><button id="printReport">Print / Save as PDF</button></div><header class="report-header"><img src="${escape(logo)}" alt="Bee-to-Bee Operations logo"><div><p class="report-brand">Bee-to-Bee Operations</p><h1>${escape(data.title)}</h1><p>Operations department review report</p></div></header><dl class="report-metadata">${list(metadata)}</dl><section class="report-summary"><h2>Report Summary</h2><dl>${list(summary)}</dl><p class="report-note">${escape(note)}</p></section><section><h2>${escape(data.title)} — Register</h2><p class="report-note">${escape(period)}. Missing source values: Not available.</p><div class="report-table"><table><thead><tr>${data.columns.map(c=>`<th scope="col">${escape(c)}</th>`).join('')}</tr></thead><tbody>${data.rows.length ? data.rows.map(row=>`<tr>${row.map(c=>`<td>${escape(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${data.columns.length}">No loaded proposals match the selected period.</td></tr>`}</tbody></table></div></section><footer><p>Compiled by Bee-to-Bee Operations · Operations department</p><p>Reviewed by: ____________________ &nbsp; Signature / Date: ____________________</p><p class="confidential">CONFIDENTIAL — Authorized Bee-to-Bee Operations users only</p><p class="screen-page-note">Page numbers appear in the printed / PDF report.</p></footer></body></html>`);report.document.close();
            await report.document.querySelector('img').decode();
            report.document.getElementById('printReport').addEventListener('click',()=>report.print());
        } catch(e) {report.close();error.textContent='Could not prepare the report logo or styles. Check your connection and retry.';}
        finally{busy=false;button.disabled=false;}
    });
    return {render,snapshot,cell};
})();
