/* Area Manager reports. Builds both exports from the records already loaded into
   window.areaManagerData / window.areaManagerState -- no fabricated rows or totals. */
window.AreaReports = (() => {
    const escape = value => String(value ?? 'Not available').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
    const cell = value => {
        let text = String(value ?? 'Not available');
        if (/^[\s\u0000-\u001f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
        return '"' + text.replace(/"/g, '""') + '"';
    };
    const manilaDate = date => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Manila'}).format(date);
    const manilaStamp = date => new Intl.DateTimeFormat('en-PH', {timeZone: 'Asia/Manila', dateStyle: 'long', timeStyle: 'long'}).format(date);

    function branchScope() {
        const count = (window.areaManagerData?.branches || []).length;
        return count ? `${count} authorized branch${count === 1 ? '' : 'es'}` : 'Not available -- no branches are currently loaded for this account.';
    }

    function operationsSummary(from, to) {
        const data = window.areaManagerData || {};
        const branches = data.branches || [];
        const reports = (data.dailyReports || []).filter(r => (!from && !to) || (r.date && (!from || r.date >= from) && (!to || r.date <= to)));
        const columns = ['Branch ID', 'Branch', 'Region', 'Branch Manager', 'Report Date', 'Submission Time', 'Sales Status', 'Operations Note', 'Review Status'];
        const rows = reports.map(r => {
            const branch = branches.find(b => b.name === r.branch);
            return [branch?.id, r.branch, branch?.region, branch?.manager, r.date, r.submitted, r.sales, r.operations, r.status];
        });
        const summary = [
            ['Daily reports in period', reports.length],
            ['Submitted', reports.filter(r => r.status !== 'Pending').length],
            ['Reviewed', reports.filter(r => r.status === 'Reviewed').length],
            ['Pending as of report date', reports.filter(r => r.status === 'Pending').length],
            ['Branches in current authorized roster (not period-bound)', branches.length]
        ];
        return {
            title: 'Area & Branch Operations Summary', prefix: 'ABOS', columns, rows, summary,
            dateField: 'daily report date (dailyReports.date), Asia/Manila, inclusive'
        };
    }

    function visitRegister(from, to) {
        const data = window.areaManagerData || {};
        const incidentDate = item => { const d = item.createdAt?.toDate ? item.createdAt.toDate() : null; return d ? manilaDate(d) : ''; };
        const incidents = (data.incidents || []).map(item => ({...item, _date: incidentDate(item)}))
            .filter(item => (!from && !to) || (item._date && (!from || item._date >= from) && (!to || item._date <= to)));
        const actions = (data.correctiveActions || [])
            .filter(item => (!from && !to) || (item.due && (!from || item.due >= from) && (!to || item.due <= to)));
        const columns = ['Record ID', 'Type', 'Branch', 'Date', 'Priority / Progress', 'Status', 'Owner', 'Description'];
        const rows = [
            ...incidents.map(item => [item.id, 'Incident', item.branch, item._date || 'Not recorded', item.priority, item.status, item.owner, item.note || item.title]),
            ...actions.map(item => [item.id, 'Corrective Action', item.branch, item.due, item.progress != null ? `${item.progress}%` : null, item.status, item.owner, item.note || item.title])
        ];
        const summary = [
            ['Incidents in period', incidents.length],
            ['Corrective actions in period', actions.length],
            ['Open incidents (any period)', (data.incidents || []).filter(i => i.status !== 'Resolved').length],
            ['Overdue corrective actions (any period)', (data.correctiveActions || []).filter(i => i.status === 'Overdue').length]
        ];
        return {
            title: 'Branch Visit & Follow-up Register', prefix: 'BVFR', columns, rows, summary,
            dateField: 'sample incident creation date for incidents; due date for corrective actions. Dedicated site-visit logging is not a connected data source -- this register reflects incident and corrective-action follow-up only. Records without a recorded date are included only when no period is set.'
        };
    }

    function buildModel(type, from, to) {
        if (from && to && from > to) throw new Error('Period to must be on or after Period from.');
        return type === 'visits' ? visitRegister(from, to) : operationsSummary(from, to);
    }

    function render() {
        return `<div class="welcome-row"><div><h1>Reports</h1><p>Export authorized area and branch operations records for printing, filing, or further review.</p></div></div>
        <section class="panel area-reports-panel">
            <div class="panel-heading"><div><h2>Area Manager report exports</h2><p>Export reports for your assigned branches.</p></div></div>
            <div class="area-report-filters">
                <label>Report Type<select id="areaReportType"><option value="operations">Area &amp; Branch Operations Summary</option><option value="visits">Branch Visit &amp; Follow-up Register</option></select></label>
                <label>Period From<input id="areaReportFrom" type="date"></label>
                <label>Period To<input id="areaReportTo" type="date"></label>
            </div>
            <p class="area-report-period-help">Both dates are inclusive, in Asia/Manila. The Operations Summary uses the daily report date. The Visit &amp; Follow-up Register uses the incident creation date and the corrective action due date -- see the printed report for the full definition.</p>
            <div class="area-report-actions">
                <button class="csv-download-btn" type="button" id="areaReportCSV">Download CSV</button>
                <button class="primary-btn" type="button" id="areaReportPrint">Print / Save as PDF</button>
            </div>
            <p id="areaReportError" role="alert" aria-live="assertive"></p>
        </section>`;
    }

    let busy = false;
    document.addEventListener('click', async event => {
        const button = event.target.closest('#areaReportCSV, #areaReportPrint');
        if (!button || busy) return;
        const error = document.getElementById('areaReportError');
        error.textContent = '';
        if (!window.areaManagerState?.ready) {
            error.textContent = `${window.areaManagerState?.error || 'Area Manager records are not fully loaded.'} Reload the page and try again.`;
            return;
        }
        const from = document.getElementById('areaReportFrom').value;
        const to = document.getElementById('areaReportTo').value;
        const type = document.getElementById('areaReportType').value;
        let data;
        try { data = buildModel(type, from, to); }
        catch (problem) { error.textContent = problem.message; document.getElementById('areaReportTo').focus(); return; }
        if (!data.rows.length) { error.textContent = 'No loaded records match this report and period. Change the type or dates.'; return; }

        const period = `${from || 'All dates'} to ${to || 'All dates'} (inclusive; ${data.dateField})`;
        const generated = `${manilaStamp(new Date())} (Asia/Manila)`;
        const id = `${data.prefix}-${manilaDate(new Date()).replaceAll('-', '')}-${String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0')}`;
        const responsible = `${window.areaManagerState?.session?.name || 'Not available'} · Area Manager`;
        const metadata = [
            ['Report Identifier', id], ['Reporting Period', period], ['Generated', generated],
            ['Responsible User', responsible], ['Responsible Department', 'Bee-to-Bee Operations · Area Management'],
            ['Branch / Area Scope', branchScope()]
        ];

        if (button.id === 'areaReportCSV') {
            const csv = '﻿' + [[data.title], ...metadata, [], ['Summary'], ...data.summary, [], data.columns, ...data.rows]
                .map(row => row.map(cell).join(',')).join('\r\n');
            const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
            const link = document.createElement('a');
            link.href = url; link.download = `${id}.csv`; link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            return;
        }

        const report = window.open('', '_blank');
        if (!report) { error.textContent = 'Allow pop-ups for this site to open the printable report, then try again.'; return; }
        report.opener = null;
        busy = true; button.disabled = true;
        report.document.body.textContent = 'Preparing the branded Area Manager report…';
        try {
            const [logoResponse, stylesResponse] = await Promise.all([
                fetch(new URL('images/b2b-logo.webp', location.href)),
                fetch(new URL('css/finance-report.css', location.href))
            ]);
            if (!logoResponse.ok || !stylesResponse.ok) throw new Error('Report assets unavailable');
            const logo = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                logoResponse.blob().then(blob => reader.readAsDataURL(blob)).catch(reject);
            });
            const styles = await stylesResponse.text();
            const list = entries => entries.map(([k, v]) => `<div><dt>${escape(k)}</dt><dd>${escape(v)}</dd></div>`).join('');
            report.document.open();
            report.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(data.title)} · ${escape(id)}</title><style>${styles}</style></head><body><p style="background:#fef3c7;color:#78350f;padding:8px 12px;margin:0;font:600 12px system-ui">DEMO DATA — Fictional sample records; edits reset on reload</p><div class="report-toolbar"><button id="printReport" type="button">Print / Save as PDF</button></div><header class="report-header"><img src="${logo}" alt="Bee-to-Bee Operations logo"><div><p class="report-brand">Bee-to-Bee Operations</p><h1>${escape(data.title)}</h1><p>Area Management operational report</p></div></header><dl class="report-metadata">${list(metadata)}</dl><section class="report-summary"><h2>Report Summary</h2><dl>${list(data.summary)}</dl><p class="report-note">Period field: ${escape(data.dateField)}</p></section><section><h2>${escape(data.title)} — Register</h2><p class="report-note">${escape(period)}. Missing source values are shown as "Not available".</p><div class="report-table"><table><thead><tr>${data.columns.map(c => `<th scope="col">${escape(c)}</th>`).join('')}</tr></thead><tbody>${data.rows.map(row => `<tr>${row.map(c => `<td>${escape(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section><footer><p><strong>Prepared by:</strong> ${escape(responsible)}</p><p><strong>Reviewed by:</strong> Operations Head ____________________</p><p class="confidential">CONFIDENTIAL — Authorized Bee-to-Bee Operations users only</p><p class="screen-page-note">Page numbers appear in the printed / PDF report.</p></footer></body></html>`);
            report.document.close();
            await report.document.querySelector('img')?.decode().catch(() => {});
            report.document.getElementById('printReport').addEventListener('click', () => report.print());
        } catch (problem) {
            report.close();
            error.textContent = 'Could not prepare the report logo or styles. Check your connection and retry.';
        } finally {
            busy = false; button.disabled = false;
        }
    });

    return {render};
})();
