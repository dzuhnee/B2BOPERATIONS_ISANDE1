/**
 * Operations-specific identity and requirements.
 *
 * Stat cards and attention items are computed live from real proposal data by
 * department-head-dashboard.js -- this config intentionally carries no sample
 * metrics or focus list, so there is nothing here that can drift out of sync
 * with what Operations Head actually has in their queue.
 */
const operationsHeadConfig = {
    department: 'Operations',
    persistent: true,
    user: {
        name: 'Daniel Reyes',
        initials: 'DR',
        email: 'daniel.reyes@5joys.com'
    },
    profile: {
        eyebrow: 'OPERATIONS APPROVAL WORKSPACE',
        title: 'Operations Head Dashboard',
        subtitle: 'Coordinate site viability, service readiness, and the final operating recommendation.',
        focusTitle: 'Operational Readiness Focus',
        focusSubtitle: 'Launch risks that need an Operations decision'
    },
    requirements: [
        'Regional expansion alignment',
        'Operational capacity',
        'Staffing feasibility',
        'Accessibility and service potential',
        'Store operating suitability'
    ]
};

function initializeOperationsHeadDashboard() {
    const controller = B2BDepartmentHead.initialize(operationsHeadConfig);
    window.departmentRole = { config: operationsHeadConfig, controller };
}

initializeOperationsHeadDashboard();
