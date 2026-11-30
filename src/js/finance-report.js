/** Export the current live Finance queue; never use the bundled sample reports. */
(() => {
    document.addEventListener('click', async event => {
        const exportButton = event.target.closest('#exportFinanceReport, #exportPrintableReport');
        if (!exportButton) return;
        const from = document.getElementById('financeReportFrom')?.value || '';
        const to = document.getElementById('financeReportTo')?.value || '';
        const errorNode = document.getElementById('financeReportError');
        if (errorNode) errorNode.textContent = '';
        if (from && to && from > to) {
            if (errorNode) errorNode.textContent = 'Period to must be on or after Period from.';
            document.getElementById('financeReportTo')?.focus();
            return;
        }
        const proposals = (window.departmentHeadData?.proposals || []).filter(p => (!from || p.submitted >= from) && (!to || (p.submitted && p.submitted <= to)));
        const crossDepartment = document.getElementById('financeReportType')?.value !== 'executive-franchise';
        const reportTitle = crossDepartment ? 'Cross Department Review Summary Report' : 'Executive Franchise Expansion Summary Report';
        const period = `Submitted date: ${from || 'All dates'} to ${to || 'All dates'}`;
        const departments = ['Finance', 'Legal', 'Engineering', 'Operations'];
        const columns = crossDepartment
            ? ['Proposal ID', 'Site', 'Submitted', ...departments.map(d => d + ' status')]
            : ['Proposal ID', 'Site', 'Finance status', 'Projected investment PHP', 'Annual net return PHP', 'Available budget PHP', 'Expected ROI %', 'Evidence reference'];
        const rows = proposals.map(p => {
            const f = p.financialAssessment || {};
            return crossDepartment
                ? [p.id, p.site, p.submitted, ...departments.map(d => d === 'Finance' ? p.status : p.workflowStatus?.[d.toLowerCase()] || 'Not provided')]
                : [p.id, p.site, p.status, f.projectedInvestment, f.annualNetReturn, f.availableBudget, f.projectedInvestment > 0 && Number.isFinite(f.annualNetReturn) ? f.annualNetReturn / f.projectedInvestment * 100 : null, f.evidence];
        });
        if (!proposals.length) {
            if (errorNode) errorNode.textContent = 'No loaded proposals match this period. Change the dates or wait for reviews to load.';
            return;
        }
        if (exportButton.id === 'exportPrintableReport') {
            const report = window.open('', '_blank');
            if (!report) {
                B2B.toast('Allow pop-ups for this site to open the printable report.', 'error');
                return;
            }
            report.opener = null;
            const escape = value => String(value ?? 'Not provided').replace(/[&<>"']/g, character => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[character]));
            const generated = new Date();
            const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone:'Asia/Manila', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:true}).formatToParts(generated).map(part => [part.type, part.value]));
            const dateLabel = value => value ? `${value.slice(5,7)}-${value.slice(8,10)}-${value.slice(0,4)}` : 'All dates';
            const periodLabel = `${dateLabel(from)} to ${dateLabel(to)}`;
            const random = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
            const identifier = `${crossDepartment ? 'CDR' : 'EFS'}-${parts.month}${parts.day}${parts.year}-${String(random).padStart(6, '0')}`;
            const config = window.departmentRole?.config;
            const responsibleUser = `${document.getElementById('userName')?.textContent || config?.user?.name || 'Signed-in user'} · ${document.getElementById('userRole')?.textContent || 'Finance Head'}`;
            let logo;
            let reportStyles;
            try {
                const [logoResponse, styleResponse] = await Promise.all([
                    fetch(new URL('images/b2b-logo.webp', location.href)),
                    fetch(new URL('css/finance-report.css', location.href))
                ]);
                if (!logoResponse.ok || !styleResponse.ok) throw new Error('Report assets unavailable');
                const logoBlob = await logoResponse.blob();
                logo = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = reject;
                    reader.readAsDataURL(logoBlob);
                });
                reportStyles = await styleResponse.text();
            } catch (error) {
                report.close();
                if (errorNode) errorNode.textContent = 'Could not load the report logo or styles. Check your connection and try again.';
                return;
            }
            const metadata = [
                ['Report Identifier', identifier],
                ['Reporting Period', periodLabel],
                ['Generated', `${parts.month}-${parts.day}-${parts.year} ${parts.hour}:${parts.minute} ${parts.dayPeriod} (Asia/Manila)`],
                ['Responsible User', responsibleUser],
                ['Responsible Department', 'Bee-to-Bee Operations · Finance'],
                ['Branch / Project / Scope', 'All loaded assigned finance proposals within the selected period']
            ];
            const summary = [
                ['Reporting Period', periodLabel],
                ['Regional Scope', 'All regions represented in assigned proposals'],
                ['Site Applications', proposals.length],
                ['Department Approved', proposals.filter(p => p.status === 'Approved').length],
                ['Launch Ready', 'Not available'],
                ['Newly Opened', 'Not available'],
                ['High-Priority Incidents', 'Not available']
            ];
            report.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(reportTitle)} · ${escape(identifier)}</title><style>${reportStyles}</style></head><body><p style="background:#fef3c7;color:#78350f;padding:8px 12px;margin:0;font:600 12px system-ui">DEMO DATA — Fictional sample records; edits reset on reload</p>
                <div class="report-toolbar"><button id="printReport" type="button">Print / Save as PDF</button></div>
                <header class="report-header"><img src="${escape(logo)}" alt="Bee-to-Bee Operations logo"><div><p class="report-brand">Bee-to-Bee Operations</p><h1>${escape(reportTitle)}</h1><p>Authorized operational and management report</p></div></header>
                <dl class="report-metadata">${metadata.map(([label,value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>
                <section class="report-summary"><h2>Report Summary</h2><dl>${summary.map(([label,value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl><p class="report-note">Summary covers assigned finance proposals only. Department Approved counts Finance approvals. Launch, opening, and incident data are not connected to this report.</p></section>
                <section><h2>${crossDepartment ? 'Cross Department Review Register' : 'Franchise Expansion Financial Register'}</h2><p class="report-note">${escape(period)}. Missing values are shown as “Not provided”.</p><div class="report-table"><table><thead><tr>${columns.map(column => `<th scope="col">${escape(column)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(value => `<td>${escape(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>
                <footer><p><strong>Automatically compiled by:</strong> Bee-to-Bee Operations</p><p><strong>Reviewed by:</strong> Executive Management <span class="review-signature">____________________</span></p><p class="confidential">CONFIDENTIAL — Authorized Bee-to-Bee Operations users only</p><p class="screen-page-note">Page numbers appear in the printed / PDF report.</p></footer>
                </body></html>`);
            report.document.close();
            report.document.getElementById('printReport').addEventListener('click', () => report.print());
            return;
        }
        const cell = value => {
            let text = String(value ?? 'Not provided');
            // Prevent spreadsheet formulas from executing untrusted site/source text.
            if (/^[=+@\-\t\r]/.test(text) && typeof value !== 'number') text = "'" + text;
            return '"' + text.replace(/"/g, '""') + '"';
        };
        const url = URL.createObjectURL(new Blob(['\uFEFF' + [columns, ...rows].map(row => row.map(cell).join(',')).join('\r\n')], {type:'text/csv;charset=utf-8'}));
        const link = document.createElement('a');
        link.href = url;
        link.download = (crossDepartment ? 'cross-department-' : 'executive-franchise-') + new Date().toISOString().slice(0,10) + '.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
})();
