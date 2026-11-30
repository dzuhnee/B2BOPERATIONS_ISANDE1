/** Export only the currently authorized, loaded HR register. */
(() => {
    let exporting = false;
    document.addEventListener('click', async event => {
        const button = event.target.closest('#downloadHrCSV, #exportHrReport');
        if (!button || exporting) return;
        const error = document.getElementById('hrReportError');
        const fail = message => { error.textContent = message; };
        error.textContent = '';
        if (!window.hrBackend?.ready) { fail('HR records are not available. Check your connection and reload to retry.'); return; }
        const from = document.getElementById('hrReportFrom').value;
        const to = document.getElementById('hrReportTo').value;
        const type = document.getElementById('hrReportType').value;
        let model;
        try { model = HRUI.reportModel(window.hrSpecialistData.applicants, {type, from, to}); }
        catch (problem) { fail(problem.message); document.getElementById('hrReportTo').focus(); return; }
        if (!model.records.length) { fail('No loaded HR records match this report and period. Change the type or dates.'); return; }
        if (button.id === 'downloadHrCSV') {
            const csv = '﻿' + [model.columns, ...model.rows].map(row => row.map(HRUI.csvCell).join(',')).join('\r\n');
            const url = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
            const link = document.createElement('a');
            link.href = url;
            link.download = `hr-${type}-${from || 'all'}-to-${to || 'all'}.csv`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            return;
        }
        const report = window.open('', '_blank');
        if (!report) { fail('Allow pop-ups for this site to open the printable report.'); return; }
        report.opener = null;
        exporting = true;
        const label = button.textContent;
        button.disabled = true;
        button.textContent = 'Preparing report…';
        try {
            const [logoResponse, stylesResponse] = await Promise.all([fetch('images/b2b-logo.webp'), fetch('css/finance-report.css')]);
            if (!logoResponse.ok || !stylesResponse.ok) throw new Error('Report assets unavailable');
            const blob = await logoResponse.blob();
            const logo = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
            });
            const styles = await stylesResponse.text();
            const escape = HRUI.escape;
            const dateLabel = value => value ? `${value.slice(5,7)}-${value.slice(8,10)}-${value.slice(0,4)}` : 'All dates';
            const period = `${dateLabel(from)} to ${dateLabel(to)}`;
            const generated = HRUI.timestamp() + ' (Asia/Manila)';
            const identifier = `${model.prefix}-${HRUI.today().replaceAll('-','')}-${String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6,'0')}`;
            const responsible = `${window.hrBackend.session?.name || document.getElementById('userName').textContent} · HR Specialist`;
            const metadata = [['Report Identifier',identifier],['Reporting Period',period],['Generated',generated],['Responsible User',responsible],['Responsible Department','Bee-to-Bee Operations · Human Resources'],['Branch / Project / Scope','Loaded authorized HR records within the selected application-date period']];
            const summary = [['Reporting Period',period],['Regional Scope','Branches represented in the filtered HR register'],...model.summary];
            report.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(model.title)} · ${escape(identifier)}</title><style>${styles}
.hr-report table{table-layout:fixed}.hr-report th{overflow-wrap:normal;word-break:normal}.hr-report td{overflow-wrap:anywhere}.hr-report td:nth-child(${type==='training'?6:5}){white-space:nowrap}
@media screen and (max-width:900px){.hr-report table{min-width:1000px}}
</style></head><body class="hr-report"><p style="background:#fef3c7;color:#78350f;padding:8px 12px;margin:0;font:600 12px system-ui">DEMO DATA — Fictional sample records; edits reset on reload</p><div class="report-toolbar"><button id="printReport" type="button">Print / Save as PDF</button></div><header class="report-header"><img src="${logo}" alt="Bee-to-Bee Operations logo"><div><p class="report-brand">Bee-to-Bee Operations</p><h1>${escape(model.title)}</h1><p>Authorized operational and management report</p></div></header><dl class="report-metadata">${metadata.map(([key,value])=>`<div><dt>${escape(key)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl><section class="report-summary"><h2>Report Summary</h2><dl>${summary.map(([key,value])=>`<div><dt>${escape(key)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl><p class="report-note">Counts reflect only records included in this report. The period uses application dates. Employee records include hired applicants who may since have moved into training.</p></section><section><h2>HR Register</h2><p class="report-note">Missing values are shown as “Not provided”.</p><div class="report-table"><table><thead><tr>${model.columns.map(column=>`<th scope="col">${escape(column)}</th>`).join('')}</tr></thead><tbody>${model.rows.map(row=>`<tr>${row.map(value=>`<td>${escape(value ?? 'Not provided')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section><footer><p><strong>Automatically compiled by:</strong> Bee-to-Bee Operations</p><p><strong>Reviewed by:</strong> HR Management ____________________</p><p class="confidential">CONFIDENTIAL — Authorized Bee-to-Bee Operations users only</p><p class="screen-page-note">Page numbers appear in the printed / PDF report.</p></footer></body></html>`);
            report.document.close();
            report.document.getElementById('printReport').addEventListener('click', () => report.print());
        } catch (problem) {
            report.close();
            fail('Could not prepare the report. Check your connection and try again.');
        } finally {
            exporting = false;
            button.disabled = false;
            button.textContent = label;
        }
    });
})();
