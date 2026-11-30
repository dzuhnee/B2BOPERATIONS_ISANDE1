/**
 * Engineering-specific identity and requirements.
 *
 * Stat cards and attention items are computed live from real proposal data by
 * department-head-dashboard.js -- this config intentionally carries no sample
 * metrics or focus list, so there is nothing here that can drift out of sync
 * with what Engineering Head actually has in their queue.
 */
const engineeringHeadConfig = {
    department: 'Engineering',
    persistent: true,
    // Business Development's committed demo fixtures (see engineering-head-provenance.js)
    // are hidden from the review queue, same as the Operations Head workspace. They are
    // never deleted, and any edit to a fixture record (or a genuine new submission that
    // reuses a seed ID) makes it visible again.
    user: {
        name: 'Engr. Nina Cruz',
        initials: 'NC',
        email: 'engr.nina.cruz@5joys.com'
    },
    profile: {
        eyebrow: 'ENGINEERING CONTROL CENTER',
        title: 'Engineering Head Dashboard',
        subtitle: 'Confirm site dimensions, utilities, safety, and facility compliance before construction and fit-out handoff.',
        focusTitle: 'Technical Readiness Focus',
        focusSubtitle: 'Unresolved requirements, missing evidence, requested revisions, and overdue reviews'
    },
    requirements: [
        'Site dimensions',
        'Utility availability',
        'Construction suitability',
        'Safety requirements',
        'Facility compliance'
    ]
};

function initializeEngineeringHeadDashboard() {
    const controller = B2BDepartmentHead.initialize(engineeringHeadConfig);
    window.departmentRole = { config: engineeringHeadConfig, controller };
}

initializeEngineeringHeadDashboard();

// Modal lifecycle (focus return, inert background) is scoped to this page;
// shared shell utilities (dashboard-utils.js) remain read-only.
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
    menu.setAttribute('aria-controls', 'sidebar');
    menu.setAttribute('aria-expanded', 'false');
    new MutationObserver(() => menu.setAttribute('aria-expanded', String(sidebar.classList.contains('open')))).observe(sidebar, {attributes:true, attributeFilter:['class']});
})();
