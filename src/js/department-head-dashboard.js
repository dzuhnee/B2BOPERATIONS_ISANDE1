/**
 * Shared proposal-review controller used by the four department-head pages.
 *
 * Role-specific entry files call B2BDepartmentHead.initialize() with a fixed
 * department. This keeps each URL explicit while avoiding four copies of the
 * same proposal filtering, modal, and decision workflow.
 *
 * Optional persistence (all four departments currently enable this):
 *   roleConfig.persistent = true   decisions require roleConfig.backend
 *   roleConfig.backend = {
 *     saveDecision(decision) -> Promise<{message?}>  write a decision
 *     describeError(error)   -> string               user-facing error text
 *     saveSettings(button)   -> Promise              persist the Settings section
 *     afterRender(section, pageContentElement)       e.g. restore saved settings
 *   }
 * The backend may be attached after initialize(); call the returned refresh()
 * when persisted data changes.
 */
window.B2BDepartmentHead = (() => {
    const VALID_DEPARTMENTS = ['Operations', 'Legal', 'Finance', 'Engineering'];
    // Departments whose backend reports load failure/latency distinctly (watchCollection +
    // setLoadError) get honest "—" / "Loading…" states instead of a momentary false zero.
    const HONEST_LOADING_DEPARTMENTS = ['Finance', 'Legal', 'Engineering'];
    // Departments whose attention cards use the refined status-dot badge and
    // "Review Item" button copy (Finance's original pattern, now shared with Legal and Engineering).
    const REFINED_ATTENTION_DEPARTMENTS = ['Finance', 'Legal', 'Engineering'];
    const CHECKLIST_OPTIONS = ['Not Reviewed', 'Satisfied', 'Needs Clarification', 'Incomplete', 'Not Applicable'];
    const BLOCKING_CHECKLIST_VALUES = ['Not Reviewed', 'Needs Clarification', 'Incomplete'];
    const money = value => `₱${Number(value || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[character]));

    const financeFields = [
        ['projectedInvestment', 'Projected investment (PHP)', 'Total capital required before opening.'],
        ['annualNetReturn', 'Expected annual net return (PHP)', 'Annual profit after operating costs; may be negative.'],
        ['monthlyOperatingCost', 'Monthly operating cost (PHP)', 'Recurring costs including rent, payroll and utilities.'],
        ['availableBudget', 'Available budget (PHP)', 'Confirmed funding available for this proposal.'],
        ['hurdleRate', 'Required annual ROI (%)', 'Finance-approved minimum annual return on investment.']
    ];

    const TODAY_ISO = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Manila', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
    function initialize(roleConfig) {
        const data = window.departmentHeadData;
        const department = typeof roleConfig === 'string'
            ? roleConfig
            : roleConfig.department;

        if (!VALID_DEPARTMENTS.includes(department)) {
            throw new Error(`Unsupported department-head dashboard: ${department}`);
        }

        const user = typeof roleConfig === 'string'
            ? data.users[department]
            : roleConfig.user;
        const profile = typeof roleConfig === 'string'
            ? data.profiles[department]
            : roleConfig.profile;
        const roleRequirements = typeof roleConfig === 'string'
            ? data.requirements[department]
            : roleConfig.requirements;
        // The bundled layout fixtures are replaced by Firestore proposals and
        // page-local read-only samples when the backend publishes its first snapshot.
        data.proposals.length = 0;

        let activeSection = 'overview';
        let selectedProposal = null;
        let pendingDecision = null;
        let savingDecision = false;
        let uploadedDocuments = new Map();
        let dataLoaded = false;
        let loadError = '';
        let savedReviews = new Map();
        let sourceApplications = [];
        function mergeReviews() {
            data.proposals.splice(0, data.proposals.length, ...sourceApplications.map(proposal => {
                const review = proposal._sample ? null : savedReviews.get(proposal.id);
                return review ? {...proposal, status: review.status, financialAssessment: review.financialAssessment || proposal.financialAssessment, checklists: {[department]: review.checklist}, history: [...(proposal.history || []), ...(review.history || []).map(item => [department, item.reviewer, item.status, item.remarks + (item.financialAssessment ? ` | Investment: ${Number.isFinite(item.financialAssessment.projectedInvestment) ? money(item.financialAssessment.projectedInvestment) : 'Not provided'}. Source: ${item.financialAssessment.evidence || 'Not provided'}` : ''), new Date(item.decidedAt).toLocaleString('en-PH')])]} : {...proposal};
            }));
        }

        setRoleIdentity();
        bindPageEvents();
        B2B.bindModal('proposalModal');
        B2B.bindModal('confirmModal');
        trapFocus('proposalModal');
        trapFocus('confirmModal');
        B2B.initShell({ onNavigate: renderSection });
        renderSection('overview');

        const controller = {
            /** Re-renders the current section, except Settings (it may hold unsaved input). */
            refresh() {
                if (activeSection === 'settings') return;
                const filters = ['tableSearch', 'statusFilter', 'locationFilter', 'sortFilter', 'financeReportType', 'financeReportFrom', 'financeReportTo', 'legalReportType', 'legalReportFrom', 'legalReportTo', 'engineeringReportType', 'engineeringReportFrom', 'engineeringReportTo']
                    .map(id => [id, document.getElementById(id)?.value]);
                renderSection(activeSection);
                filters.forEach(([id, value]) => {
                    const control = document.getElementById(id);
                    if (control && value !== undefined) control.value = value;
                });
                if (document.getElementById('proposalRows')) renderProposalRows();
            },
            /** Replaces the proposal list with the latest live Firestore applications. */
            setApplications(applications) {
                dataLoaded = true;
                loadError = '';
                const excludedIds = new Set(roleConfig.excludedProposalIds || []);
                const locationNamedIds = new Set(roleConfig.locationNamedProposalIds || []);
                // unchangedFixture (set by department-head-backend.js via window.<Department>Provenance,
                // when that global exists) hides only committed demo seed records that were never
                // edited -- any genuine submission or edited fixture keeps showing normally.
                sourceApplications = applications.filter(proposal => !excludedIds.has(proposal.id) && !proposal.unchangedFixture).map(proposal => {
                    const locationOverride = roleConfig.proposalLocationOverrides?.[proposal.id];
                    if (locationOverride) return {...proposal, ...locationOverride};
                    if (!locationNamedIds.has(proposal.id)) return proposal;
                    return {...proposal, site: proposal.location || proposal.site};
                });
                mergeReviews();
                this.refresh();
            },
            setReviews(reviews) { savedReviews = reviews; mergeReviews(); this.refresh(); },
            setLoadError(message) { loadError = message; this.refresh(); }
        };
        window.departmentHeadController = controller;
        return controller;

        function setRoleIdentity() {
            document.title = `${department} Head Dashboard | Bee-to-Bee Operations`;
            document.body.dataset.department = department.toLowerCase();
            document.getElementById('userName').textContent = user.name;
            document.getElementById('userInitials').textContent = user.initials;
            document.getElementById('userRole').textContent = `${department} Head`;
            document.getElementById('proposalNavLabel').textContent =
                department === 'Operations' ? 'Assigned Proposals' : 'Assigned Reviews';
        }



        /** A proposal is overdue only while it's still genuinely undecided past its deadline. */
        function isOverdue(proposal) {
            return ['Pending Review', 'Under Review'].includes(proposal.status)
                && Boolean(proposal.deadline) && proposal.deadline < TODAY_ISO();
        }

        function financeAttention(proposal) {
            if (department !== 'Finance' || ['Approved', 'Rejected'].includes(proposal.status)) return '';
            const f = proposal.financialAssessment || {};
            if (financeFields.some(([key]) => !Number.isFinite(f[key])) || !f.evidence) return 'Financial evidence is incomplete. Open the review to verify investment, returns, operating costs and confirmed budget.';
            if (f.projectedInvestment > f.availableBudget) return `Investment exceeds available budget by ${money(f.projectedInvestment - f.availableBudget)}.`;
            if (f.projectedInvestment > 0 && f.annualNetReturn / f.projectedInvestment * 100 < f.hurdleRate) return `Expected annual ROI is below the required ${f.hurdleRate}%.`;
            return '';
        }
        /** Mirrors financeAttention() for Engineering: unresolved requirements on an undecided review. */
        function engineeringAttention(proposal) {
            if (department !== 'Engineering' || ['Approved', 'Rejected', 'Revision Requested'].includes(proposal.status)) return '';
            const checklist = proposal.checklists?.Engineering || {};
            const open = roleRequirements.filter(requirement => BLOCKING_CHECKLIST_VALUES.includes(checklist[requirement] || 'Not Reviewed'));
            if (!open.length) return '';
            return `Technical evidence is incomplete. Resolve: ${open.join(', ')}.`;
        }
        function getAttentionItems() {
            return data.proposals.filter(proposal =>
                proposal.status === 'Revision Requested' || isOverdue(proposal) || financeAttention(proposal) || engineeringAttention(proposal));
        }

        function updateSidebarCounts() {
            document.getElementById('proposalCount').textContent = String(data.proposals.length);
            document.getElementById('attentionCount').textContent = String(getAttentionItems().length);
        }

        /** Keeps Tab/Shift+Tab cycling inside an open modal instead of escaping to the sidebar. */
        function trapFocus(modalId) {
            const modal = document.getElementById(modalId);
            if (!modal) return;
            modal.addEventListener('keydown', event => {
                if (event.key !== 'Tab' || !modal.classList.contains('open')) return;
                if (modalId === 'proposalModal' && document.getElementById('confirmModal').classList.contains('open')) return;
                const focusables = Array.from(modal.querySelectorAll('button, input, select, textarea, [tabindex]'))
                    .filter(element => !element.disabled && element.offsetParent !== null);
                if (!focusables.length) return;
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            });
        }

        function getStats() {
            const overdueCount = data.proposals.filter(isOverdue).length;
            return [
                {
                    label: department === 'Operations' ? 'Assigned Proposals' : `${department} Reviews`,
                    icon: 'files', tone: 'red', value: data.proposals.length,
                    caption: department === 'Operations' ? 'Active site pipeline' : `Active ${department.toLowerCase()} queue`
                },
                {
                    label: 'Pending Review', icon: 'clock-3', tone: 'yellow',
                    value: data.proposals.filter(p => p.status === 'Pending Review').length,
                    caption: 'Awaiting your review'
                },
                {
                    label: 'Revision Requested', icon: 'rotate-ccw', tone: 'orange',
                    value: data.proposals.filter(p => p.status === 'Revision Requested').length,
                    caption: 'Needs updated evidence'
                },
                {
                    label: 'Approved', icon: 'badge-check', tone: 'green',
                    value: data.proposals.filter(p => p.status === 'Approved').length,
                    caption: 'Ready for next stage'
                },
                {
                    // Deliberately a different, saturated tone from "Assigned Proposals" above --
                    // this is the one number on the page that genuinely needs to look urgent.
                    label: 'Overdue Reviews', icon: 'clock-alert', tone: 'hot',
                    value: overdueCount,
                    caption: overdueCount ? 'Escalate today' : 'No overdue reviews'
                }
            ];
        }

        function renderStatCards() {
            return `
                <div class="stats-grid five">
                    ${getStats().map(stat => `
                        <article class="stat-card">
                            <div class="stat-icon ${stat.tone}">
                                <i data-lucide="${stat.icon}"></i>
                            </div>
                            <div>
                                <span>${stat.label}</span>
                                <strong>${HONEST_LOADING_DEPARTMENTS.includes(department) && (!dataLoaded || loadError) ? '—' : stat.value}</strong>
                                ${HONEST_LOADING_DEPARTMENTS.includes(department) ? ((!dataLoaded || loadError) ? `<small>${loadError ? 'Reviews unavailable' : 'Loading reviews…'}</small>` : '') : `<small>${stat.caption}</small>`}
                            </div>
                        </article>
                    `).join('')}
                </div>
            `;
        }

        function renderIntro() {
            return `
                <div class="welcome-row">
                    <div>

                        <h1>${profile.title}</h1>
                        <p>${profile.subtitle}</p>
                    </div>
                    <div class="date-control">
                        <i data-lucide="calendar-days"></i>
                        <span>${new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }).format(new Date())}</span>
                    </div>
                </div>
            `;
        }

        function renderProposalTable() {
            const locations = [...new Set(data.proposals.map(proposal => proposal.location))];

            return `
                <section class="panel">
                    <div class="panel-heading">
                        <div>
                            <h2>${department === 'Operations'
                                ? 'Assigned Site Proposals'
                                : `Assigned ${department} Reviews`}</h2>
                            <p>Review viability, supporting evidence, and ${department.toLowerCase()} requirements</p>
                        </div>
                    </div>

                    <div class="filter-bar">
                        <div class="filter-control has-icon">
                            <i data-lucide="search"></i>
                            <input id="tableSearch" type="search"
                                aria-label="Search assigned proposals"
                                placeholder="Search ID, site, submitter...">
                        </div>
                        <div class="filter-control">
                            <select id="statusFilter" aria-label="Filter status">
                                <option value="">All statuses</option>
                                ${[
                                    'Pending Review',
                                    'Under Review',
                                    'Revision Requested',
                                    'Approved',
                                    'Rejected',
                                    'Overdue'
                                ].map(status => `<option>${escapeHtml(status)}</option>`).join('')}
                            </select>
                        </div>
                        <div class="filter-control">
                            <select id="locationFilter" aria-label="Filter location">
                                <option value="">All locations</option>
                                ${locations.map(location => `<option>${escapeHtml(location)}</option>`).join('')}
                            </select>
                        </div>
                        <div class="filter-control">
                            <select id="sortFilter" aria-label="Sort proposals">
                                <option value="submitted-desc">Newest submitted</option>
                                <option value="deadline-asc">Earliest deadline</option>
                            </select>
                        </div>
                    </div>

                    <div class="table-wrap" tabindex="0" role="region" aria-label="Proposal review table">
                        <table>
                            <thead>
                                <tr>
                                    <th>Proposal</th>
                                    <th>Location</th>
                                    <th>Submitted By</th>
                                    <th>Viability</th>
                                    <th>Department Status</th>
                                    <th>Submitted</th>
                                    <th>Deadline</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody id="proposalRows"></tbody>
                        </table>
                    </div>

                    <div class="empty-state" id="proposalEmpty">
                        <strong>${loadError || (dataLoaded ? (!data.proposals.length ? `No ${department.toLowerCase()} reviews assigned` : 'No proposals match these filters') : 'Loading your assigned reviews…')}</strong>
                        <p>${loadError ? 'Check your connection. Proposals will update automatically when connectivity returns.' : dataLoaded ? (!data.proposals.length ? `Assigned proposals will appear here when they are available for ${department.toLowerCase()} review.` : 'Change your search or filters to see more proposals.') : 'Your reviews will appear when loading is complete.'}</p>
                    </div>
                </section>
            `;
        }

        function renderProposalRows() {
            const body = document.getElementById('proposalRows');
            if (!body) return;

            const proposals = [...data.proposals];
            const sort = document.getElementById('sortFilter')?.value;

            if (sort === 'deadline-asc') {
                proposals.sort((a, b) => String(a.deadline || '9999').localeCompare(String(b.deadline || '9999')));
            } else {
                proposals.sort((a, b) => String(b.submitted || '').localeCompare(String(a.submitted || '')));
            }

            body.innerHTML = proposals.map(proposal => `
                <tr
                    data-id="${escapeHtml(proposal.id)}"
                    data-search="${escapeHtml(proposal.id)} ${escapeHtml(proposal.site)} ${escapeHtml(proposal.location)} ${escapeHtml(proposal.submittedBy)} ${escapeHtml(proposal.status)}"
                    data-status="${escapeHtml(proposal.status)}"
                    data-location="${escapeHtml(proposal.location)}"
                >
                    <td><strong>${escapeHtml(proposal.site)}</strong><span>${escapeHtml(proposal.id)}</span></td>
                    <td>${escapeHtml(proposal.location)}</td>
                    <td>${escapeHtml(proposal.submittedBy)}</td>
                    <td><strong>${escapeHtml(proposal.score)}%</strong><span>${escapeHtml(proposal.classification)}</span></td>
                    <td>${B2B.badge(escapeHtml(proposal.status))}</td>
                    <td>${escapeHtml(proposal.submitted)}</td>
                    <td>${escapeHtml(proposal.deadline || 'Not set')}</td>
                    <td>
                        <button class="review-btn proposal-review" data-id="${escapeHtml(proposal.id)}">
                            ${getReviewButtonLabel(proposal.status)}
                        </button>
                    </td>
                </tr>
            `).join('');

            applyFilters();
        }

        function getReviewButtonLabel(status) {
            if (status === 'Under Review') return 'Continue Review';
            if (status === 'Approved' || status === 'Rejected') return 'View Decision';
            return 'Review Proposal';
        }

        function applyFilters() {
            const query = document.getElementById('tableSearch')?.value
                || document.getElementById('globalSearch').value;
            const status = document.getElementById('statusFilter')?.value || '';
            const location = document.getElementById('locationFilter')?.value || '';
            let visibleRows = 0;

            document.querySelectorAll('#proposalRows tr').forEach(row => {
                const matches = (!query
                    || row.dataset.search.toLowerCase().includes(query.toLowerCase()))
                    && (!status || (status === 'Overdue' ? isOverdue(data.proposals.find(p => p.id === row.dataset.id)) : row.dataset.status === status))
                    && (!location || row.dataset.location === location);

                row.hidden = !matches;
                if (matches) visibleRows += 1;
            });

            document.getElementById('proposalEmpty')?.classList.toggle('visible', !visibleRows);
        }

        function getAttentionIcon() {
            return {
                Legal: 'scale',
                Finance: 'wallet-cards',
                Engineering: 'ruler',
                Operations: 'clipboard-check'
            }[department];
        }

        /** Why a given proposal needs attention right now -- used for both the card copy and its tone. */
        function describeAttention(proposal) {
            if (isOverdue(proposal)) {
                return { description: `Deadline was ${escapeHtml(proposal.deadline)} and this is still ${proposal.status.toLowerCase()}.`, tone: 'danger' };
            }
            if (financeAttention(proposal)) return { description: escapeHtml(financeAttention(proposal)), tone: 'warning' };
            if (engineeringAttention(proposal)) return { description: escapeHtml(engineeringAttention(proposal)), tone: 'warning' };
            return { description: `${department} requested a revision; awaiting updated evidence from Business Development.`, tone: 'warning' };
        }

        function renderAttentionItems() {
            const items = getAttentionItems();

            return `
                <section class="panel focus-panel">
                    <div class="panel-heading">
                        <div>
                            <h2>${profile.focusTitle}</h2>
                            <p>${profile.focusSubtitle}</p>
                        </div>
                        <span class="focus-count">${HONEST_LOADING_DEPARTMENTS.includes(department) && (!dataLoaded || loadError) ? 'Not yet available' : `${items.length} open item${items.length === 1 ? '' : 's'}`}</span>
                    </div>

                    <div class="attention-grid focus-grid">
                        ${HONEST_LOADING_DEPARTMENTS.includes(department) && (!dataLoaded || loadError) ? `<div class="list-empty"><strong>${loadError ? 'Could not check reviews needing attention' : 'Checking reviews needing attention…'}</strong><p>${loadError ? 'Check your connection. This list will update when reviews are available.' : 'We need your assigned reviews before checking deadlines and financial evidence.'}</p></div>` : items.length ? items.map(proposal => {
                            const { description, tone } = describeAttention(proposal);
                            return `
                                <article class="attention-card ${tone}">
                                    <div class="focus-card-top">
                                        <i data-lucide="${getAttentionIcon()}"></i>
                                        ${REFINED_ATTENTION_DEPARTMENTS.includes(department) ? `<span class="status-badge ${department.toLowerCase()}-attention-status ${isOverdue(proposal) ? 'overdue' : proposal.status === 'Revision Requested' ? 'revision' : 'pending'}">${escapeHtml(isOverdue(proposal) ? 'Overdue' : proposal.status)}</span>` : B2B.badge(escapeHtml(isOverdue(proposal) ? 'Overdue' : proposal.status))}
                                    </div>
                                    <h3>${escapeHtml(proposal.site)}</h3>
                                    <p>${description}</p>
                                    <button class="review-btn proposal-review" data-id="${escapeHtml(proposal.id)}">
                                        ${REFINED_ATTENTION_DEPARTMENTS.includes(department) ? '<i data-lucide="eye"></i> Review Item' : 'Open review <i data-lucide="arrow-up-right"></i>'}
                                    </button>
                                </article>
                            `;
                        }).join('') : `
                            <article class="attention-card success">
                                <h3>Nothing needs attention right now</h3>
                                <p>No ${department.toLowerCase()} reviews are overdue, awaiting revision, or flagged for financial evidence.</p>
                            </article>
                        `}
                    </div>
                </section>
            `;
        }

        function renderApprovalProgress() {
            return `
                ${renderIntro()}
                <section class="panel">
                    <div class="panel-heading">
                        <div>
                            <h2>Cross-Department Approval Progress</h2>
                            <p>Current stage for every assigned proposal</p>
                        </div>
                    </div>
                    <div class="table-wrap approval-progress-table" tabindex="0" role="region" aria-label="Proposal review table">
                        <table>
                            <thead>
                                <tr>
                                    <th>Proposal</th>
                                    ${data.progress.map(stage => `<th>${escapeHtml(stage)}</th>`).join('')}
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                ${data.proposals.map(proposal => `
                                    <tr>
                                        <td><strong>${escapeHtml(proposal.site)}</strong><span>${escapeHtml(proposal.id)}</span></td>
                                        ${data.progress.map((stage, index) => {
                                            const currentIndex = data.progress.indexOf(proposal.stage);
                                            const status = index < currentIndex
                                                ? 'Completed'
                                                : stage === proposal.stage ? proposal.status : 'Pending';
                                            return `<td>${B2B.badge(escapeHtml(status))}</td>`;
                                        }).join('')}
                                        <td>
                                            <button class="review-btn proposal-review" data-id="${escapeHtml(proposal.id)}">View</button>
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </section>
            `;
        }

        function renderSettings() {
            return `
                ${renderIntro()}
                <div class="settings-grid">
                    <section class="panel">
                        <div class="panel-heading">
                            <div>
                                <h2>Profile Information</h2>
                                <p>Displayed in ${department.toLowerCase()} review records</p>
                            </div>
                        </div>
                        <div class="settings-form">
                            <label>Full Name<input value="${user.name}"></label>
                            <label>Role<input value="${department} Head" disabled></label>
                            <label>Email<input value="${user.email}"></label>
                            <button class="primary-btn compact save-settings">Save Changes</button>
                        </div>
                    </section>
                    <section class="panel">
                        <div class="panel-heading">
                            <div>
                                <h2>Review Notifications</h2>
                                <p>Choose the updates shown for this department</p>
                            </div>
                        </div>
                        <div class="settings-form toggles">
                            <label><input type="checkbox" checked> New proposal assignments</label>
                            <label><input type="checkbox" checked> Review deadline reminders</label>
                            <label><input type="checkbox" checked> Revision responses</label>
                            <label><input type="checkbox"> Daily approval summary</label>
                            <button class="primary-btn compact save-settings">Update Preferences</button>
                        </div>
                    </section>
                </div>
            `;
        }

        function renderSection(section) {
            activeSection = section;
            document.querySelectorAll('.nav-item[data-section]').forEach(item => {
                const current = item.dataset.section === section;
                item.classList.toggle('active', current);
                if (current) item.setAttribute('aria-current', 'page');
                else item.removeAttribute('aria-current');
            });
            let html = '';

            if (section === 'overview' || section === 'proposals') {
                html = `
                    ${renderIntro()}
                    ${section === 'overview' ? `
                        <div class="alert-banner">
                            <div class="alert-icon"><i data-lucide="triangle-alert"></i></div>
                            <div>
                                <strong>${HONEST_LOADING_DEPARTMENTS.includes(department) && (!dataLoaded || loadError) ? (loadError ? `${department} reviews are unavailable` : `Loading ${department.toLowerCase()} reviews…`) : `${getAttentionItems().length} ${department.toLowerCase()} item${getAttentionItems().length === 1 ? '' : 's'} ${getAttentionItems().length === 1 ? 'requires' : 'require'} attention`}</strong>
                                <span>${profile.focusSubtitle}</span>
                            </div>
                            <button data-section-jump="attention">
                                Review now <i data-lucide="arrow-right"></i>
                            </button>
                        </div>
                        ${renderStatCards()}
                    ` : ''}
                    ${renderProposalTable()}
                    ${section === 'overview' ? `${HONEST_LOADING_DEPARTMENTS.includes(department) ? '' : '<div style="height:22px"></div>'}${renderAttentionItems()}` : ''}
                `;
            } else if (section === 'reports' && department === 'Finance') {
                html = `<div class="welcome-row"><div><h1>Finance reports</h1><p>Download assigned review data or export a report for printing or saving as PDF.</p></div></div>
                    <section class="panel finance-reports" aria-label="Finance report exports">
                        <div class="panel-heading"><div><h2>Assigned finance reviews</h2><p>Exports include all loaded assigned reviews, regardless of search filters.</p></div></div>
                        <div class="finance-report-filters">
                            <label for="financeReportType">Report Type<select id="financeReportType"><option value="cross-department">Cross department</option><option value="executive-franchise">Executive franchise</option></select></label>
                            <label for="financeReportFrom">Period from<input id="financeReportFrom" type="date"></label>
                            <label for="financeReportTo">Period to<input id="financeReportTo" type="date"></label>
                        </div>
                        <div class="finance-report-actions">
                            <button class="csv-download-btn" type="button" id="exportFinanceReport">Download finance CSV</button>
                            <button class="primary-btn" type="button" id="exportPrintableReport">Export report</button>
                        </div>
                        <p class="finance-report-note" id="financeReportError" role="alert"></p>
                    </section>`;
            } else if (section === 'reports' && department === 'Legal') {
                html = `<div class="welcome-row"><div><h1>Legal reports</h1><p>Download assigned review data or export a report for printing or saving as PDF.</p></div></div>
                    <section class="panel legal-reports" aria-label="Legal report exports">
                        <div class="panel-heading"><div><h2>Assigned legal reviews</h2><p>Exports include all loaded assigned reviews, regardless of search filters. The period below uses each proposal's submitted date.</p></div></div>
                        <div class="legal-report-filters">
                            <label for="legalReportType">Report Type<select id="legalReportType"><option value="register">Legal Review Register</option><option value="compliance">Legal Requirements &amp; Compliance Summary</option></select></label>
                            <label for="legalReportFrom">Period from<input id="legalReportFrom" type="date"></label>
                            <label for="legalReportTo">Period to<input id="legalReportTo" type="date"></label>
                        </div>
                        <div class="legal-report-actions">
                            <button class="csv-download-btn" type="button" id="exportLegalReport">Download legal CSV</button>
                            <button class="primary-btn" type="button" id="exportLegalPrintableReport">Export report</button>
                        </div>
                        <p class="legal-report-note" id="legalReportError" role="alert"></p>
                    </section>`;
            } else if (section === 'reports' && department === 'Engineering') {
                html = `<div class="welcome-row"><div><h1>Engineering reports</h1><p>Download assigned review data or export a report for printing or saving as PDF.</p></div></div>
                    <section class="panel engineering-reports" aria-label="Engineering report exports">
                        <div class="panel-heading"><div><h2>Assigned engineering reviews</h2><p>Exports include all loaded assigned reviews, regardless of search filters. The period below uses each proposal's submitted date.</p></div></div>
                        <div class="engineering-report-filters">
                            <label for="engineeringReportType">Report Type<select id="engineeringReportType"><option value="review-register">Engineering Review Register</option><option value="readiness-summary">Technical Readiness Summary</option></select></label>
                            <label for="engineeringReportFrom">Period from<input id="engineeringReportFrom" type="date"></label>
                            <label for="engineeringReportTo">Period to<input id="engineeringReportTo" type="date"></label>
                        </div>
                        <div class="engineering-report-actions">
                            <button class="csv-download-btn" type="button" id="exportEngineeringReport">Download engineering CSV</button>
                            <button class="primary-btn" type="button" id="exportPrintableEngineeringReport">Export report</button>
                        </div>
                        <p class="engineering-report-note" id="engineeringReportError" role="alert"></p>
                    </section>`;
            } else if (section === 'progress') {
                html = renderApprovalProgress();
            } else if (section === 'attention') {
                html = `${renderIntro()}${renderAttentionItems()}`;
            } else {
                html = renderSettings();
            }

            document.getElementById('pageContent').innerHTML = html;
            if (document.getElementById('proposalRows')) renderProposalRows();
            roleConfig.backend?.afterRender?.(section, document.getElementById('pageContent'));
            updateSidebarCounts();
            B2B.icon();
        }

        function openProposal(proposalId) {
            if (savingDecision) return;
            selectedProposal = data.proposals.find(proposal => proposal.id === proposalId);
            if (!selectedProposal) return;

            document.getElementById('proposalId').textContent = selectedProposal.id;
            document.getElementById('proposalTitle').textContent = selectedProposal.site;
            document.getElementById('proposalHeaderMeta').innerHTML = `
                ${B2B.badge(escapeHtml(selectedProposal.status))}
                <span style="font-size:10px;color:#777;margin-left:7px">
                    ${escapeHtml(selectedProposal.location)} • Review deadline ${escapeHtml(selectedProposal.deadline || 'Not set')}
                </span>
            `;

            document.getElementById('proposalDetail').innerHTML = renderProposalDetail();
            // Legal's modal keeps its original (uncollapsed) layout; only Finance and
            // Engineering have been redesigned to collapse these into disclosures.
            if (department === 'Finance' || department === 'Engineering') {
                document.querySelectorAll('#proposalDetail .detail-section').forEach(section => {
                    if (!['Proposal Overview', 'Approval Progress', 'Previous Comments & Approval History'].includes(section.querySelector('h3')?.textContent)) return;
                    const details = document.createElement('details');
                    details.className = section.className;
                    const summary = document.createElement('summary');
                    summary.textContent = section.querySelector('h3').textContent;
                    details.append(summary, section.querySelector('.detail-section-body'));
                    section.replaceWith(details);
                });
            }
            B2B.openModal('proposalModal');
            B2B.icon();
            updateFinanceResult();
            updateApproveGate();
            loadUploadedDocuments(selectedProposal.id);
        }

        /**
         * Proactively disables Approve while any requirement is unresolved,
         * instead of only rejecting after Confirm Submission, and marks the
         * blocking rows so the reviewer can see which ones to fix.
         */
        function updateApproveGate() {
            const approveButton = document.querySelector('#proposalDetail .approve-btn');
            if (!approveButton) return;
            if (selectedProposal?._sample) {
                document.querySelectorAll('#proposalDetail input, #proposalDetail textarea, #proposalDetail select, #proposalDetail .decision').forEach(control => control.disabled = true);
                document.getElementById('approvalHint').textContent = 'Sample proposal for viewing only.';
                return;
            }
            const selects = document.querySelectorAll('#proposalDetail select[data-requirement]');
            let blocked = false;
            selects.forEach(select => {
                const isBlocking = BLOCKING_CHECKLIST_VALUES.includes(select.value);
                select.closest('[data-check-row]')?.classList.toggle('needs-attention', isBlocking);
                if (isBlocking) blocked = true;
            });
            if (department === 'Finance' && financeProblems().length) blocked = true;
            const hint = document.getElementById('approvalHint');
            if (hint) hint.textContent = blocked ? 'Approval blocked: resolve highlighted requirements and complete financial evidence. Revision and rejection remain available.' : 'Requirements resolved. Record your rationale before approving.';
            approveButton.disabled = blocked;
            approveButton.title = blocked
                ? 'Resolve every requirement (none may stay Not Reviewed, Needs Clarification, or Incomplete) before approving.'
                : '';
        }

        /** Lists files Business Development uploaded for this proposal (js/site-documents.js). */
        async function loadUploadedDocuments(proposalId) {
            const container = document.getElementById('uploadedDocuments');
            if (!container) return;
            if (selectedProposal?._sample) { container.innerHTML = '<p class="uploaded-documents-note">No files were uploaded with this sample proposal.</p>'; return; }
            const store = window.siteDocuments;
            if (!store) {
                container.innerHTML = '<p class="uploaded-documents-note">Uploaded documents are unavailable on this page.</p>';
                return;
            }

            container.innerHTML = '<p class="uploaded-documents-note">Loading uploaded documents…</p>';
            try {
                const hiddenNames = roleConfig.hiddenDocumentNames?.[proposalId] || [];
                const documents = (await store.listSiteDocuments(proposalId)).filter(item => !hiddenNames.includes(item.name));
                if (selectedProposal?.id !== proposalId) return; // another proposal was opened meanwhile
                uploadedDocuments = new Map(documents.map(item => [item.id, item]));
                container.innerHTML = documents.length
                    ? documents.map(item => `
                        <div class="document-row">
                            <i data-lucide="${item.type === 'application/pdf' ? 'file-text' : 'file-image'}"></i>
                            <div>
                                <strong>${escapeHtml(item.name)}</strong>
                                <small>${escapeHtml(item.category || 'Document')} • ${escapeHtml(formatBytes(item.size))} • Uploaded by ${escapeHtml(item.uploadedByName || item.uploadedBy)}</small>
                            </div>
                            ${B2B.badge('Uploaded')}
                            <button class="document-action" data-document-id="${escapeHtml(item.id)}" aria-label="Open ${escapeHtml(item.name)}">
                                <i data-lucide="eye"></i>
                            </button>
                        </div>
                    `).join('')
                    : '<p class="uploaded-documents-note">No files were uploaded with this proposal.</p>';
                B2B.icon();
            } catch (error) {
                console.error('Could not load uploaded documents:', error);
                container.innerHTML = '<p class="uploaded-documents-note">Could not load uploaded documents. Check your connection and reopen the proposal.</p>';
            }
        }

        async function openUploadedDocument(button) {
            const item = uploadedDocuments.get(button.dataset.documentId);
            if (!item || !window.siteDocuments) return;
            button.disabled = true;
            try {
                await window.siteDocuments.openSiteDocument(item);
            } catch (error) {
                console.error('Could not open document:', error);
                B2B.toast(error.code ? 'Could not open the document. Please try again.' : error.message);
            } finally {
                savingDecision = false;
                document.getElementById('confirmModal').setAttribute('aria-busy', 'false');
                button.disabled = false;
            }
        }

        /** Opens the proposal's site photo full size in a new tab. */
        async function openSitePhoto() {
            const image = selectedProposal?.image;
            if (!image) return;
            if (!image.startsWith('data:')) {
                window.open(image, '_blank', 'noopener');
                return;
            }
            // Browsers block opening data: URLs directly, so convert to a blob URL.
            const tab = window.open('', '_blank');
            try {
                const blob = await (await fetch(image)).blob();
                const url = URL.createObjectURL(blob);
                if (tab) tab.location.href = url;
                else Object.assign(document.createElement('a'), { href: url, download: `${selectedProposal.site} site photo.jpg` }).click();
                setTimeout(() => URL.revokeObjectURL(url), 60000);
            } catch (error) {
                tab?.close();
                console.error('Could not open the site photo:', error);
                B2B.toast('Could not open the site photo.');
            }
        }

        function formatBytes(bytes) {
            const size = Number(bytes) || 0;
            if (size < 1024) return `${size} B`;
            if (size < 1048576) return `${(size / 1024).toFixed(1)} KB`;
            return `${(size / 1048576).toFixed(1)} MB`;
        }

        function readFinance() {
            const values = {};
            document.querySelectorAll('[data-finance]').forEach(input => { values[input.dataset.finance] = input.value === '' ? null : Number(input.value); });
            values.evidence = document.getElementById('financeEvidence')?.value.trim() || '';
            return values;
        }
        function financeProblems() {
            const f = readFinance();
            const problems = financeFields.filter(([key]) => !Number.isFinite(f[key]) || (key !== 'annualNetReturn' && f[key] < 0) || (key === 'projectedInvestment' && f[key] <= 0)).map(([,label]) => label);
            if (!f.evidence) problems.push('Source reference and assumptions');
            if (Number.isFinite(f.availableBudget) && f.projectedInvestment > f.availableBudget) problems.push('Investment exceeds available budget');
            if (f.projectedInvestment > 0 && Number.isFinite(f.annualNetReturn) && f.annualNetReturn / f.projectedInvestment * 100 < f.hurdleRate) problems.push('Expected ROI is below the required return');
            return problems;
        }
        function renderFinanceAssessment() {
            if (department !== 'Finance') return '';
            const f = selectedProposal.financialAssessment || {};
            return `<section class="detail-section finance-assessment"><h3>Financial assessment</h3><div class="detail-section-body">
                <p>Enter figures verified against the supporting documents. Leave unknown amounts blank; enter zero only when verified. These figures and their source are saved with your decision.</p>
                <div class="info-grid">${financeFields.map(([key,label,help]) => `<label class="finance-field">${label}<input type="number" step="0.01" ${key === 'annualNetReturn' ? '' : 'min="0"'} data-finance="${key}" value="${Number.isFinite(f[key]) ? f[key] : ''}" aria-describedby="help-${key}"><small id="help-${key}">${help}</small></label>`).join('')}</div>
                <label class="finance-field">Source reference and assumptions<textarea id="financeEvidence" maxlength="1000" placeholder="Document name, version/date, budget authorization, and return assumptions">${escapeHtml(f.evidence || '')}</textarea></label>
                <p id="financeResult" role="status"></p>
            </div></section>`;
        }
        function updateFinanceResult() {
            const result = document.getElementById('financeResult');
            if (!result) return;
            const f = readFinance();
            const roi = f.projectedInvestment > 0 && Number.isFinite(f.annualNetReturn) ? (f.annualNetReturn / f.projectedInvestment * 100).toFixed(2) + '%' : 'Not available';
            const gap = Number.isFinite(f.availableBudget) && Number.isFinite(f.projectedInvestment) ? money(f.availableBudget - f.projectedInvestment) : 'Not available';
            result.textContent = roi === 'Not available' || gap === 'Not available' ? '' : `Annual ROI: ${roi}. Budget remaining after investment: ${gap}.`;
        }
        function renderProposalDetail() {
            const requirements = roleRequirements;
            const savedChecklist = selectedProposal.checklists?.[department] || {};
            const currentStage = data.progress.indexOf(selectedProposal.stage);

            return `
                <div class="detail-grid">
                    <div>
                        <section class="detail-section">
                            <h3>Proposal Overview</h3>
                            <div class="detail-section-body info-grid">
                                <div class="info-item full"><span>Address</span><strong>${escapeHtml(selectedProposal.address)}</strong></div>
                                ${selectedProposal.referenceLocation ? `<div class="info-item full"><span>Reference map pin</span><strong><a href="https://www.openstreetmap.org/?mlat=${selectedProposal.latitude}&mlon=${selectedProposal.longitude}#map=18/${selectedProposal.latitude}/${selectedProposal.longitude}" target="_blank" rel="noopener noreferrer">View Bocaue reference location</a></strong><span>User-selected reference landmark; the proposed property has not been verified.</span></div>` : ''}
                                <div class="info-item"><span>Proposed Opening</span><strong>${escapeHtml(selectedProposal.opening)}</strong></div>
                                <div class="info-item"><span>Business Development Officer</span><strong>${escapeHtml(selectedProposal.submittedBy)}</strong></div>
                                <div class="info-item"><span>Overall site viability (not financial ROI)</span><strong class="score-large">${escapeHtml(selectedProposal.score)}%</strong></div>
                                <div class="info-item"><span>Classification</span><strong>${escapeHtml(selectedProposal.classification)}</strong></div>
                                <div class="info-item full"><span>Strengths</span><strong>${escapeHtml(selectedProposal.strengths)}</strong></div>
                                <div class="info-item full"><span>Risks</span><strong>${escapeHtml(selectedProposal.risks)}</strong></div>
                                <div class="info-item full"><span>Recommendations</span><strong>${escapeHtml(selectedProposal.recommendations)}</strong></div>
                            </div>
                        </section>

                        <section class="detail-section">
                            <h3>Site & Lease Financials</h3>
                            <div class="detail-section-body info-grid">
                                ${selectedProposal.monthlyRent ? `
                                    <div class="info-item"><span>Monthly Rent</span><strong>${money(selectedProposal.monthlyRent)}</strong></div>
                                    <div class="info-item"><span>Annual Lease Exposure</span><strong>${money(selectedProposal.annualLeaseExposure)}</strong></div>
                                    <div class="info-item"><span>Lease Term</span><strong>${escapeHtml(selectedProposal.leaseTerm || 'Not provided')}</strong></div>
                                    <div class="info-item"><span>AI lease assessment (not ROI)</span><strong>${selectedProposal.leaseAffordabilityScore != null ? `${escapeHtml(selectedProposal.leaseAffordabilityScore)}%` : 'Not scored'}</strong></div>
                                    <div class="info-item"><span>Floor / Lot Area</span><strong>${selectedProposal.floorArea || '—'} sqm / ${selectedProposal.lotArea || '—'} sqm</strong></div>
                                    <div class="info-item"><span>Property Type</span><strong>${escapeHtml(selectedProposal.propertyType || 'Not provided')}</strong></div>
                                ` : `
                                    <div class="info-item full"><strong>Business Development has not submitted lease or property figures for this proposal yet.</strong></div>
                                `}
                            </div>
                        </section>

                        ${renderFinanceAssessment()}
                        <section class="detail-section">
                            <h3>${department} Requirements Checklist</h3>
                            <div class="detail-section-body checklist">
                                ${requirements.map(requirement => {
                                    const chosen = savedChecklist[requirement] || 'Not Reviewed';
                                    return `
                                    <div class="check-row" data-check-row>
                                        <strong style="flex:1">${escapeHtml(requirement)}</strong>
                                        <select aria-label="${escapeHtml(requirement)} status" data-requirement="${escapeHtml(requirement)}">
                                            ${CHECKLIST_OPTIONS.map(option => `
                                                <option ${option === chosen ? 'selected' : ''}>${option}</option>
                                            `).join('')}
                                        </select>
                                    </div>
                                `;
                                }).join('')}
                            </div>
                        </section>

                        <section class="detail-section decision-box">
                            <h3>Approval Decision</h3>
                            <div class="detail-section-body">
                                <label for="decisionRemarks">Remarks</label>
                                <textarea id="decisionRemarks"
                                    maxlength="1000" required aria-describedby="decisionError approvalHint" placeholder="Explain your decision or list the changes needed..."></textarea>
                                <p id="decisionError" style="font-size:10px;color:var(--red);min-height:15px"></p>
                                <p id="approvalHint" role="status"></p><p>To amend a saved decision, submit a new decision with your reason. Earlier decisions remain in the history.</p><div class="decision-actions">
                                    <button class="approve-btn decision" data-decision="Approved">Approve</button>
                                    <button class="revision-btn decision" data-decision="Revision Requested">Request Revision</button>
                                    <button class="reject-btn decision" data-decision="Rejected">Reject</button>
                                </div>
                            </div>
                        </section>
                    </div>

                    <div>
                        <section class="detail-section">
                            <h3>Supporting Documents</h3>
                            <div class="detail-section-body document-list">
                                ${selectedProposal.image && !(roleConfig.hiddenSitePhotoIds || []).includes(selectedProposal.id) ? `
                                    <div class="document-row">
                                        <img class="document-thumb" src="${escapeHtml(selectedProposal.image)}"
                                            alt="${escapeHtml(selectedProposal.site)} site photo">
                                        <div>
                                            <strong>Site Photo</strong>
                                            <small>Image • Submitted with the proposal</small>
                                        </div>
                                        ${B2B.badge('Uploaded')}
                                        <button class="document-action" data-site-photo="true" aria-label="View site photo">
                                            <i data-lucide="eye"></i>
                                        </button>
                                    </div>
                                ` : ''}
                                ${selectedProposal.documents.map(document => `
                                    <div class="document-row">
                                        <i data-lucide="file-text"></i>
                                        <div>
                                            <strong>${escapeHtml(document[0])}</strong>
                                            <small>${escapeHtml(document[1])} • Uploaded ${escapeHtml(document[2])}</small>
                                        </div>
                                        ${B2B.badge(escapeHtml(document[3]))}
                                        <button class="document-action" aria-label="View ${escapeHtml(document[0])}">
                                            <i data-lucide="eye"></i>
                                        </button>
                                    </div>
                                `).join('')}
                                <div class="uploaded-documents" id="uploadedDocuments"></div>
                            </div>
                        </section>

                        <section class="detail-section">
                            <h3>Approval Progress</h3>
                            <div class="detail-section-body progress-list">
                                ${data.progress.map((stage, index) => {
                                    const status = index < currentStage
                                        ? 'Completed'
                                        : index === currentStage ? selectedProposal.status : 'Pending';
                                    const icon = status === 'Completed' ? 'check' : 'circle';
                                    const tone = status === 'Completed'
                                        ? 'complete'
                                        : /Rejected|Overdue/.test(status) ? 'danger' : '';
                                    return `
                                        <div class="progress-row">
                                            <span class="progress-icon ${tone}"><i data-lucide="${icon}"></i></span>
                                            <div><strong>${escapeHtml(stage)}</strong><small>${escapeHtml(status)}</small></div>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        </section>

                        <section class="detail-section">
                            <h3>Previous Comments & Approval History</h3>
                            <div class="detail-section-body history-list">
                                ${selectedProposal.history.map(history => `
                                    <div class="history-row">
                                        <span class="history-marker"><i data-lucide="message-square"></i></span>
                                        <div>
                                            <strong>${escapeHtml(history[0])} — ${escapeHtml(history[1])}</strong>
                                            <p>${escapeHtml(history[3])}</p>
                                            <small>${escapeHtml(history[2])} • ${escapeHtml(history[4])}</small>
                                        </div>
                                        ${B2B.badge(escapeHtml(history[2]))}
                                    </div>
                                `).join('')}
                            </div>
                        </section>
                    </div>
                </div>
            `;
        }

        function beginDecision(decision) {
            if (savingDecision) return;
            if (selectedProposal?._sample) { B2B.toast('Sample proposals are read-only.'); return; }
            if (decision === 'Approved') {
                updateApproveGate();
                if (document.querySelector('#proposalDetail .approve-btn').disabled) { document.getElementById('approvalHint').scrollIntoView({block: 'center'}); return; }
            }
            const remarks = document.getElementById('decisionRemarks').value.trim();

            // Approving carries at least as much exposure as rejecting or
            // requesting revision -- all three now require a stated rationale.
            if (!remarks) {
                document.getElementById('decisionError').textContent =
                    'Remarks are required to record a decision.';
                return;
            }

            const checklist = {};
            document.querySelectorAll('#proposalDetail select[data-requirement]').forEach(select => {
                checklist[select.dataset.requirement] = select.value;
            });

            pendingDecision = { status: decision, remarks, checklist, ...(department === 'Finance' ? {financialAssessment: readFinance()} : {}) };

            const exposure = selectedProposal.monthlyRent
                ? ` This proposal carries ${money(selectedProposal.annualLeaseExposure)} in annual lease exposure.`
                : '';
            const confirmVerb = { Approved: 'Approval', 'Revision Requested': 'Revision Request', Rejected: 'Rejection' }[decision] || decision;
            document.getElementById('confirmTitle').textContent = `Confirm ${confirmVerb}?`;
            const confirmError = document.getElementById('confirmError');
            if (confirmError) confirmError.textContent = '';
            if (department === 'Finance') {
                document.getElementById('confirmDecision').textContent = { Approved: 'Save approval', 'Revision Requested': 'Save revision request', Rejected: 'Save rejection' }[decision];
            }
            document.getElementById('confirmMessage').textContent =
                `This will record your ${department} department decision for `
                + `${selectedProposal.site} and add it to the approval history.${exposure}` + (department === 'Finance' && Number.isFinite(pendingDecision.financialAssessment.projectedInvestment) ? ` Projected investment: ${money(pendingDecision.financialAssessment.projectedInvestment)}.` : '');
            B2B.openModal('confirmModal');
        }

        async function saveDecisionToBackend() {
            if (savingDecision) return;
            if (selectedProposal?._sample) { B2B.toast('Sample proposals are read-only.'); return; }
            const backend = roleConfig.backend;
            if (!backend) {
                B2B.toast('Loading sample proposals. Try again in a moment.');
                return;
            }

            const button = document.getElementById('confirmDecision');
            const label = button.textContent;
            const submittedDecision = pendingDecision;
            const submittedProposal = selectedProposal;
            const confirmError = document.getElementById('confirmError');
            if (confirmError) confirmError.textContent = '';
            savingDecision = true;
            document.getElementById('confirmModal').setAttribute('aria-busy', 'true');
            button.disabled = true;
            button.textContent = 'Saving…';
            let result;
            try {
                result = await backend.saveDecision({
                    proposal: submittedProposal,
                    department,
                    requirements: roleRequirements,
                    ...submittedDecision
                });
            } catch (error) {
                console.error('Could not save the department decision:', error);
                updateApproveGate();
                const message = backend.describeError?.(error) || 'Could not save the decision. Your entries are preserved. Try saving again.';
                if (confirmError) confirmError.textContent = message;
                document.getElementById('decisionError').textContent = message;
                B2B.toast(backend.describeError?.(error) || 'Could not save the decision. Please try again.', 'error');
                return; // keep both modals open so the reviewer can retry
            } finally {
                savingDecision = false;
                document.getElementById('confirmModal').setAttribute('aria-busy', 'false');
                button.disabled = false;
                button.textContent = label;
            }

            B2B.closeModal('confirmModal');
            B2B.closeModal('proposalModal');
            const decisionMessage = (result?.message || `Proposal ${pendingDecision.status.toLowerCase()} successfully.`) + (department === 'Finance' && Number.isFinite(pendingDecision.financialAssessment.projectedInvestment) ? ` Investment: ${money(pendingDecision.financialAssessment.projectedInvestment)}.` : '');
            B2B.toast(decisionMessage);
            if(typeof window!=='undefined'&&window.B2BNotify)window.B2BNotify({ title: decisionMessage, icon: 'badge-check', section: 'proposals' });
            pendingDecision = null;
            // The backend's live listener calls refresh() with the saved state.
        }

        function saveDecision() {
            if (savingDecision || !selectedProposal || !pendingDecision) return;
            if (roleConfig.persistent) {
                saveDecisionToBackend();
                return;
            }

            selectedProposal.status = pendingDecision.status;
            selectedProposal.history.push([
                department,
                user.name,
                pendingDecision.status,
                pendingDecision.remarks,
                'Jul 21, 2026, 11:30 AM'
            ]);

            B2B.closeModal('confirmModal');
            B2B.closeModal('proposalModal');
            renderSection(activeSection);
            B2B.toast(`Proposal ${pendingDecision.status.toLowerCase()} successfully.`);
            pendingDecision = null;
        }

        function bindPageEvents() {
            // Capture before shared modal handlers so a pending save cannot be dismissed.
            document.addEventListener('click', event => {
                if (!savingDecision) return;
                if (event.target.closest('[data-close-modal]') || event.target.classList.contains('modal')) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                }
            }, true);
            document.addEventListener('keydown', event => {
                if (savingDecision && event.key === 'Escape') {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                }
            }, true);
            document.addEventListener('click', event => {
                const reviewButton = event.target.closest('.proposal-review');
                if (reviewButton) openProposal(reviewButton.dataset.id);

                const sectionJump = event.target.closest('[data-section-jump]');
                if (sectionJump) {
                    document.querySelector(
                        `.nav-item[data-section="${sectionJump.dataset.sectionJump}"]`
                    )?.click();
                }

                const decisionButton = event.target.closest('.decision');
                if (decisionButton) beginDecision(decisionButton.dataset.decision);

                const documentButton = event.target.closest('.document-action');
                if (documentButton?.dataset.sitePhoto) {
                    openSitePhoto();
                } else if (documentButton?.dataset.documentId) {
                    openUploadedDocument(documentButton);
                } else if (documentButton) {
                    B2B.toast('This is a sample document; no file is attached. Uploaded files are listed below it.');
                }

                const settingsButton = event.target.closest('.save-settings');
                if (settingsButton) {
                    if (roleConfig.backend?.saveSettings) roleConfig.backend.saveSettings(settingsButton);
                    else B2B.toast('Settings applied for this page only.');
                }
            });

            document.addEventListener('input', event => {
                if (event.target.matches('[data-finance], #financeEvidence, [data-requirement]')) { updateFinanceResult(); updateApproveGate(); }
                if (event.target.matches('#tableSearch, #statusFilter, #locationFilter')) {
                    applyFilters();
                }
            });

            document.addEventListener('change', event => {
                if (event.target.matches('[data-requirement]')) updateApproveGate();
                if (event.target.id === 'sortFilter') renderProposalRows();
            });

            document.getElementById('globalSearch').addEventListener('input', applyFilters);
            document.getElementById('confirmDecision').addEventListener('click', saveDecision);
        }
    }

    return { initialize };
})();
