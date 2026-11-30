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
    // Demo/test siteApplications records identified for removal from every department-head
    // workspace (same shared Firestore collection Finance Head excludes from -- see
    // src/js/finance-head.js). Explicit IDs leave future genuine submissions visible.
    excludedProposalIds: [
        'SP-2026-42148', 'SP-2026-74420', 'SP-2026-09526',
        'SP-2026-13360', 'SP-2026-25911', 'SP-2026-84403',
        'SP-2026-00051', 'SP-2026-00047', 'SP-2026-00044',
        'SP-2026-00041', 'SP-2026-00038', 'PROP-2026-014', 'SP-2026-00027'
    ],
    locationNamedProposalIds: ['SP-2026-80966'],
    // User-selected reference landmark; this does not verify the proposed property
    // or its ownership, lease, zoning, or permit evidence.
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
