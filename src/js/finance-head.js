/** Finance-specific identity, metrics, review focus, and requirements. */
const financeHeadConfig = {
    department: 'Finance',
    persistent: true,
    user: {
        name: 'Carlo Lim',
        initials: 'CL',
        email: 'carlo.lim@5joys.com'
    },
    profile: {
        eyebrow: 'FINANCE CONTROL CENTER',
        title: 'Finance Head Dashboard',
        subtitle: 'Review investment, expected returns, operating costs, and available budget before recording a decision.',
        focusTitle: 'Reviews needing attention',
        focusSubtitle: 'Overdue reviews, requested revisions, and financial evidence to verify'
        // Stat cards and the attention queue are computed by the shared
        // controller directly from live proposals (see getStats() and
        // getAttentionItems() in department-head-dashboard.js) -- there is no
        // separate metrics/focus fixture to keep in sync here.
    },
    requirements: [
        'Projected investment',
        'Expected return',
        'Operating cost estimate',
        'Financial feasibility',
        'Budget availability'
    ]
};

function initializeFinanceHeadDashboard() {
    const controller = B2BDepartmentHead.initialize(financeHeadConfig);
    window.departmentRole = { config: financeHeadConfig, controller };
}

initializeFinanceHeadDashboard();
