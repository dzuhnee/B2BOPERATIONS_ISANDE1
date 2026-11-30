/** Export only the currently loaded, branch-scoped Store Manager records.
 * Never shows or exports another branch -- window.storeManagerData.branch is
 * always this manager's own assigned branch (see store-manager.js). */
(() => {
    let exporting = false;
    document.addEventListener('click', async event => {
        const button = event.target.closest('#downloadStoreCSV, #exportStoreReport');
        if (!button || exporting) return;
        const error = document.getElementById('storeReportError');
        const fail = message => { error.textContent = message; };
        error.textContent = '';
        const api = window.storeManagerData;
        if (!api?.loaded) { fail('Branch records are not available. Check your connection and reload to retry.'); return; }
        const from = document.getElementById('storeReportFrom').value;
        const to = document.getElementById('storeReportTo').value;
        const type = document.getElementById('storeReportType').value;
        let model;
        try { model = api.buildReport(type, from, to); }
        catch (problem) { fail(problem.message); document.getElementById('storeReportTo').focus(); return; }
        const csvCell = value => {
            let text = String(value ?? 'Not available');
            // Prevent spreadsheet formulas from executing untrusted site/source text.
            if (typeof value !== 'number' && /^[\s]*[=+@\-]/.test(text)) text = "'" + text;
            return '"' + text.replace(/"/g, '""') + '"';
        };
        if (button.id === 'downloadStoreCSV') {
            const csvRows = [
                ['Report', model.title],
                ['Reporting period', `${from || 'All dates'} to ${to || 'All dates'}`],
                ['Period date field', model.dateField],
                ['Branch scope', `${api.branch.branchId} — ${api.branch.branchName}`],
                [],
                ['Summary', 'Value'],
                ...model.summary,
                [],
                model.columns,
                ...(model.rows.length ? model.rows : [['No records match the selected report period.']])
            ];
            const csv = '﻿' + csvRows.map(row => row.map(csvCell).join(',')).join('\r\n');
            const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
            const link = document.createElement('a');
            link.href = url;
            link.download = `store-${type}-${from || 'all'}-to-${to || 'all'}.csv`;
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
            const logoBlob = await logoResponse.blob();
            const logo = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(logoBlob);
            });
            const styles = await stylesResponse.text();
            const escape = api.escape;
            const dateLabel = value => value ? `${value.slice(5, 7)}-${value.slice(8, 10)}-${value.slice(0, 4)}` : 'All dates';
            const period = `${dateLabel(from)} to ${dateLabel(to)}`;
            const now = new Date();
            const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true}).formatToParts(now).map(part => [part.type, part.value]));
            const generated = `${parts.month}-${parts.day}-${parts.year} ${parts.hour}:${parts.minute} ${parts.dayPeriod} (Asia/Manila)`;
            const random = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
            const identifier = `${model.prefix}-${parts.month}${parts.day}${parts.year}-${String(random).padStart(6, '0')}`;
            const branch = api.branch;
            const responsible = `${api.session?.name || document.getElementById('userName')?.textContent || 'Signed-in user'} · Store Manager`;
            const registerTitle = type === 'incident' ? 'Incident and Compliance Register' : 'Operational Log Register';
            const metadata = [
                ['Report Identifier', identifier],
                ['Reporting Period', period],
                ['Period Date Field', model.dateField],
                ['Generated', generated],
                ['Responsible User', responsible],
                ['Responsible Department', 'Bee-to-Bee Operations · Store Operations'],
                ['Branch / Project / Scope', `${branch.branchId} — ${branch.branchName} (your assigned branch only)`]
            ];
            const summary = [['Reporting Period', period], ...model.summary];
            report.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(model.title)} · ${escape(identifier)}</title><style>${styles}
.store-report table{table-layout:fixed}.store-report th{overflow-wrap:normal;word-break:normal}.store-report td{overflow-wrap:anywhere}
@media screen and (max-width:900px){.store-report table{min-width:900px}}
</style></head><body class="store-report"><p style="background:#fef3c7;color:#78350f;padding:8px 12px;margin:0;font:600 12px system-ui">DEMO DATA — Fictional sample records; edits reset on reload</p><div class="report-toolbar"><button id="printReport" type="button">Print / Save as PDF</button></div><header class="report-header"><img src="${logo}" alt="Bee-to-Bee Operations logo"><div><p class="report-brand">Bee-to-Bee Operations</p><h1>${escape(model.title)}</h1><p>Authorized operational and management report</p></div></header><dl class="report-metadata">${metadata.map(([key, mvalue]) => `<div><dt>${escape(key)}</dt><dd>${escape(mvalue)}</dd></div>`).join('')}</dl><section class="report-summary"><h2>Report Summary</h2><dl>${summary.map(([key, svalue]) => `<div><dt>${escape(key)}</dt><dd>${escape(svalue)}</dd></div>`).join('')}</dl><p class="report-note">Period totals apply to the register below. Branch readiness and clearance values are current at generation time. Scope is limited to loaded records for ${escape(branch.branchName)}; no other branch is included.</p></section><section><h2>${escape(registerTitle)}</h2><p class="report-note">${escape(period)}. Period date field: ${escape(model.dateField)}. Both endpoints are inclusive. Missing values are shown as “Not available”.</p><div class="report-table"><table><thead><tr>${model.columns.map(column => `<th scope="col">${escape(column)}</th>`).join('')}</tr></thead><tbody>${model.rows.length?model.rows.map(row => `<tr>${row.map(cellValue => `<td>${escape(cellValue ?? 'Not available')}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${model.columns.length}">No records match the selected report period.</td></tr>`}</tbody></table></div></section><footer><p><strong>Automatically compiled by:</strong> Bee-to-Bee Operations</p><p><strong>Reviewed by:</strong> Area Manager ____________________</p><p class="confidential">CONFIDENTIAL — Authorized Bee-to-Bee Operations users only</p><p class="screen-page-note">Page numbers appear in the printed / PDF report.</p></footer></body></html>`);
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
