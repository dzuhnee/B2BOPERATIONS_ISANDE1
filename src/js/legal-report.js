/** Export the current live Legal queue; never use the bundled sample reports. */
(() => {
    const REQUIREMENTS = () => window.legalHead?.config?.requirements || [
        'Ownership verification', 'Lease agreement validity', 'Zoning compliance', 'Permit requirements', 'Contractual risks'
    ];
    const escape = value => String(value ?? 'Not available').replace(/[&<>"']/g, character => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[character]));
    const todayISO = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Manila', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
    const isOverdue = p => ['Pending Review', 'Under Review'].includes(p.status) && Boolean(p.deadline) && p.deadline < todayISO();
    /** The most recent Legal-authored entry in the proposal's merged history, if any. */
    const latestLegalEntry = p => [...(p.history || [])].reverse().find(entry => entry[0] === 'Legal');
    const checklistValue = (p, requirement) => p.checklists?.Legal?.[requirement] || 'Not Reviewed';

    function buildModel(type, from, to) {
        const proposals = (window.departmentHeadData?.proposals || [])
            .filter(p => (!from || p.submitted >= from) && (!to || (p.submitted && p.submitted <= to)));
        const requirements = REQUIREMENTS();

        if (type === 'compliance') {
            const values = ['Satisfied', 'Needs Clarification', 'Incomplete', 'Not Applicable', 'Not Reviewed'];
            return {
                prefix: 'LCS',
                title: 'Legal Requirements & Compliance Summary',
                registerHeading: 'Requirement Compliance Register',
                proposals,
                columns: ['Requirement', ...values, 'Proposals In Period'],
                rows: requirements.map(requirement => {
                    const counts = values.map(value => proposals.filter(p => checklistValue(p, requirement) === value).length);
                    return [requirement, ...counts, proposals.length];
                })
            };
        }

        return {
            prefix: 'LRR',
            title: 'Legal Review Register',
            registerHeading: 'Legal Review Register',
            proposals,
            columns: ['Proposal ID', 'Site', 'Location', 'Submitted', 'Legal Status', 'Reviewer', 'Decision Date', 'Remarks', ...requirements],
            rows: proposals.map(p => {
                const latest = latestLegalEntry(p);
                return [
                    p.id, p.site, p.location, p.submitted, p.status,
                    latest?.[1] || 'Not yet reviewed',
                    latest?.[4] || 'Not yet reviewed',
                    latest?.[3] || 'Not yet reviewed',
                    ...requirements.map(requirement => checklistValue(p, requirement))
                ];
            })
        };
    }

    function summaryRows(model) {
        const { proposals } = model;
        return [
            ['Proposals In Period', proposals.length],
            ['Approved', proposals.filter(p => p.status === 'Approved').length],
            ['Revision Requested', proposals.filter(p => p.status === 'Revision Requested').length],
            ['Rejected', proposals.filter(p => p.status === 'Rejected').length],
            ['Overdue, Still Pending', proposals.filter(isOverdue).length]
        ];
    }

    document.addEventListener('click', async event => {
        const exportButton = event.target.closest('#exportLegalReport, #exportLegalPrintableReport');
        if (!exportButton) return;
        const from = document.getElementById('legalReportFrom')?.value || '';
        const to = document.getElementById('legalReportTo')?.value || '';
        const errorNode = document.getElementById('legalReportError');
        if (errorNode) errorNode.textContent = '';
        if (from && to && from > to) {
            if (errorNode) errorNode.textContent = 'Period to must be on or after Period from.';
            document.getElementById('legalReportTo')?.focus();
            return;
        }
        const type = document.getElementById('legalReportType')?.value === 'compliance' ? 'compliance' : 'register';
        const model = buildModel(type, from, to);

        if (!model.proposals.length) {
            if (errorNode) errorNode.textContent = 'No loaded proposals match this period. Change the dates or wait for reviews to load.';
            return;
        }

        if (exportButton.id === 'exportLegalReport') {
            const cell = value => {
                let text = String(value ?? 'Not available');
                // Prevent spreadsheet formulas from executing untrusted site/remarks text.
                if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
                return '"' + text.replace(/"/g, '""') + '"';
            };
            const csv = '﻿' + [model.columns, ...model.rows].map(row => row.map(cell).join(',')).join('\r\n');
            const url = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
            const link = document.createElement('a');
            link.href = url;
            link.download = `legal-${type}-${from || 'all'}-to-${to || 'all'}.csv`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            return;
        }

        const report = window.open('', '_blank');
        if (!report) {
            if (errorNode) errorNode.textContent = 'Allow pop-ups for this site to open the printable report.';
            return;
        }
        report.opener = null;
        const label = exportButton.textContent;
        exportButton.disabled = true;
        exportButton.textContent = 'Preparing report…';
        try {
            const [logoResponse, styleResponse] = await Promise.all([
                fetch(new URL('images/b2b-logo.webp', location.href)),
                fetch(new URL('css/finance-report.css', location.href))
            ]);
            if (!logoResponse.ok || !styleResponse.ok) throw new Error('Report assets unavailable');
            const logoBlob = await logoResponse.blob();
            const logo = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(logoBlob);
            });
            const reportStyles = await styleResponse.text();
            const generated = new Date();
            const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone:'Asia/Manila', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:true}).formatToParts(generated).map(part => [part.type, part.value]));
            const dateLabel = value => value ? `${value.slice(5,7)}-${value.slice(8,10)}-${value.slice(0,4)}` : 'All dates';
            const periodLabel = `${dateLabel(from)} to ${dateLabel(to)}`;
            const random = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
            const identifier = `${model.prefix}-${parts.month}${parts.day}${parts.year}-${String(random).padStart(6, '0')}`;
            const responsibleUser = `${document.getElementById('userName')?.textContent || window.legalHead?.config?.user?.name || 'Signed-in user'} · ${document.getElementById('userRole')?.textContent || 'Legal Head'}`;
            const metadata = [
                ['Report Identifier', identifier],
                ['Reporting Period', periodLabel],
                ['Period Date Field', "Proposal submitted date"],
                ['Generated', `${parts.month}-${parts.day}-${parts.year} ${parts.hour}:${parts.minute} ${parts.dayPeriod} (Asia/Manila)`],
                ['Responsible User', responsibleUser],
                ['Responsible Department', 'Bee-to-Bee Operations · Legal'],
                ['Branch / Project / Scope', 'All loaded assigned legal reviews within the selected period']
            ];
            const summary = [['Reporting Period', periodLabel], ...summaryRows(model)];
            report.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(model.title)} · ${escape(identifier)}</title><style>${reportStyles}
.legal-report table{table-layout:fixed}.legal-report td{overflow-wrap:anywhere}
@media screen and (max-width:900px){.legal-report table{min-width:1000px}}
</style></head><body class="legal-report"><p style="background:#fef3c7;color:#78350f;padding:8px 12px;margin:0;font:600 12px system-ui">DEMO DATA — Fictional sample records; edits reset on reload</p>
                <div class="report-toolbar"><button id="printReport" type="button">Print / Save as PDF</button></div>
                <header class="report-header"><img src="${escape(logo)}" alt="Bee-to-Bee Operations logo"><div><p class="report-brand">Bee-to-Bee Operations</p><h1>${escape(model.title)}</h1><p>Authorized operational and management report</p></div></header>
                <dl class="report-metadata">${metadata.map(([key,value]) => `<div><dt>${escape(key)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>
                <section class="report-summary"><h2>Report Summary</h2><dl>${summary.map(([key,value]) => `<div><dt>${escape(key)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl><p class="report-note">Counts reflect only loaded proposals within the selected period. This register does not assert legal verification beyond what is recorded in each requirement's status.</p></section>
                <section><h2>${escape(model.registerHeading)}</h2><p class="report-note">${escape(periodLabel)}. Missing values are shown as "Not available".</p><div class="report-table"><table><thead><tr>${model.columns.map(column => `<th scope="col">${escape(column)}</th>`).join('')}</tr></thead><tbody>${model.rows.map(row => `<tr>${row.map(value => `<td>${escape(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>
                <footer><p><strong>Automatically compiled by:</strong> Bee-to-Bee Operations</p><p><strong>Reviewed by:</strong> Executive Management <span class="review-signature">____________________</span></p><p class="confidential">CONFIDENTIAL — Authorized Bee-to-Bee Operations users only</p><p class="screen-page-note">Page numbers appear in the printed / PDF report.</p></footer>
                </body></html>`);
            report.document.close();
            report.document.getElementById('printReport').addEventListener('click', () => report.print());
        } catch (error) {
            report.close();
            if (errorNode) errorNode.textContent = 'Could not prepare the report. Check your connection and try again.';
        } finally {
            exportButton.disabled = false;
            exportButton.textContent = label;
        }
    });
})();
