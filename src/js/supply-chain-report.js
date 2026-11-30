/** Export only the currently loaded, live Supply Chain register. Never invents
    inventory balances or supplier performance metrics — those are marked
    "Not available" because this dashboard has no data source for them. */
(() => {
    let exporting = false;
    const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
    const csvCell = value => {
        let text = String(value ?? 'Not available');
        if (typeof value !== 'number' && /^[\s]*[=+@\-]/.test(text)) text = "'" + text;
        return '"' + text.replace(/"/g, '""') + '"';
    };
    const toISO = value => {
        if (!value) return '';
        if (typeof value === 'string') return value.slice(0, 10);
        const date = value?.toDate ? value.toDate() : null;
        return date ? date.toISOString().slice(0, 10) : '';
    };
    const dateLabel = value => value ? `${value.slice(5, 7)}-${value.slice(8, 10)}-${value.slice(0, 4)}` : 'All dates';

    // type 'procurement' periods on the request/order date (when the record entered the system);
    // type 'receiving' periods on the delivery date recorded against the shipment.
    function reportModel(records, {type = 'procurement', from = '', to = ''} = {}) {
        if (from && to && from > to) throw new Error('Period to must be on or after Period from.');
        const receiving = type === 'receiving';
        const dated = records.map(record => ({...record, _periodDate: receiving ? (record.date || '') : toISO(record.createdAt || record.seededAt)}));
        const filtered = dated.filter(record => (!from || record._periodDate >= from) && (!to || (record._periodDate && record._periodDate <= to)));
        if (receiving) {
            return {
                records: filtered,
                title: 'Delivery & Receiving Summary Report',
                prefix: 'DRS',
                periodField: 'Delivery date — the revised/expected delivery date recorded on each shipment.',
                columns: ['Delivery ID', 'Item', 'Branch', 'Supplier', 'Expected Qty', 'Received Qty', 'Variance', 'Verification Status', 'Delivery Date', 'Note'],
                rows: filtered.map(record => [record.id, record.item, record.branch, record.supplier, record.expected, record.received, Number(record.received || 0) - Number(record.expected || 0), record.status, record.date || null, record.note || null]),
                summary: [
                    ['Deliveries in period', filtered.length],
                    ['Fully verified (Received)', filtered.filter(record => record.status === 'Received').length],
                    ['Incomplete / shortage', filtered.filter(record => record.status === 'Incomplete').length],
                    ['Delayed or damaged', filtered.filter(record => ['Delayed', 'Damaged'].includes(record.status)).length],
                    ['Total expected units', filtered.reduce((sum, record) => sum + Number(record.expected || 0), 0)],
                    ['Total received units', filtered.reduce((sum, record) => sum + Number(record.received || 0), 0)],
                    ['Inventory balances', 'Not available'],
                    ['Supplier performance metrics', 'Not available']
                ]
            };
        }
        return {
            records: filtered,
            title: 'Procurement & Supply Requests Report',
            prefix: 'PSR',
            periodField: 'Request / order date — the date the supply or delivery record was created.',
            columns: ['Delivery / Request ID', 'Item', 'Branch', 'Supplier', 'Requested Qty', 'Order Status', 'Scheduled / Revised Date', 'Request Date'],
            rows: filtered.map(record => [record.id, record.item, record.branch, record.supplier, record.expected, record.status, record.schedule || null, record._periodDate || null]),
            summary: [
                ['Requests in period', filtered.length],
                ['Scheduled', filtered.filter(record => record.status === 'Scheduled').length],
                ['In Transit', filtered.filter(record => record.status === 'In Transit').length],
                ['Exceptions (incomplete / delayed / damaged)', filtered.filter(record => ['Incomplete', 'Delayed', 'Damaged'].includes(record.status)).length],
                ['Total requested units', filtered.reduce((sum, record) => sum + Number(record.expected || 0), 0)],
                ['Inventory balances', 'Not available'],
                ['Supplier performance metrics', 'Not available']
            ]
        };
    }

    document.addEventListener('click', async event => {
        const button = event.target.closest('#downloadSupplyCSV, #exportSupplyReport');
        if (!button || exporting) return;
        const errorNode = document.getElementById('supplyReportError');
        const fail = message => { if (errorNode) errorNode.textContent = message; };
        fail('');
        const api = window.supplyChainReport;
        if (!api?.ready) { fail('Supply records are not available. Check your connection and reload to retry.'); return; }
        const from = document.getElementById('supplyReportFrom').value;
        const to = document.getElementById('supplyReportTo').value;
        const type = document.getElementById('supplyReportType').value;
        let model;
        try { model = reportModel(api.records, {type, from, to}); }
        catch (problem) { fail(problem.message); document.getElementById('supplyReportTo').focus(); return; }
        if (!model.records.length) { fail('No loaded supply records match this report and period. Change the report type or dates.'); return; }

        if (button.id === 'downloadSupplyCSV') {
            const csv = '﻿' + [model.columns, ...model.rows].map(row => row.map(csvCell).join(',')).join('\r\n');
            const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
            const link = document.createElement('a');
            link.href = url;
            link.download = `supply-${type}-${from || 'all'}-to-${to || 'all'}.csv`;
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
            const period = `${dateLabel(from)} to ${dateLabel(to)}`;
            const generated = new Intl.DateTimeFormat('en-PH', {timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short'}).format(new Date()) + ' (Asia/Manila)';
            const identifier = `${model.prefix}-${new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Manila'}).format(new Date()).replaceAll('-', '')}-${String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0')}`;
            const responsible = `${api.session?.name || document.getElementById('userName')?.textContent || 'Signed-in user'} · Supply Chain Officer`;
            const metadata = [['Report Identifier', identifier], ['Reporting Period', period], ['Period Basis', model.periodField], ['Generated', generated], ['Responsible User', responsible], ['Responsible Department', 'Bee-to-Bee Operations · Supply Chain'], ['Branch / Project / Scope', 'Loaded authorized supply records for Pulilan, Bulacan within the selected period']];
            const summary = [['Reporting Period', period], ...model.summary];
            report.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(model.title)} · ${escape(identifier)}</title><style>${styles}
.supply-report table{table-layout:fixed}.supply-report th{overflow-wrap:normal;word-break:normal}.supply-report td{overflow-wrap:anywhere}
@media screen and (max-width:900px){.supply-report table{min-width:1000px}}
</style></head><body class="supply-report"><p style="background:#fef3c7;color:#78350f;padding:8px 12px;margin:0;font:600 12px system-ui">DEMO DATA — Fictional sample records; edits reset on reload</p><div class="report-toolbar"><button id="printReport" type="button">Print / Save as PDF</button></div><header class="report-header"><img src="${logo}" alt="Bee-to-Bee Operations logo"><div><p class="report-brand">Bee-to-Bee Operations</p><h1>${escape(model.title)}</h1><p>Authorized operational and management report</p></div></header><dl class="report-metadata">${metadata.map(([key, value]) => `<div><dt>${escape(key)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl><section class="report-summary"><h2>Report Summary</h2><dl>${summary.map(([key, value]) => `<div><dt>${escape(key)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl><p class="report-note">Counts reflect only loaded records included in this report. ${escape(model.periodField)}</p></section><section><h2>${type === 'receiving' ? 'Delivery & Receiving Register' : 'Procurement & Supply Request Register'}</h2><p class="report-note">Missing values are shown as “Not available”.</p><div class="report-table"><table><thead><tr>${model.columns.map(column => `<th scope="col">${escape(column)}</th>`).join('')}</tr></thead><tbody>${model.rows.map(row => `<tr>${row.map(value => `<td>${escape(value ?? 'Not available')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section><footer><p><strong>Automatically compiled by:</strong> Bee-to-Bee Operations</p><p><strong>Reviewed by:</strong> Operations Management <span class="review-signature">____________________</span></p><p class="confidential">CONFIDENTIAL — Authorized Bee-to-Bee Operations users only</p><p class="screen-page-note">Page numbers appear in the printed / PDF report.</p></footer></body></html>`);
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
