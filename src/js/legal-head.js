/** Legal-specific identity, metrics, review focus, and requirements. */

// Metrics and focus items are computed from the live proposal list on every
// render, so they follow saved Legal decisions and new Business Development
// submissions (both arrive through window.departmentHeadData.proposals).
const legalProposals = () => window.departmentHeadData?.proposals || [];
const countStatus = (...statuses) => legalProposals().filter(proposal => statuses.includes(proposal.status)).length;
const FOCUS_ORDER = ['Overdue', 'Revision Requested', 'Pending Review', 'Under Review', 'Rejected'];
const FOCUS_TONE = {
    Overdue: 'danger', Rejected: 'danger', 'Revision Requested': 'warning',
    'Pending Review': 'warning', 'Under Review': 'info'
};

const legalHeadConfig = {
    department: 'Legal',
    user: {
        name: 'Atty. Maya Santos',
        initials: 'MS',
        email: 'atty.maya.santos@5joys.com'
    },
    profile: {
        eyebrow: 'LEGAL CONTROL CENTER',
        title: 'Legal Head Dashboard',
        subtitle: 'Protect every site decision with complete ownership, lease, zoning, and permit evidence.',
        focusTitle: 'Legal Due Diligence Focus',
        focusSubtitle: 'Open proposals whose legal evidence still needs a decision',
        get metrics() {
            const queue = legalProposals().length;
            const overdue = countStatus('Overdue');
            // The sidebar counters are read once at start-up; keep them in step.
            const proposalCount = document.getElementById('proposalCount');
            const attentionCount = document.getElementById('attentionCount');
            if (proposalCount) proposalCount.textContent = queue;
            if (attentionCount) attentionCount.textContent = this.focus.length;
            return [
                ['Legal Reviews', 'scale', 'red', String(queue), 'Active legal queue'],
                ['Pending Verification', 'file-check-2', 'yellow', String(countStatus('Pending Review', 'Under Review')), 'Documents to validate'],
                ['Contract Exceptions', 'file-warning', 'orange', String(countStatus('Revision Requested', 'Rejected')), 'Require legal position'],
                ['Cleared for Endorsement', 'shield-check', 'green', String(countStatus('Approved')), 'No material exceptions'],
                ['Overdue Reviews', 'clock-alert', 'red', String(overdue), overdue ? 'Escalate today' : 'No overdue reviews']
            ];
        },
        get focus() {
            return legalProposals()
                .filter(proposal => FOCUS_ORDER.includes(proposal.status))
                .sort((left, right) => FOCUS_ORDER.indexOf(left.status) - FOCUS_ORDER.indexOf(right.status))
                .slice(0, 3)
                .map(proposal => [
                    proposal.site,
                    proposal.risks || 'Verify ownership, lease, zoning, and permit evidence.',
                    proposal.status,
                    FOCUS_TONE[proposal.status] || 'info'
                ]);
        }
    },
    requirements: [
        'Ownership verification',
        'Lease agreement validity',
        'Zoning compliance',
        'Permit requirements',
        'Contractual risks'
    ],
    // Decisions are saved to Firestore by js/legal-head-backend.js, which
    // attaches `backend` once the Legal Head's Firebase session is confirmed.
    persistent: true,
    backend: null
};

function initializeLegalHeadDashboard() {
    const controller = B2BDepartmentHead.initialize(legalHeadConfig);
    window.legalHead = { config: legalHeadConfig, controller };
}

initializeLegalHeadDashboard();
