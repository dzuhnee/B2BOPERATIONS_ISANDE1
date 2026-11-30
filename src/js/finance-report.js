/** Export the current live Finance queue; never use the bundled sample reports. */
(() => {
    document.addEventListener('click', event => {
        if (!event.target.closest('#exportFinanceReport')) return;
        const proposals = window.departmentHeadData?.proposals || [];
        if (!proposals.length) {
            B2B.toast('No loaded proposals to export. Wait for the queue or check your connection.');
            return;
        }
        const columns = ['Proposal ID', 'Site', 'Finance status', 'Monthly rent PHP', 'Annual rent PHP', 'Projected investment PHP', 'Annual net return PHP', 'Monthly operating cost PHP', 'Available budget PHP', 'Required ROI %', 'Expected ROI %', 'Evidence reference'];
        const cell = value => {
            let text = String(value ?? 'Not provided');
            // Prevent spreadsheet formulas from executing untrusted site/source text.
            if (/^[=+@\-\t\r]/.test(text) && typeof value !== 'number') text = "'" + text;
            return '"' + text.replace(/"/g, '""') + '"';
        };
        const rows = proposals.map(p => {
            const f = p.financialAssessment || {};
            return [p.id, p.site, p.status, p.monthlyRent > 0 ? p.monthlyRent : null, p.monthlyRent > 0 ? p.monthlyRent * 12 : null, f.projectedInvestment, f.annualNetReturn, f.monthlyOperatingCost, f.availableBudget, f.hurdleRate, f.projectedInvestment > 0 && Number.isFinite(f.annualNetReturn) ? f.annualNetReturn / f.projectedInvestment * 100 : null, f.evidence];
        });
        const url = URL.createObjectURL(new Blob(['\uFEFF' + [columns, ...rows].map(row => row.map(cell).join(',')).join('\r\n')], {type:'text/csv;charset=utf-8'}));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'finance-reviews-' + new Date().toISOString().slice(0,10) + '.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
})();
