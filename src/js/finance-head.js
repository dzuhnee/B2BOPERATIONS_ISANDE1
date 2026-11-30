/** Finance-specific identity, metrics, review focus, and requirements. */
const financeHeadConfig = {
    department: 'Finance',
    persistent: true,
    // Demo/test records identified for removal from the Finance workspace.
    // Explicit IDs leave future genuine submissions visible.
    excludedProposalIds: [
        'SP-2026-42148', 'SP-2026-74420', 'SP-2026-09526',
        'SP-2026-13360', 'SP-2026-25911', 'SP-2026-84403',
        'SP-2026-00051', 'SP-2026-00047', 'SP-2026-00044',
        'SP-2026-00041', 'SP-2026-00038', 'PROP-2026-014', 'SP-2026-00027'
    ],
    locationNamedProposalIds: ['SP-2026-80966'],
    // User-selected reference landmark; this does not verify the proposed property.
    proposalLocationOverrides: {
        'SP-2026-80966': {
            site: 'Bocaue Municipal Hall reference site',
            location: 'Bocaue, Bulacan',
            address: 'Bocaue Municipal Hall, Igulot, Bocaue, Bulacan, Philippines (reference location)',
            latitude: 14.79385,
            longitude: 120.94295,
            referenceLocation: true
        }
    },
    hiddenSitePhotoIds: ['SP-2026-80966'],
    hiddenDocumentNames: {'SP-2026-80966': ['_ (1).jpeg']},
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
