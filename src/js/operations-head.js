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
        name: 'Signed-in user',
        initials: '—',
        email: ''
    },
    profile: {
        eyebrow: 'OPERATIONS APPROVAL WORKSPACE',
        title: 'Operations Head Dashboard',
        subtitle: 'Review operational requirements, staffing feasibility, and capacity before recording your department decision.',
        focusTitle: 'Operational Readiness Focus',
        focusSubtitle: 'Unresolved requirements, requested revisions, and overdue reviews'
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

// Modal lifecycle is scoped to this page; shared shell utilities remain read-only.
(() => {
    const open = B2B.openModal, close = B2B.closeModal;
    const triggers = new Map();
    B2B.openModal = id => {
        triggers.set(id, document.activeElement);
        open(id);
        document.querySelector('.app-shell').inert = true;
        if (id === 'confirmModal') document.getElementById('proposalModal').inert = true;
    };
    B2B.closeModal = id => {
        close(id);
        document.getElementById('proposalModal').inert = false;
        const remaining = document.querySelector('.modal.open');
        document.querySelector('.app-shell').inert = Boolean(remaining);
        document.body.style.overflow = remaining ? 'hidden' : '';
        const trigger = triggers.get(id);
        if (trigger?.isConnected && !trigger.closest('[aria-hidden="true"]')) trigger.focus();
        else if (!remaining) document.getElementById('pageContent').focus();
    };
    document.addEventListener('click', event => {
        const modal = event.target.closest('.modal.open');
        if (!modal || !(event.target === modal || event.target.closest('[data-close-modal]'))) return;
        event.preventDefault(); event.stopImmediatePropagation(); B2B.closeModal(modal.id);
    }, true);
    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        const modal = document.getElementById('confirmModal').classList.contains('open') ? 'confirmModal' : document.getElementById('proposalModal').classList.contains('open') ? 'proposalModal' : '';
        if (!modal) return;
        event.preventDefault(); event.stopImmediatePropagation();
        if (document.getElementById('confirmModal').getAttribute('aria-busy') === 'true') return;
        B2B.closeModal(modal);
    }, true);
    const sidebar = document.getElementById('sidebar');
    const menu = document.getElementById('menuBtn');
    menu.setAttribute('aria-controls','sidebar');
    menu.setAttribute('aria-expanded','false');
    new MutationObserver(() => menu.setAttribute('aria-expanded',String(sidebar.classList.contains('open')))).observe(sidebar,{attributes:true,attributeFilter:['class']});
    document.addEventListener('click', event => {
        if(event.target.closest('[data-operations-retry]')) {
            window.retryOperationsApplications?.(); window.retryOperationsReviews?.();
        }
    });
})();
