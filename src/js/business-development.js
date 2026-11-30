/* ==========================================================
   BEE-TO-BEE OPERATIONS
   BUSINESS DEVELOPMENT OFFICER DASHBOARD LOGIC

   Enhanced Version:
   - Dashboard rendering
   - Navigation
   - Site applications
   - Location intelligence
   - Leaflet map
   - Pin placement
   - Viability scoring

========================================================== */

// Demo map search resolves only sample commercial sites already in the register.
// No geocoding or viability API request is made for sample records.
function demoMapFetch(url){
    const request=new URL(url,location.href);
    const sites=window.businessDevelopmentData?.applications || [];
    const asPlace=site=>({
        lat:String(site.latitude),lon:String(site.longitude),
        display_name:site.formattedAddress || site.siteName,
        address:{city:site.municipality,state:site.province,municipality:site.municipality,province:site.province}
    });
    let result;
    if(request.pathname.endsWith('/search')){
        const term=(request.searchParams.get('q')||'').replace(/,?\s*Philippines\s*$/i,'').toLowerCase().trim();
        result=sites.filter(site=>`${site.siteName} ${site.municipality} ${site.province}`.toLowerCase().includes(term)).slice(0,5).map(asPlace);
    }else{
        const lat=Number(request.searchParams.get('lat')),lon=Number(request.searchParams.get('lon'));
        const nearest=sites.map(site=>({site,distance:Math.hypot(Number(site.latitude)-lat,Number(site.longitude)-lon)})).sort((a,b)=>a.distance-b.distance)[0];
        result=nearest?.distance<0.05?asPlace(nearest.site):{};
    }
    return Promise.resolve({ok:true,status:200,json:async()=>result});
}


document.addEventListener("DOMContentLoaded", () => {

    initializeDashboard();

});



/* ==========================================================
   INITIALIZE DASHBOARD
========================================================== */


async function initializeDashboard(){

    if(!window.businessDevelopmentData){

        console.error(
            "Business Development Data not found."
        );

        return;

    }


    const content = document.getElementById("pageContent");
    if(content) content.innerHTML = `<p role="status">Loading site applications…</p>`;
    try {
        if(!window.bdBackend) throw new Error("Site service is unavailable.");
        await window.bdBackend.ready;
    } catch(error) {
        window.bdLoadState = 'error';
        if(content) content.innerHTML = `<section class="dashboard-section"><h1>Site applications unavailable</h1><p role="alert">${escapeProposalHtml(error.message)} No offline records are being shown.</p><button id="bdRetry" class="primary-btn">Retry loading</button></section>`;
        document.getElementById('bdRetry')?.addEventListener('click',async()=>{
            if(!window.bdBackend){location.reload();return;}
            window.bdBackend.ready=window.bdBackend.reload();
            await initializeDashboard();
        });
        return;
    }


    loadUserProfile();
    document.getElementById("applicationCount").textContent=businessDevelopmentData.applications.length;
    const archiveCount=document.getElementById("bdArchiveCount");if(archiveCount)archiveCount.textContent=businessDevelopmentData.archives.length;


    if(!window.bdShellInitialized) B2B.initShell({

        onNavigate: handleNavigation

    });


    window.bdShellInitialized=true;
    renderOverview();
    window.bdSyncNavigation?.("overview");

    B2B.icon();

bindNewSiteProposalButton();

bindSiteCardInteractions();

}





/* ==========================================================
   LOAD USER PROFILE
========================================================== */


function loadUserProfile(){

    // Prefer the signed-in account (set by login.js) over the bundled demo profile.
    let signedIn = null;
    try{ signedIn = JSON.parse(localStorage.getItem("loggedInUser") || "null"); }catch{}

    const user = {
        ...businessDevelopmentData.user,
        ...(signedIn?.name ? {
            name:signedIn.name,
            initials:signedIn.name.split(/\s+/).filter(Boolean).map(part=>part[0]).slice(0,2).join("").toUpperCase()
        } : {})
    };


    const name =
    document.getElementById("userName");


    const role =
    document.getElementById("userRole");


    const initials =
    document.getElementById("userInitials");



    if(name)
        name.textContent = user.name;



    if(role)
        role.textContent = user.role;



    if(initials)
        initials.textContent = user.initials;


}



/* ==========================================================
   SHARED SITE CARDS + COMPLETE SITE DETAILS
========================================================== */


function siteScore(value){
    return value === null || value === undefined || !Number.isFinite(Number(value)) ? "—" : `${Number(value)}%`;
}

// Site IDs must follow the SP-YYYY-NNN convention shared by every department page
// (department head, executive, legal, finance, operations). The register treats the
// Firestore document ID as the site's identity across all personas, so a differently
// shaped ID here reads as a different, longer site ID once it reaches the register.
function nextSiteId(){
    const year=new Date().getFullYear();
    const prefix=`SP-${year}-`;
    const used=[...businessDevelopmentData.applications,...businessDevelopmentData.archives]
        .map(site=>site.id)
        .filter(id=>typeof id==="string"&&id.startsWith(prefix))
        .map(id=>Number(id.slice(prefix.length)))
        .filter(Number.isFinite);
    const next=(used.length?Math.max(...used):0)+1;
    return `${prefix}${String(next).padStart(5,"0")}`;
}


function getRecommendationContext(siteId){
    const groups = businessDevelopmentData.recommendations || {};
    const labels = {
        highPotential: "High Potential",
        needsValidation: "Needs Validation",
        rejected: "Not Recommended"
    };

    for(const [group,items] of Object.entries(groups)){
        const match = items.find(item=>item.id === siteId);
        if(match) return {...match,label:labels[group] || "Recommendation"};
    }

    return null;
}


function getSiteRecord(siteId){
    const application = businessDevelopmentData.applications.find(site=>site.id === siteId);
    const archive = businessDevelopmentData.archives.find(site=>site.id === siteId);
    const recommendation = getRecommendationContext(siteId);

    if(!application && !archive) return null;

    return {
        ...(archive || {}),
        ...(application || {}),
        archiveReason:archive?.reason || "",
        archivedDate:archive?.archivedDate || "",
        recommendationReason:recommendation?.reason || "",
        recommendationLabel:recommendation?.label || ""
    };
}


// Editable only while every department still shows the default "Pending Review":
// once a department has acted, the proposal they reviewed must stay exactly as reviewed.
function canEditApplication(site){
    if(!site || site.archivedDate) return false;
    const workflow = site.workflowStatus || {};
    return ["legal","engineering","finance","operations"].every(dept=>!workflow[dept] || workflow[dept] === "Pending Review");
}


function siteImageMarkup(site){
    if(site.image){
        return `<img class="site-photo" src="${escapeProposalHtml(site.image)}" alt="${escapeProposalHtml(site.location)} site">`;
    }

    return `<div class="site-photo-placeholder"><i data-lucide="image"></i><span>Site image not available</span></div>`;
}


function siteCardTemplate(site,options={}){
    const context = options.context || "application";
    const status = options.status || site.status || "Pending Review";
    const insight = options.insight || site.recommendation || "No assessment recommendation is recorded.";
    const dateLabel = context === "archive" ? "Archived" : "Submitted";
    const dateValue = context === "archive" ? (site.archivedDate || "Not recorded") : (site.submittedDate || "Not recorded");
    const establishments = site.businessProfile?.nearbyEstablishments || [];

    return `
        <article class="application-card site-card-action ${escapeProposalHtml(context)}-site-card"
            data-site-id="${escapeProposalHtml(site.id)}" tabindex="0" role="button"
            aria-label="View complete details for ${escapeProposalHtml(site.location)}">
            ${siteImageMarkup(site)}
            <div class="card-top">
                <span class="site-id">${escapeProposalHtml(site.id)}</span>
                ${B2B.badge(escapeProposalHtml(status))}
            </div>
            <h3>${escapeProposalHtml(site.siteName || site.location)}</h3>
            <p>${escapeProposalHtml(site.municipality || "Location details not recorded")}</p>
            <div class="site-card-facts">
                <div><span>Site Type</span><strong>${escapeProposalHtml(site.category || "Expansion Proposal")}</strong></div>
                <div><span>${dateLabel}</span><strong>${escapeProposalHtml(dateValue)}</strong></div>
                <div><span>Target Market</span><strong>${escapeProposalHtml(site.businessProfile?.marketSegment || "Under evaluation")}</strong></div>
                <div><span>Nearby Drivers</span><strong>${establishments.length ? `${establishments.length} identified` : "Under evaluation"}</strong></div>
            </div>
            <div class="site-card-insight">
                <span>${context === "archive" ? "Archive Reason" : context === "recommendation" ? "Recommendation Basis" : "Site Recommendation"}</span>
                <p>${escapeProposalHtml(insight)}</p>
            </div>
            <div class="score">
                <strong>${siteScore(site.aiAnalysis?.score ?? site.score)}</strong>
                <span>Site Viability Score</span>
            </div>
            <div class="card-click-hint"><span>View complete site profile</span><i data-lucide="arrow-up-right"></i></div>
        </article>`;
}


function scoreMetric(label,value){
    return `<div class="site-score-metric"><span>${escapeProposalHtml(label)}</span><strong>${siteScore(value)}</strong><div><span style="width:${Number.isFinite(Number(value)) ? Math.max(0,Math.min(100,Number(value))) : 0}%"></span></div></div>`;
}


function openSiteDetails(siteId){
    const site = getSiteRecord(siteId);
    if(!site) return;
    currentDetailSite = site;

    const analysis = site.aiAnalysis || {};
    const profile = site.businessProfile || {};
    const establishments = profile.nearbyEstablishments || [];
    const workflow = site.workflowStatus || {};
    const status = site.archivedDate ? "Archived" : (site.status || site.recommendationLabel || "Pending Review");
    const mainRecommendation = site.recommendationReason || site.archiveReason || site.recommendation || "No recommendation has been recorded.";
    const editable = canEditApplication(site);
    const recordActions=document.getElementById('bdRecordActions');
    if(recordActions) recordActions.hidden=!!site.archivedDate;
    const recommendation=getRecommendationContext(site.id);
    const groupInput=document.getElementById('bdRecommendationGroup');
    const reasonInput=document.getElementById('bdRecordReason');
    if(groupInput) groupInput.value=recommendation?.group||'';
    if(reasonInput) reasonInput.value=recommendation?.reason||'';
    const editButton = document.getElementById("editProposalBtn");
    const lockedNote = document.getElementById("editProposalLockedNote");
    if(editButton) editButton.hidden = !editable;
    if(lockedNote) lockedNote.hidden = editable || !!site.archivedDate;

    document.getElementById("siteId").textContent = site.id;
    document.getElementById("siteTitle").textContent = site.siteName || site.location;
    document.getElementById("siteHeaderMeta").innerHTML = `${B2B.badge(escapeProposalHtml(status))} <span class="site-modal-location">${escapeProposalHtml(site.municipality || "Location not recorded")} • ${escapeProposalHtml(site.category || "Expansion Proposal")}</span>`;
    document.getElementById("siteDetail").innerHTML = `
        <div class="site-detail-hero">
            ${siteImageMarkup(site)}
            <div class="site-detail-score">
                <span>Site Viability Score</span>
                <strong>${siteScore(analysis.score ?? site.score)}</strong>
                <p>${analysis.evaluated === false ? "Evaluation is still pending." : "Calculated from market, access, competition, and lease indicators."}</p>
            </div>
        </div>
        ${site.archivedDate ? `<div class="site-detail-alert"><i data-lucide="archive"></i><div><strong>Archived ${escapeProposalHtml(site.archivedDate)}</strong><p>${escapeProposalHtml(site.archiveReason)}</p></div></div>` : ""}
        <div class="detail-grid site-detail-grid">
            <div>
                <section class="detail-section">
                    <h3>Site Profile</h3>
                    <div class="detail-section-body info-grid">
                        <div class="info-item"><span>Application ID</span><strong>${escapeProposalHtml(site.id)}</strong></div>
                        <div class="info-item"><span>Current Status</span><strong>${escapeProposalHtml(status)}</strong></div>
                        <div class="info-item full"><span>Proposed Location</span><strong>${escapeProposalHtml(site.location)}</strong></div>
                        <div class="info-item"><span>Municipality</span><strong>${escapeProposalHtml(site.municipality || "Not recorded")}</strong></div>
                        <div class="info-item"><span>Site Type</span><strong>${escapeProposalHtml(site.category || "Expansion Proposal")}</strong></div>
                        <div class="info-item"><span>Submitted Date</span><strong>${escapeProposalHtml(site.submittedDate || "Not recorded")}</strong></div>
                        <div class="info-item"><span>Submitted By</span><strong>${escapeProposalHtml(site.submittedBy || "Business Development")}</strong></div>
                    </div>
                </section>
                <section class="detail-section">
                    <h3>Site Viability Breakdown</h3>
                    <div class="detail-section-body site-score-grid">
                        ${scoreMetric("Demographics",analysis.demographics)}
                        ${scoreMetric("Customer Traffic",analysis.traffic)}
                        ${scoreMetric("Competitor Position",analysis.competitors)}
                        ${scoreMetric("Accessibility",analysis.accessibility)}
                        ${scoreMetric("Lease Affordability",analysis.lease)}
                    </div>
                </section>
                <section class="detail-section">
                    <h3>Assessment Recommendation</h3>
                    <div class="detail-section-body site-recommendation-detail">
                        <i data-lucide="sparkles"></i>
                        <div><strong>${escapeProposalHtml(site.recommendationLabel || (status === "Archived" ? "Archive Decision" : "Site Assessment"))}</strong><p>${escapeProposalHtml(mainRecommendation)}</p>${site.recommendation && mainRecommendation !== site.recommendation ? `<small>Full assessment: ${escapeProposalHtml(site.recommendation)}</small>` : ""}</div>
                    </div>
                </section>
            </div>
            <div>
                <section class="detail-section">
                    <h3>Business & Market Profile</h3>
                    <div class="detail-section-body info-grid">
                        <div class="info-item full"><span>Estimated Customers</span><strong>${escapeProposalHtml(profile.estimatedCustomers || "Under evaluation")}</strong></div>
                        <div class="info-item full"><span>Target Market</span><strong>${escapeProposalHtml(profile.marketSegment || "Under evaluation")}</strong></div>
                    </div>
                    <div class="detail-section-body site-driver-list">
                        <span>Nearby Commercial Drivers</span>
                        ${establishments.length ? establishments.map(item=>`<div><i data-lucide="map-pin"></i><strong>${escapeProposalHtml(item)}</strong></div>`).join("") : `<p>No nearby-establishment details have been recorded.</p>`}
                    </div>
                </section>
                <section class="detail-section">
                    <h3>Department Workflow</h3>
                    <div class="detail-section-body progress-list">
                        ${Object.entries({"Business Development Review":workflow.departmentReview || "Completed","Legal Review":workflow.legal,"Engineering Review":workflow.engineering,"Finance Review":workflow.finance,"Operations Review":workflow.operations}).map(([label,value])=>`<div class="progress-row"><span class="progress-icon"><i data-lucide="circle"></i></span><div><strong>${label}</strong><small>${escapeProposalHtml(value || "Not available")}</small></div>${B2B.badge(escapeProposalHtml(value || "Not available"))}</div>`).join("")}
                    </div>
                </section>
            </div>
        </div>`;

    document.getElementById('siteDetail').insertAdjacentHTML('beforeend',`<section class="detail-section"><h3>Location and supporting evidence</h3><div class="detail-section-body"><p>Site name: ${escapeProposalHtml(site.siteName || 'Not available')}</p><p>Selected address: ${escapeProposalHtml(site.formattedAddress || site.location)}</p><p>Province / Region: ${escapeProposalHtml(site.province || 'Not available')} · Coordinates: ${escapeProposalHtml(site.latitude ?? 'Not available')}, ${escapeProposalHtml(site.longitude ?? 'Not available')}</p><div id="bdDocuments" role="status">Loading attached evidence…</div></div></section>`);
    window.bdLoadDocuments?.(site.id);
    B2B.openModal("siteModal");
    B2B.icon();
}


function bindSiteCardInteractions(){
    if(document.body.dataset.siteCardsBound === "true") return;
    document.body.dataset.siteCardsBound = "true";

    document.getElementById('saveBdRecommendation')?.addEventListener('click',async()=>{
        const group=document.getElementById('bdRecommendationGroup').value;
        const reason=document.getElementById('bdRecordReason').value.trim();
        if(!group){B2B.toast('Choose a recommendation group.');return;}
        if(!reason){B2B.toast('Enter a recommendation reason.');return;}
        const next=structuredClone(businessDevelopmentData.recommendations||{});
        Object.keys(next).forEach(key=>{next[key]=(next[key]||[]).filter(item=>item.id!==currentDetailSite?.id);});
        next[group]=[...(next[group]||[]),{id:currentDetailSite.id,reason}];
        try{await window.bdBackend.saveRecommendations(next);renderRecommendations();B2B.toast('Sample recommendation applied for this page only.');}
        catch(error){B2B.toast(error.message||'Could not save recommendation.');}
    });
    document.getElementById('archiveBdSite')?.addEventListener('click',async()=>{
        const reason=document.getElementById('bdRecordReason').value.trim();
        if(!reason){B2B.toast('Enter an archive reason.');return;}
        try{await window.bdBackend.archiveSite(currentDetailSite.id,reason);B2B.closeModal('siteModal');renderArchives();B2B.toast('Sample site archived for this page only.');}
        catch(error){B2B.toast(error.message||'Could not archive site.');}
    });

    document.addEventListener("click",event=>{
        const card = event.target.closest(".site-card-action");
        if(card) openSiteDetails(card.dataset.siteId);
    });

    document.addEventListener("keydown",event=>{
        const card = event.target.closest(".site-card-action");
        if(!card || !["Enter"," "].includes(event.key)) return;
        event.preventDefault();
        openSiteDetails(card.dataset.siteId);
    });
}





/* ==========================================================
   OVERVIEW DASHBOARD
========================================================== */


function renderOverview(){


const content =
document.getElementById("pageContent");


const records = businessDevelopmentData.applications;
const stats = {totalApplications:records.length, approvedSites:records.filter(r=>r.status==='Approved').length,
    pendingAnalysis:records.every(r=>typeof r.aiAnalysis?.evaluated==='boolean') ? records.filter(r=>r.aiAnalysis.evaluated===false).length : '—'};
const attention = BDUI.attention(records);


const applications =
businessDevelopmentData.applications;



content.innerHTML = `


<div class="page-header">


<div>


<p class="eyebrow">
BUSINESS DEVELOPMENT
</p>


<h1>
Site Expansion Overview
</h1>


<p class="subtitle">
Monitor proposed locations,
market viability, and expansion opportunities.
</p>


</div>


<button class="primary-btn" id="newSiteProposalBtn" type="button">
<i data-lucide="plus"></i>
New Site Proposal
</button>


</div>





<div class="stats-grid">


${

[
["map","Total Applications",stats.totalApplications],
["badge-check","Approved Applications",stats.approvedSites],
["file-clock","Needs Attention",attention.length],
["clock","Awaiting Assessment",stats.pendingAnalysis]

]

.map(item=>`


<div class="stat-card">


<div class="stat-icon">

<i data-lucide="${item[0]}"></i>

</div>


<div>

<span>
${item[1]}
</span>


<h2>
${item[2]}
</h2>


</div>


</div>


`).join("")


}



</div>





<div class="alert-banner"><div class="alert-icon"><i data-lucide="clipboard-list"></i></div><div><strong>${attention.length ? attention.length + (attention.length===1 ? ' application needs attention' : ' applications need attention') : 'No recorded attention items'}</strong><span>Based on recorded incomplete requirements, revisions, and pending applications without an update for 30 days.</span></div></div>
<section class="bd-attention-grid" aria-label="Applications needing attention">${attention.map(({record,reasons,status})=>`<article class="bd-attention-card"><i data-lucide="file-warning"></i><span class="bd-status">${escapeProposalHtml(status)}</span><h2>${escapeProposalHtml(record.siteName || record.location)}</h2><p>${reasons.map(escapeProposalHtml).join(' ')}</p><button class="review-btn" data-bd-review="${escapeProposalHtml(record.id)}">Review Item</button></article>`).join('')}</section>
<div class="dashboard-section">

<div class="section-header">


<h2>
Recent Site Applications
</h2>


</div>



<div class="application-grid">


${

applications.length ? applications.slice(0,4).map(site=>siteCardTemplate(site,{context:"overview"})).join("") : `<p class="bd-empty">No site applications have been recorded. Start a new proposal to submit a site.</p>`


}



</div>


</div>


`;


B2B.icon();


}

/* ==========================================================
   NAVIGATION
========================================================== */


function handleNavigation(section){



    
    
    
    window.bdSyncNavigation?.(section);
    switch(section){
    
    
    case "overview":
    
    renderOverview();
    
    break;
    
    
    
    case "applications":
    
    renderApplications();
    
    break;
    
    
    
    case "analysis":
    
    renderAnalysis();
    
    break;
    
    
    
    case "recommendations":
    
    renderRecommendations();
    
    break;
    
    
    
    case "archives":
    
    renderArchives();
    
    break;


    case "reports":
    window.renderBDReports();
    break;

    case "settings":

    renderBusinessSettings();

    break;
    
    
    
    default:
    
    renderOverview();
    
    
    }
    
    
    
    bindNewSiteProposalButton();
    B2B.icon();
    
    
    }
    
    
    
    
    
    /* ==========================================================
       SITE APPLICATIONS
       WITH PHOTO VISUALIZATION
    ========================================================== */
    
    
    function renderApplications(){
    
    
    const content =
    document.getElementById("pageContent");
    
    
    
    content.innerHTML = `
    
    
    <div class="page-header bd-application-header">
    
    
    <div>
    
    <p class="eyebrow">
    SITE APPLICATIONS
    </p>
    
    
    <h1>
    Proposed Expansion Sites
    </h1>
    
    
    <p class="subtitle">
    Review locations, supporting evidence, and recorded viability results.
    </p>
    
    
    </div>
    <button class="primary-btn" id="newSiteProposalBtn" type="button"><i data-lucide="plus"></i>New Site Proposal</button>
    
    
    </div>
    
    
    
    
    <div class="application-grid">
    
    
    ${
    
    businessDevelopmentData.applications.length ? businessDevelopmentData.applications.map(site=>siteCardTemplate(site,{context:"application"})).join("") : `<p class="bd-empty">No site applications have been recorded.</p>`
    
    
    }
    
    
    </div>
    
    
    `;
    
    
    
    bindNewSiteProposalButton();
    B2B.icon();
    
    
    }
    
    
    
    
    
    /* ==========================================================
       VIABILITY ANALYSIS PAGE
    ========================================================== */
    
    
    function renderAnalysis(){
    
    
    const content =
    document.getElementById("pageContent");
    
    
    
    content.innerHTML = `
    
    
    <div class="page-header">
    
    
    <div>
    
    
    <p class="eyebrow">
    VIABILITY ANALYSIS
    </p>
    
    
    <h1>
    Site Viability Evaluation
    </h1>
    
    
    <p class="subtitle">Search a location or drop a map pin, add the basic property and lease details, and get an instant, fully transparent viability score — the same scoring used for Proposed Expansion Sites.</p>


    </div>


    </div>





    <div class="dashboard-section">


    <div class="location-search-row">

        <div class="field-group location-query-field">
            <label for="analysisLocationSearch">Search a location</label>
            <div class="input-with-icon">
                <i data-lucide="search"></i>
                <input id="analysisLocationSearch" type="search" placeholder="Example: Ayala Avenue, Makati City" autocomplete="off">
            </div>
        </div>

        <button class="secondary-btn search-location-btn" id="analysisSearchBtn" type="button">
            <i data-lucide="map-pin"></i>
            Search Map
        </button>

    </div>

    <div class="location-results" id="analysisLocationResults" role="status" aria-live="polite"></div>

    <input type="hidden" id="analysisLatitude">
    <input type="hidden" id="analysisLongitude">

    <p class="subtitle" style="margin-top:10px">Or click anywhere on the map to drop a pin.</p>

    <div

    id="analysisMap"

    style="
    height:380px;
    margin-top:14px;
    border-radius:15px;
    "

    ></div>


    <div class="form-grid proposal-form-grid" style="margin-top:20px">

        <div class="field-group">
            <label for="analysisMonthlyRent">Monthly rent (₱)</label>
            <input id="analysisMonthlyRent" type="number" min="0" step="any" placeholder="50000">
        </div>

        <div class="field-group">
            <label for="analysisFloorArea">Floor area (sqm)</label>
            <input id="analysisFloorArea" type="number" min="0" step="any" placeholder="120">
        </div>

        <div class="field-group">
            <label for="analysisFrontage">Frontage (m)</label>
            <input id="analysisFrontage" type="number" min="0" step="any" placeholder="10">
        </div>

        <div class="field-group">
            <label for="analysisParkingSlots">Parking slots</label>
            <input id="analysisParkingSlots" type="number" min="0" step="1" placeholder="4">
        </div>

        <div class="field-group">
            <label for="analysisPropertyType">Property type</label>
            <select id="analysisPropertyType">
                <option value="">Select property type</option>
                <option value="standalone">Standalone Building</option>
                <option value="commercial-strip">Commercial Strip</option>
                <option value="mall-space">Mall Space</option>
                <option value="mixed-use">Mixed-Use Development</option>
                <option value="transport-hub">Transport Hub</option>
                <option value="office-building">Office Building</option>
            </select>
        </div>

        <div class="field-group">
            <label for="analysisRoadAccess">Road access</label>
            <select id="analysisRoadAccess">
                <option value="">Select road access</option>
                <option value="major-road">Major Road</option>
                <option value="secondary-road">Secondary Road</option>
                <option value="inner-road">Inner Road</option>
                <option value="highway">Highway</option>
            </select>
        </div>

    </div>

    <button class="primary-btn" id="calculateAnalysisBtn" type="button" style="margin-top:16px">
        <i data-lucide="sparkles"></i>
        Calculate Viability
    </button>


    </div>





    <div class="score-breakdown-card">


    <h2>
    Viability Result
    </h2>



    <div class="viability-result">


    <h1 id="analysisScore">

    --

    </h1>



    <p id="analysisSummary">

    Set a location and the property details above, then calculate.

    </p>


    <div class="viability-progress" id="viabilityProgress" hidden>
    <div class="viability-progress-bar" id="viabilityProgressBar"></div>
    </div>


    </div>


    <div class="score-breakdown-row" id="leaseRow">

    <span class="step-dot" id="leaseDot"></span>

    <span>
    Lease Affordability
    </span>


    <strong id="leaseResult">
    --
    </strong>


    </div>


    <div class="score-breakdown-row" id="propertyRow">

    <span class="step-dot" id="propertyDot"></span>

    <span>
    Property Suitability
    </span>


    <strong id="propertyResult">
    --
    </strong>


    </div>


    <div class="score-breakdown-row" id="accessRow">

    <span class="step-dot" id="accessDot"></span>

    <span>
    Accessibility
    </span>


    <strong id="accessResult">
    --
    </strong>


    </div>


    <div class="score-breakdown-row" id="trafficRow">

    <span class="step-dot" id="trafficDot"></span>

    <span>
    Foot Traffic
    </span>


    <strong id="trafficResult">
    --
    </strong>


    </div>


    </div>


    <div class="score-breakdown-card" id="analysisTransparencyCard" hidden>

        <h2>How This Score Was Calculated</h2>
        <p class="subtitle">Every factor above is 25% of the final score and comes directly from the details you entered — nothing here is estimated from unverified external data.</p>
        <ol class="score-formula-list" id="analysisFormulaList"></ol>

    </div>


    <div class="intelligence-card" id="analysisLiveContextCard">

        <div class="intelligence-header">
            <div>
                <p class="eyebrow">LOCATION INTELLIGENCE (OPTIONAL)</p>
                <h3>Live Nearby Context</h3>
            </div>
            <span class="analysis-state" id="analysisLiveState">Not requested yet</span>
        </div>

        <div class="driver-grid">
            <div class="driver-card"><i data-lucide="coffee"></i><span>Competitors</span><strong id="analysisCompetitorCount">—</strong><ul class="nearby-places-list" id="analysisCompetitorPlaces"></ul></div>
            <div class="driver-card"><i data-lucide="shopping-bag"></i><span>Malls / Retail</span><strong id="analysisMallCount">—</strong><ul class="nearby-places-list" id="analysisMallPlaces"></ul></div>
            <div class="driver-card"><i data-lucide="school"></i><span>Schools</span><strong id="analysisSchoolCount">—</strong><ul class="nearby-places-list" id="analysisSchoolPlaces"></ul></div>
            <div class="driver-card"><i data-lucide="bus-front"></i><span>Transport</span><strong id="analysisTransportCount">—</strong><ul class="nearby-places-list" id="analysisTransportPlaces"></ul></div>
        </div>

    </div>


    `;



    initializeAnalysisMap();

    bindAnalysisSearchControls();

    }

// Number("") is 0, not NaN -- reading a blank coordinate field with plain
// Number(el.value) silently produces a "valid" (0,0) location instead of
// "no location selected yet". This returns NaN for blank/missing instead.
function parseCoordinateField(id){
    const raw=document.getElementById(id)?.value;
    return raw===undefined || raw===null || raw===""? NaN : Number(raw);
}

function pinSelectedLocation(lat,lng,address){

    analysisMap.setView([lat,lng],16);

    if(analysisMarker){
        analysisMap.removeLayer(analysisMarker);
    }

    analysisMarker=L.marker([lat,lng],{draggable:true}).addTo(analysisMap);
    analysisMarker.on("dragend",function(e){
        const position=e.target.getLatLng();
        reverseAnalysisLocation(position.lat,position.lng);
    });

    const input=document.getElementById("analysisLocationSearch");
    if(input) input.value=address;
    const latField=document.getElementById("analysisLatitude");
    const lngField=document.getElementById("analysisLongitude");
    if(latField) latField.value=lat;
    if(lngField) lngField.value=lng;
    setAnalysisLocationMessage(`Location set: ${address}`,"success");
}

async function reverseAnalysisLocation(lat,lng){
    try{
        const response=await demoMapFetch(`https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&lat=${lat}&lon=${lng}`);
        if(!response.ok) throw new Error("Address lookup failed");
        const data=await response.json();
        pinSelectedLocation(lat,lng,data.display_name||`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
    }catch(error){
        console.error("Reverse geocode failed:",error);
        pinSelectedLocation(lat,lng,`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
    }
}
    
    
    
    
    
    /* ==========================================================
       MAP SYSTEM
    ========================================================== */
    
    
    let analysisMap;
    
    let analysisMarker;
    
    
    
    
    
    function initializeAnalysisMap(){
    
    
    if(!window.L){
    
    console.error(
    "Leaflet not loaded"
    );
    
    return;
    
    }
    
    
    
    analysisMap = L.map(
    "analysisMap"
    )
    .setView(
    [14.5995,120.9842],
    13
    );
    
    
    
    L.tileLayer(
    
    "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    
    {
    
    attribution:
    "© OpenStreetMap"
    
    }
    
    ).addTo(
    analysisMap
    );

    // Sample proposal pins come from the same register used by cards and reports.
    (businessDevelopmentData.applications || []).forEach(site => {
        const latitude=Number(site.latitude),longitude=Number(site.longitude);
        if(!Number.isFinite(latitude)||!Number.isFinite(longitude))return;
        L.circleMarker([latitude,longitude],{radius:5,color:'#b42318',fillOpacity:.7})
          .bindPopup(`${escapeProposalHtml(site.siteName||site.location)}<br>${escapeProposalHtml(site.id)}`)
          .addTo(analysisMap);
    });
    const samplePoints=(businessDevelopmentData.applications || [])
      .map(site=>[Number(site.latitude),Number(site.longitude)])
      .filter(([lat,lng])=>Number.isFinite(lat)&&Number.isFinite(lng));
    if(samplePoints.length)analysisMap.fitBounds(samplePoints,{padding:[24,24]});


    
    analysisMap.on("click",function(e){
        reverseAnalysisLocation(e.latlng.lat,e.latlng.lng);
    });

    }

    function bindAnalysisSearchControls(){
        const button=document.getElementById("analysisSearchBtn");
        const input=document.getElementById("analysisLocationSearch");

        button?.addEventListener("click",()=>{
            const location=input?.value.trim();
            if(!location) return;
            searchAnalysisLocation(location);
        });

        document.getElementById("calculateAnalysisBtn")?.addEventListener("click",()=>{
            calculateViability(
                parseCoordinateField("analysisLatitude"),
                parseCoordinateField("analysisLongitude")
            );
        });
    }



/* ==========================================================
   VIABILITY SCORING ENGINE
========================================================== */

function setAnalysisLocationMessage(message,tone="info"){
    const results=document.getElementById("analysisLocationResults");
    if(!results) return;
    const icon=tone==="error"?"map-pin-off":tone==="loading"?"loader-circle":"map-pin-check";
    results.innerHTML=`<div class="proposal-location-message ${tone==="success"?"":tone}"><i data-lucide="${icon}"></i><span>${escapeProposalHtml(message)}</span></div>`;
    B2B.icon();
}

async function searchAnalysisLocation(query){
    setAnalysisLocationMessage("Searching map data…","loading");

    try{
        const response=await demoMapFetch(
            `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&q=${encodeURIComponent(query + ", Philippines")}`
        );
        if(!response.ok) throw new Error(`Location service returned ${response.status}`);

        const places=await response.json();
        if(!places.length){
            setAnalysisLocationMessage("No results for that search — try a nearby landmark, or click the map to drop a pin instead.","error");
            return;
        }

        const results=document.getElementById("analysisLocationResults");
        results.replaceChildren();
        const note=document.createElement("p");
        note.textContent="Choose the intended address, or click the map to drop a pin instead.";
        results.append(note);
        places.forEach(place=>{
            const button=Object.assign(document.createElement("button"),{type:"button",className:"bd-location-choice",textContent:place.display_name});
            button.addEventListener("click",()=>pinSelectedLocation(parseFloat(place.lat),parseFloat(place.lon),place.display_name));
            results.append(button);
        });

    }catch(error){
        console.error("Search failed:", error);
        setAnalysisLocationMessage("Map search is temporarily unavailable. You can place the pin manually.","error");
    }
}

const VIABILITY_STEPS = [
    { row: "leaseRow", dot: "leaseDot", result: "leaseResult", label: "Nice pick! Checking how affordable this lease is…" },
    { row: "propertyRow", dot: "propertyDot", result: "propertyResult", label: "Looking great — sizing up the property fit…" },
    { row: "accessRow", dot: "accessDot", result: "accessResult", label: "Almost there — scoring road access and parking…" },
    { row: "trafficRow", dot: "trafficDot", result: "trafficResult", label: "One more second — estimating foot traffic potential…" }
];

function setViabilityStepState(step, state){
    const row = document.getElementById(step.row);
    const dot = document.getElementById(step.dot);
    row?.classList.remove("is-pending","is-active","is-done");
    dot?.classList.remove("is-active","is-done");
    if(state){
        row?.classList.add(state);
        if(state !== "is-pending") dot?.classList.add(state);
    }
}

let analysisLiveContextToken=0;

async function calculateViability(lat,lng){

    const requestToken=++analysisLiveContextToken;

    const scoreElement = document.getElementById("analysisScore");
    const summary = document.getElementById("analysisSummary");
    const progressWrap = document.getElementById("viabilityProgress");
    const progressBar = document.getElementById("viabilityProgressBar");

    const inputs={
        monthlyRent: Number(document.getElementById("analysisMonthlyRent")?.value||0),
        floorArea: Number(document.getElementById("analysisFloorArea")?.value||0),
        frontage: Number(document.getElementById("analysisFrontage")?.value||0),
        parkingSlots: Number(document.getElementById("analysisParkingSlots")?.value||0),
        propertyType: document.getElementById("analysisPropertyType")?.value||"",
        roadAccess: document.getElementById("analysisRoadAccess")?.value||""
    };

    if(scoreElement){ scoreElement.textContent = "--"; scoreElement.classList.add("is-loading"); }
    if(progressWrap) progressWrap.hidden = false;
    if(progressBar) progressBar.style.width = "6%";

    VIABILITY_STEPS.forEach(step=>{
        setViabilityStepState(step,"is-pending");
        const resultEl = document.getElementById(step.result);
        if(resultEl) resultEl.textContent = "…";
    });

    let stepIndex = -1;
    const advanceStep = ()=>{
        if(stepIndex >= 0) setViabilityStepState(VIABILITY_STEPS[stepIndex],"is-done");
        stepIndex++;
        if(stepIndex < VIABILITY_STEPS.length){
            const step = VIABILITY_STEPS[stepIndex];
            setViabilityStepState(step,"is-active");
            if(summary) summary.textContent = step.label;
            if(progressBar) progressBar.style.width = `${Math.min(88, 15 + stepIndex * 22)}%`;
        }else{
            clearInterval(stepTimer);
            if(summary) summary.textContent = "Wrapping up — your score is ready!";
            if(progressBar) progressBar.style.width = "96%";
        }
    };
    advanceStep();
    const stepTimer = setInterval(advanceStep, 550);

    // The score itself is computed instantly below; this short delay is purely
    // a deliberate, upbeat reveal animation, not a real wait on anything.
    const result = computeInstantSiteScore(inputs);
    await new Promise(resolve=>setTimeout(resolve, 550*VIABILITY_STEPS.length + 200));

    clearInterval(stepTimer);
    VIABILITY_STEPS.forEach(step=>setViabilityStepState(step,"is-done"));
    if(progressBar) progressBar.style.width = "100%";
    if(scoreElement) scoreElement.classList.remove("is-loading");

    updateAnalysisUI(result);
    renderAnalysisFormulaList(result);

    if(progressWrap) setTimeout(()=>{ progressWrap.hidden = true; },500);

    attachAnalysisLiveContext(lat,lng,requestToken);
    }
    
    
    
    
    
    /* ==========================================================
       UPDATE SCORE DISPLAY
    ========================================================== */
    
    
    function updateAnalysisUI(result){

    const {score,lease,property,accessibility,footTraffic}=result;
    const scoreElement=document.getElementById("analysisScore");
    const summary=document.getElementById("analysisSummary");

    if(scoreElement) scoreElement.textContent=score+"/100";

    if(summary){
        summary.textContent=score>=85
            ? "Excellent! This site shows strong lease, property, and access indicators."
            : score>=70
            ? "Good potential — this site clears the bar, with a few factors worth a closer look."
            : "Workable, but additional review is recommended before moving forward.";
    }

    const fields={
        leaseResult:`${lease.score}/100 — ${lease.reason}`,
        propertyResult:`${property.score}/100 — ${property.reason}`,
        accessResult:`${accessibility.score}/100 — ${accessibility.reason}`,
        trafficResult:`${footTraffic.score}/100 — ${footTraffic.reason}`
    };
    Object.entries(fields).forEach(([id,value])=>{
        const element=document.getElementById(id);
        if(element) element.textContent=value;
    });
    }

    function renderAnalysisFormulaList(result){
        const list=document.getElementById("analysisFormulaList");
        const card=document.getElementById("analysisTransparencyCard");
        if(!list||!card) return;

        const rows=[
            {label:"Lease Affordability",weight:25,detail:`Score = 94 − (Monthly Rent ÷ Floor Area) × 0.055, clamped to 45–96. ${result.lease.reason} → ${result.lease.score}/100.`},
            {label:"Property Suitability",weight:25,detail:`Score = 62 + min(Floor Area ÷ 12, 18) + min(Frontage, 12) + min(Parking Slots, 8), clamped to 55–98. ${result.property.reason} → ${result.property.score}/100.`},
            {label:"Accessibility",weight:25,detail:`Base score from the Road Access tier, plus up to +8 for frontage and +7 for parking slots. ${result.accessibility.reason} → ${result.accessibility.score}/100.`},
            {label:"Foot Traffic",weight:25,detail:`Base score from the Property Type tier, plus up to +10 for frontage. ${result.footTraffic.reason} → ${result.footTraffic.score}/100.`}
        ];

        list.innerHTML=rows.map(row=>`<li><strong>${escapeProposalHtml(row.label)} (${row.weight}%)</strong><span>${escapeProposalHtml(row.detail)}</span></li>`).join("")
            +`<li class="score-formula-total"><strong>Final Score</strong><span>Weighted average of the four factors above (25% each) = ${result.score}/100.</span></li>`;
        card.hidden=false;
    }

    // "—" means "never requested". "Unavailable" means the request ran and
    // that category's live data could not be confirmed. "0" is only ever
    // shown when Overpass actually returned a confirmed zero.
    function liveContextCountText(value){
        return value===null || value===undefined ? "Unavailable" : String(value);
    }

    // Render every named result returned by the live map provider; the
    // count may also include unnamed map features.
    function renderNearbyPlacesList(listEl,names,totalCount,category,origin){
        if(!listEl) return;
        if(!Array.isArray(names) || names.length===0){ listEl.innerHTML=""; return; }
        const hasCoordinates=Number.isFinite(origin?.lat)&&Number.isFinite(origin?.lng);
        const items=names.map(name=>{
            const label=escapeProposalHtml(name);
            if(category==="transportCount"){
                const mode=/train|rail|station|lrt|mrt/i.test(name)?"Train":/bus/i.test(name)?"Bus":/jeep|jeepney/i.test(name)?"Jeepney":/ferry|port/i.test(name)?"Ferry":"Transit stop";
                const destination=encodeURIComponent(name);
                const href=hasCoordinates?`https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${destination}&travelmode=transit`:`https://www.google.com/maps/search/?api=1&query=${destination}`;
                return `<li><a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a><span class="nearby-route-mode">${mode} · selected location → ${label}</span></li>`;
            }
            const href=`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}`;
            return `<li><a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a></li>`;
        });
        listEl.innerHTML=items.join("");
        const button=document.createElement("button");
        button.type="button";
        button.className="nearby-places-toggle";
        button.setAttribute("aria-expanded","false");
        button.innerHTML=`<span>Show all ${names.length}${typeof totalCount==="number"&&totalCount>names.length?` of ${totalCount}`:""}</span><i data-lucide="chevron-down" aria-hidden="true"></i>`;
        button.addEventListener("click",()=>{
            const expanded=button.getAttribute("aria-expanded")==="true";
            button.setAttribute("aria-expanded",String(!expanded));
            listEl.classList.toggle("is-expanded",!expanded);
            button.innerHTML=`<span>${expanded?`Show all ${names.length}`:"Show less"}</span><i data-lucide="chevron-${expanded?"down":"up"}" aria-hidden="true"></i>`;
            if(window.lucide) window.lucide.createIcons();
        });
        listEl.appendChild(button);
        if(window.lucide) window.lucide.createIcons();
    }

    function liveContextStateSummary(counts){
        const entries=Object.values(counts);
        const failedCount=entries.filter(v=>v===null||v===undefined).length;
        if(failedCount===0) return {text:"Sample map context loaded",retry:false};
        if(failedCount===entries.length) return {text:"Sample map context unavailable — tap to retry",retry:true};
        return {text:`Sample map context partially loaded — ${failedCount} of ${entries.length} categories unavailable, tap to retry`,retry:true};
    }

    function setLiveStateRetryable(stateEl,retryable,onRetry){
        if(!stateEl) return;
        stateEl.classList.toggle("is-retryable",retryable);
        stateEl.onclick=retryable?onRetry:null;
        stateEl.tabIndex=retryable?0:-1;
        stateEl.setAttribute("role",retryable?"button":"status");
    }

    // requestToken defaults to claiming a fresh token when called directly (e.g.
    // from the retry click), and is passed explicitly by calculateViability so a
    // slow, now-stale call can't overwrite a newer one's result (two rapid
    // Calculate clicks, or a retry fired while an earlier attempt is still in
    // flight).
    async function attachAnalysisLiveContext(lat,lng,requestToken=++analysisLiveContextToken){
        const stateEl=document.getElementById("analysisLiveState");
        const isCurrent=()=>requestToken===analysisLiveContextToken;

        if(!Number.isFinite(lat)||!Number.isFinite(lng)){
            if(stateEl){ stateEl.textContent="Select a location above to load sample map context"; setLiveStateRetryable(stateEl,false); }
            return;
        }

        if(stateEl){ stateEl.textContent="Loading sample map context…"; setLiveStateRetryable(stateEl,false); }

        try{
            const data=await fetchViability({lat,lng});
            if(!isCurrent()) return;
            if(!data.counts) throw new Error("Viability response is missing counts.");

            const fields={
                analysisCompetitorCount:liveContextCountText(data.counts.competitorCount),
                analysisMallCount:liveContextCountText(data.counts.mallCount),
                analysisSchoolCount:liveContextCountText(data.counts.schoolCount),
                analysisTransportCount:liveContextCountText(data.counts.transportCount)
            };
            Object.entries(fields).forEach(([id,value])=>{const e=document.getElementById(id);if(e)e.textContent=value;});

            const origin={lat,lng};
            renderNearbyPlacesList(document.getElementById("analysisCompetitorPlaces"),data.places?.competitorCount,data.counts.competitorCount,"competitorCount",origin);
            renderNearbyPlacesList(document.getElementById("analysisMallPlaces"),data.places?.mallCount,data.counts.mallCount,"mallCount",origin);
            renderNearbyPlacesList(document.getElementById("analysisSchoolPlaces"),data.places?.schoolCount,data.counts.schoolCount,"schoolCount",origin);
            renderNearbyPlacesList(document.getElementById("analysisTransportPlaces"),data.places?.transportCount,data.counts.transportCount,"transportCount",origin);

            const summary=liveContextStateSummary({
                competitorCount:data.counts.competitorCount,
                mallCount:data.counts.mallCount,
                schoolCount:data.counts.schoolCount,
                transportCount:data.counts.transportCount
            });
            if(stateEl){ stateEl.textContent=summary.text; setLiveStateRetryable(stateEl,summary.retry,()=>attachAnalysisLiveContext(lat,lng)); }
        }catch(error){
            console.error("Sample map context unavailable:",error);
            if(!isCurrent()) return;
            ["analysisCompetitorCount","analysisMallCount","analysisSchoolCount","analysisTransportCount"].forEach(id=>{
                const e=document.getElementById(id); if(e) e.textContent="Unavailable";
            });
            ["analysisCompetitorPlaces","analysisMallPlaces","analysisSchoolPlaces","analysisTransportPlaces"].forEach(id=>{
                const e=document.getElementById(id); if(e) e.innerHTML="";
            });
            if(stateEl){ stateEl.textContent="Sample map context unavailable — tap to retry"; setLiveStateRetryable(stateEl,true,()=>attachAnalysisLiveContext(lat,lng)); }
        }
    }
    
    
    
    
    
    /* ==========================================================
       INSTANT SITE SCORING
       Derived entirely from the proposal's own inputs (rent, lot/
       floor area, frontage, parking, road access, property type).
       No network call and no wait: the score and every factor's
       rule are available the moment the form is complete. The live
       Overpass lookup below is kept only as optional bonus context
       (nearby counts) and never blocks or changes this score.
    ========================================================== */
    function clampScore(value,min=0,max=100){
        return Math.max(min,Math.min(max,Math.round(value)));
    }

    function scoreLeaseAffordability(monthlyRent,floorArea){
        const rentPerSqm=monthlyRent/Math.max(floorArea,1);
        const score=clampScore(94-rentPerSqm*0.055,45,96);
        return {score,reason:`₱${Math.round(rentPerSqm).toLocaleString()}/sqm monthly rent`};
    }

    function scorePropertySuitability(floorArea,frontage,parkingSlots){
        const score=clampScore(62+Math.min(floorArea/12,18)+Math.min(frontage,12)+Math.min(parkingSlots,8),55,98);
        return {score,reason:`${floorArea} sqm floor area, ${frontage}m frontage, ${parkingSlots} parking slot(s)`};
    }

    const ROAD_ACCESS_TIERS={
        "highway":{base:90,label:"Highway frontage"},
        "major-road":{base:85,label:"Major road frontage"},
        "secondary-road":{base:70,label:"Secondary road frontage"},
        "inner-road":{base:55,label:"Inner road frontage"},
        "":{base:60,label:"Road access not specified"}
    };
    function scoreAccessibility(roadAccess,frontage,parkingSlots){
        const tier=ROAD_ACCESS_TIERS[roadAccess]||ROAD_ACCESS_TIERS[""];
        const frontageBonus=Math.min(frontage/5,8);
        const parkingBonus=Math.min(parkingSlots/2,7);
        const score=clampScore(tier.base+frontageBonus+parkingBonus);
        return {score,reason:`${tier.label} (+${Math.round(frontageBonus)} frontage, +${Math.round(parkingBonus)} parking)`};
    }

    const PROPERTY_TYPE_TIERS={
        "mall-space":{base:88,label:"Mall space"},
        "transport-hub":{base:85,label:"Transport hub"},
        "commercial-strip":{base:78,label:"Commercial strip"},
        "mixed-use":{base:74,label:"Mixed-use development"},
        "standalone":{base:62,label:"Standalone building"},
        "office-building":{base:58,label:"Office building"},
        "":{base:65,label:"Property type not specified"}
    };
    function scoreFootTraffic(propertyType,frontage){
        const tier=PROPERTY_TYPE_TIERS[propertyType]||PROPERTY_TYPE_TIERS[""];
        const frontageBonus=Math.min(frontage/6,10);
        const score=clampScore(tier.base+frontageBonus);
        return {score,reason:`${tier.label} (+${Math.round(frontageBonus)} from ${frontage}m frontage)`};
    }

    function computeInstantSiteScore(inputs){
        const lease=scoreLeaseAffordability(inputs.monthlyRent,inputs.floorArea);
        const property=scorePropertySuitability(inputs.floorArea,inputs.frontage,inputs.parkingSlots);
        const accessibility=scoreAccessibility(inputs.roadAccess,inputs.frontage,inputs.parkingSlots);
        const footTraffic=scoreFootTraffic(inputs.propertyType,inputs.frontage);
        const score=clampScore(lease.score*0.25+property.score*0.25+accessibility.score*0.25+footTraffic.score*0.25);
        return {score,lease,property,accessibility,footTraffic};
    }

    /* ==========================================================
       LIVE MARKET CONTEXT (optional, best-effort)
    ========================================================== */


    async function fetchViability(){
        // The site score is computed locally above. Demo mode does not query
        // the viability API or claim verified competitor counts.
        return {counts:{competitorCount:null,mallCount:null,schoolCount:null,transportCount:null},places:{},competition:null};
    }
    
    
    
    
    
    
    
    
    
    /* ==========================================================
       RECOMMENDATIONS
    ========================================================== */
    
    
    function renderRecommendations(){
    
    
    const content =
    document.getElementById(
    "pageContent"
    );
    
    
    
    const groups = [
        {key:"highPotential",title:"High Potential Sites",description:"Strong candidates ready to advance toward department review.",icon:"sparkles",status:"High Potential"},
        {key:"needsValidation",title:"Sites Needing Validation",description:"Promising locations that require additional evidence or analysis.",icon:"search-check",status:"Needs Validation"},
        {key:"rejected",title:"Not Recommended",description:"Locations that currently fall below expansion requirements.",icon:"circle-x",status:"Not Recommended"}
    ];

    content.innerHTML = `
        <div class="page-header">
            <div>
                <p class="eyebrow">RECOMMENDATIONS</p>
                <h1>Expansion Recommendations</h1>
                <p class="subtitle">Open a recommendation card to review the full site profile, viability breakdown, market drivers, and workflow.</p>
            </div>
        </div>
        ${Object.values(businessDevelopmentData.recommendations || {}).some(items=>items.length) ? '' : '<p class="bd-empty">No recommendations are recorded for these applications. Review application assessments and department statuses in Site Applications.</p>'}<div class="recommendation-sections">
            ${groups.map(group=>{
                const items = (businessDevelopmentData.recommendations[group.key] || []).filter(item=>getSiteRecord(item.id));
                return `<section class="dashboard-section recommendation-section">
                    <div class="section-header recommendation-heading">
                        <div class="recommendation-heading-icon"><i data-lucide="${group.icon}"></i></div>
                        <div><h2>${group.title}</h2><p>${group.description}</p></div>
                        <span class="recommendation-total">${items.length}</span>
                    </div>
                    <div class="application-grid">
                        ${items.map(item=>{
                            const site = getSiteRecord(item.id);
                            return site ? siteCardTemplate(site,{context:"recommendation",status:group.status,insight:item.reason}) : "";
                        }).join("")}
                    </div>
                </section>`;
            }).join("")}
        </div>`;
    
    
    
    B2B.icon();
    
    
    }
    
    
    
    
    
    
    
    /* ==========================================================
       ARCHIVES
    ========================================================== */
    
    
    function renderArchives(){
    
    
    const content =
    document.getElementById(
    "pageContent"
    );
    
    
    
    const archivedSites = businessDevelopmentData.archives.map(archive=>getSiteRecord(archive.id)).filter(Boolean);

    content.innerHTML = `
        <div class="page-header">
            <div>
                <p class="eyebrow">ARCHIVED SITES</p>
                <h1>Archived Expansion Proposals</h1>
                <p class="subtitle">Review the original site profile, recorded viability indicators, and the reason each proposal was archived.</p>
            </div>
        </div>
        <section class="dashboard-section archive-card-section">
            <div class="section-header">
                <div><h2>Archive Records</h2><p>${archivedSites.length} site proposals retained for reference and audit history.</p></div>
            </div>
            <div class="application-grid">
                ${archivedSites.map(site=>siteCardTemplate(site,{context:"archive",status:"Archived",insight:site.archiveReason})).join("")}
            </div>
        </section>`;
    
    
    
    B2B.icon();
    
    
    }


    /* ==========================================================
       ACCOUNT SETTINGS
    ========================================================== */


    function renderBusinessSettings(){
    const content = document.getElementById("pageContent");
    let signedInUser = null;

    try{
        signedInUser = JSON.parse(localStorage.getItem("loggedInUser") || "null");
    }catch(_){
        signedInUser = null;
    }

    const user = signedInUser || businessDevelopmentData.user;

    content.innerHTML = `<div class="page-header"><div><h1>Settings</h1><p class="subtitle">Manage ${user.name ? `${escapeProposalHtml(user.name)}’s` : 'your'} Business Development dashboard preferences.</p></div></div>
      <div class="settings-grid bd-settings-grid">
        <section class="panel settings-card" aria-labelledby="bdProfileTitle">
          <div class="panel-heading"><div><h2 id="bdProfileTitle">Profile Information</h2><p>Displayed in site applications and recommendations</p></div></div>
          <div class="settings-form">
            <label>Full Name<input type="text" autocomplete="name" value="${escapeProposalHtml(user.name || '')}"></label>
            <label>Role<input type="text" value="Business Development" disabled></label>
            <label>Email Address<input type="email" autocomplete="email" value="${escapeProposalHtml(user.email || '')}"></label>
            <p class="bd-settings-note">Changes to your name and email are saved in this browser. Contact your account administrator to update the central account.</p>
            <button class="primary-btn compact save-settings" type="button">Save Changes</button>
          </div>
        </section>
        <section class="panel settings-card" aria-labelledby="bdNotificationsTitle">
          <div class="panel-heading"><div><h2 id="bdNotificationsTitle">Notifications</h2><p>Select the expansion updates you want to track</p></div></div>
          <div class="settings-form toggles">
            <label><input type="checkbox" checked> New site application alerts</label>
            <label><input type="checkbox" checked> Viability analysis updates</label>
            <label><input type="checkbox" checked> Recommendation review reminders</label>
            <label><input type="checkbox"> Weekly expansion summary</label>
            <p class="bd-settings-note">Preferences apply to this page only and reset on reload.</p>
            <button class="primary-btn compact save-settings" type="button">Update Preferences</button>
          </div>
        </section>
      </div>`;

    B2B.icon();
    }
    
    /* ==========================================
   LOCATION SEARCH + MAP PINNING
========================================== */


document.addEventListener("DOMContentLoaded", ()=>{


    const searchBtn =
    document.getElementById("searchLocationBtn");
    
    
    const searchInput =
    document.getElementById("locationSearch");
    
    
    
    if(searchBtn){
    
    
    searchBtn.addEventListener(
    "click",
    ()=>{
    
    
    const query =
    searchInput.value;
    
    
    if(!query) return;
    
    
    searchLocation(query);
    
    
    }
    
    );
    
    
    }
    
    
    
    });
    
    
    
    
    
    async function searchLocation(query){
        setProposalLocationMessage("Searching map data…","loading");

        try{
            const response=await demoMapFetch(
                `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&q=${encodeURIComponent(query + ", Philippines")}`
            );
            if(!response.ok) throw new Error(`Location service returned ${response.status}`);

            const data=await response.json();
            if(data.length===0){
                setProposalLocationMessage("No results for that search — try a nearby landmark, or place the pin manually.","error");
                return;
            }

            if (document.getElementById('locationSearch').value.trim() !== query.trim()) return;
            const results=document.getElementById('locationResults');
            results.replaceChildren();
            const note=document.createElement('p');note.textContent='Choose the intended address. Map matches are not verified sites.';results.append(note);
            data.forEach(location=>{
                const address=location.address||{};
                const municipality=address.city||address.municipality||address.town||address.village||'';
                if(!municipality)return;
                const button=Object.assign(document.createElement('button'),{type:'button',className:'bd-location-choice',textContent:location.display_name});
                button.addEventListener('click',()=>applyProposalLocation({latitude:Number(location.lat),longitude:Number(location.lon),formattedAddress:location.display_name,municipality,province:address.state||address.region||address.province||'',label:location.display_name}));
                results.append(button);
            });
            if(results.children.length===1) setProposalLocationMessage('No municipality-level match was returned. Try a more specific address.','error');

        }catch(error){
            console.error("Location search failed:",error);
            setProposalLocationMessage("Map search is temporarily unavailable. You can place the pin manually.","error");
        }
    }

    async function updateLocationFromPin(lat, lng){

        try{
    
            const response = await demoMapFetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`
            );
    
    
            const data = await response.json();
    
    
    
            if(data.display_name){
    
    
                const analysisInput =
                document.getElementById("analysisLocation");
    
    
                if(analysisInput){
    
                    analysisInput.value =
                    data.display_name;
    
                }
    
    
            }
    
    
        }
        catch(error){
    
            console.error(
                "Reverse geocoding failed:",
                error
            );
    
        }
    
    }
    
    
    
    
    /* ==========================================================
       END OF BUSINESS DEVELOPMENT DASHBOARD
    ========================================================== */

/* ==========================================================
   NEW SITE PROPOSAL - FUNCTIONAL CONTROLS
========================================================== */

let proposalMap = null;
let proposalMarker = null;
let proposalRadiusCircle = null;
let currentProposalAssessment = null;
// Set while the proposal form is editing an already-submitted application instead
// of creating a new one; submitNewSiteProposal branches on this to update in place.
let editingApplication = null;
let currentDetailSite = null;

function normalizeProposalLocation(value){
    return String(value||"")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g," ")
        .trim()
        .replace(/\s+/g," ");
}

function setProposalLocationMessage(message,tone="info"){
    const results=document.getElementById("locationResults");
    if(!results) return;
    const icon=tone==="error"?"map-pin-off":tone==="loading"?"loader-circle":"map-pin-check";
    results.innerHTML=`<div class="proposal-location-message ${tone}"><i data-lucide="${icon}"></i><span>${escapeProposalHtml(message)}</span></div>`;
    B2B.icon();
}

function applyProposalLocation(location){
    const lat=Number(location.latitude);
    const lng=Number(location.longitude);
    if(!Number.isFinite(lat)||!Number.isFinite(lng)) return;

    initializeProposalMap();
    if(proposalMap) placeProposalMarker(lat,lng,false);
    else updateProposalCoordinates(lat,lng);

    const precision=6;
    const latInput=document.getElementById("latitude");
    const lngInput=document.getElementById("longitude");
    const formatted=document.getElementById("formattedAddress");
    const municipality=document.getElementById("municipality");
    const province=document.getElementById("province");

    if(latInput) latInput.value=lat.toFixed(precision);
    if(lngInput) lngInput.value=lng.toFixed(precision);
    if(formatted) formatted.value=location.formattedAddress||location.label||`${lat}, ${lng}`;
    if(municipality) municipality.value=location.municipality||"";
    if(province) province.value=location.province||"";

    const results=document.getElementById("locationResults");
    if(results){
        results.innerHTML=`
            <div class="proposal-location-result">
                <span class="proposal-location-result-icon"><i data-lucide="map-pin-check"></i></span>
                <div>
                    <strong>${escapeProposalHtml(location.label||location.formattedAddress)}</strong>
                    <span>Coordinates: ${lat.toFixed(precision)}, ${lng.toFixed(precision)}</span>
                    <small>Municipality / City: ${escapeProposalHtml(location.municipality||"Not identified")} • Province / Region: ${escapeProposalHtml(location.province||"Not identified")}</small>
                </div>
            </div>`;
    }

    window.bdConfirmLocation?.();
    window.bdPersistDraft?.();
    B2B.icon();
    B2B.toast("Selected map address applied. Review it before assessment.");
}

// Reuses the new-proposal form/validation/assessment flow to edit an already-submitted
// application in place, instead of drafting a separate record with a new site ID.
function openEditProposalForm(site){
    if(!site || !canEditApplication(site)) return;
    editingApplication = site;
    window.bdDraftId = null;
    window.bdDraftSubmittedAt = null;
    window.bdUploadedDraft = null;
    window.bdDraftDirty = false;
    delete window.bdProposalDraft;

    B2B.closeModal("siteModal");
    const form = document.getElementById("siteProposalForm");
    form.reset();
    clearSitePhoto();
    const uploads = document.getElementById("uploadedFiles");
    if(uploads) uploads.innerHTML = "";
    currentProposalAssessment = null;
    window.bdClearAssessment?.();

    const titleEl = document.getElementById("proposalModalTitle");
    if(titleEl) titleEl.textContent = `Edit Site Proposal — ${site.id}`;
    const submitButton = document.getElementById("submitProposalBtn");
    if(submitButton) submitButton.textContent = "Save Changes";
    // Existing land titles are retained unless the user chooses to replace them.
    const landTitleInput = document.getElementById("landTitleFiles");
    if(landTitleInput) landTitleInput.required = false;

    const set=(id,value)=>{const el=document.getElementById(id);if(el) el.value = value===null||value===undefined ? "" : value;};
    set("siteName",site.siteName);
    set("locationSearch",site.formattedAddress||site.location);
    set("formattedAddress",site.formattedAddress||site.location);
    set("municipality",site.municipality);
    set("province",site.province);
    set("latitude",site.latitude);
    set("longitude",site.longitude);
    set("monthlyRent",site.monthlyRent);
    set("leaseTerm",site.leaseTerm);
    set("lotArea",site.lotArea);
    set("floorArea",site.floorArea);
    set("frontage",site.frontage);
    set("parkingSlots",site.parkingSlots);
    set("propertyType",site.propertyType);
    set("roadAccess",site.roadAccess);
    set("propertyNotes",site.propertyNotes);
    set("annualEscalation",site.annualEscalation);
    set("advanceDeposit",site.advanceDeposit);
    set("securityDeposit",site.securityDeposit);
    set("leaseAvailability",site.leaseAvailability);
    if(site.analysisRadius){
        const radius=document.getElementById("analysisRadius");
        if(radius){radius.value=site.analysisRadius;radius.dispatchEvent(new Event("input"));}
    }

    if(site.image){
        sitePhotoDataUrl = site.image;
        const preview = document.getElementById("sitePhotoPreview");
        const previewImage = document.getElementById("sitePhotoPreviewImage");
        if(preview) preview.hidden = false;
        if(previewImage) previewImage.src = site.image;
        const name = document.getElementById("sitePhotoName");
        if(name) name.textContent = "Current site photo";
        const size = document.getElementById("sitePhotoSize");
        if(size) size.textContent = "";
    }

    B2B.openModal("proposalModal");
    initializeProposalMap();
    setTimeout(()=>proposalMap?.invalidateSize(),120);
    if(Number.isFinite(Number(site.latitude))&&Number.isFinite(Number(site.longitude))){
        placeProposalMarker(Number(site.latitude),Number(site.longitude),false);
    }

    const results=document.getElementById("locationResults");
    if(results){
        results.innerHTML = `
            <div class="proposal-location-result">
                <span class="proposal-location-result-icon"><i data-lucide="map-pin-check"></i></span>
                <div>
                    <strong>${escapeProposalHtml(site.formattedAddress||site.location)}</strong>
                    <span>Coordinates: ${escapeProposalHtml(site.latitude)}, ${escapeProposalHtml(site.longitude)}</span>
                    <small>Municipality / City: ${escapeProposalHtml(site.municipality||"Not identified")} • Province / Region: ${escapeProposalHtml(site.province||"Not identified")}</small>
                </div>
            </div>`;
    }

    window.bdConfirmLocation?.();
    B2B.icon();
    window.bdProposalError?.("Reconfirm the map location and assess the site again before saving your changes.");
}

function bindNewSiteProposalButton(){
    const button = document.getElementById("newSiteProposalBtn");
    if(!button || button.dataset.bound === "true") return;

    button.dataset.bound = "true";
    button.addEventListener("click", ()=>{
        editingApplication = null;
        const titleEl = document.getElementById("proposalModalTitle");
        if(titleEl) titleEl.textContent = "New Site Proposal";
        const submitButton = document.getElementById("submitProposalBtn");
        if(submitButton) submitButton.textContent = "Submit Proposal";
        const landTitleInput = document.getElementById("landTitleFiles");
        if(landTitleInput) landTitleInput.required = true;
        B2B.openModal("proposalModal");
        initializeProposalMap();
        setTimeout(()=>proposalMap?.invalidateSize(), 120);
    });
}

function initializeProposalControls(){
    B2B.bindModal("proposalModal");
    B2B.bindModal("analysisModal");
    B2B.bindModal("proposalSuccessModal");
    B2B.bindModal("siteModal");

    document.getElementById("editProposalBtn")?.addEventListener("click", ()=>{
        openEditProposalForm(currentDetailSite);
    });

    document.getElementById("locationSearch")?.addEventListener("keydown",event=>{
        if(event.key!=="Enter") return;
        event.preventDefault();
        const query=event.currentTarget.value.trim();
        if(query) searchLocation(query);
    });

    const radius = document.getElementById("analysisRadius");
    radius?.addEventListener("input", ()=>{
        const meters = Number(radius.value);
        const text = meters >= 1000 ? `${(meters/1000).toFixed(1)} km` : `${meters} m`;
        const label = document.getElementById("analysisRadiusValue");
        if(label) label.textContent = text;
        proposalRadiusCircle?.setRadius(meters);
    });

    document.getElementById("useCurrentLocationBtn")?.addEventListener("click", ()=>{
        if(!navigator.geolocation){
            alert("Current location is not supported by this browser.");
            return;
        }
        navigator.geolocation.getCurrentPosition(position=>{
            initializeProposalMap();
            placeProposalMarker(position.coords.latitude, position.coords.longitude, true);
        }, ()=>alert("Unable to access your current location."));
    });

    document.getElementById("landTitleFiles")?.addEventListener("change", renderProposalFiles);
    document.getElementById("sitePhotoFile")?.addEventListener("change", handleSitePhotoSelection);
    document.getElementById("removeSitePhoto")?.addEventListener("click", clearSitePhoto);

    document.getElementById("assessSiteBtn")?.addEventListener("click", ()=>{
        if(!validateProposalFields()) return;
        B2B.openModal("analysisModal");
    });

    document.getElementById("runAnalysis")?.addEventListener("click", runProposalViabilityAssessment);
    document.getElementById("siteProposalForm")?.addEventListener("submit", submitNewSiteProposal);

    document.getElementById("viewSubmittedSiteBtn")?.addEventListener("click", ()=>{
        B2B.closeModal("proposalSuccessModal");
        B2B.closeModal("proposalModal");
        renderApplications();
        document.querySelectorAll('.nav-item[data-section]').forEach(item=>{
            item.classList.toggle('active', item.dataset.section === 'applications');
        });
    });
}

function initializeProposalMap(){
    const mapContainer = document.getElementById("proposalMap");
    if(!mapContainer || !window.L) return;

    if(proposalMap){
        proposalMap.invalidateSize();
        return;
    }

    proposalMap = L.map("proposalMap").setView([14.9011,120.8490],12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
        attribution:"© OpenStreetMap"
    }).addTo(proposalMap);

    proposalMap.on("click", event=>{
        placeProposalMarker(event.latlng.lat,event.latlng.lng,true);
    });
}

function placeProposalMarker(lat,lng,reverseLookup=false){
    initializeProposalMap();
    if(!proposalMap) return;

    if(!proposalMarker){
        proposalMarker=L.marker([lat,lng],{draggable:true}).addTo(proposalMap);
        proposalMarker.on("dragend", event=>{
            const p=event.target.getLatLng();
            updateProposalCoordinates(p.lat,p.lng);
            updateProposalRadius(p.lat,p.lng);
            reverseProposalLocation(p.lat,p.lng);
        });
    }else{
        proposalMarker.setLatLng([lat,lng]);
    }

    proposalMap.setView([lat,lng],16);
    updateProposalCoordinates(lat,lng);
    updateProposalRadius(lat,lng);
    if(reverseLookup) reverseProposalLocation(lat,lng);
}

function updateProposalCoordinates(lat,lng){
    const latInput=document.getElementById("latitude");
    const lngInput=document.getElementById("longitude");
    if(latInput) latInput.value=Number(lat).toFixed(6);
    if(lngInput) lngInput.value=Number(lng).toFixed(6);
}

function updateProposalRadius(lat,lng){
    if(!proposalMap) return;
    const radius=Number(document.getElementById("analysisRadius")?.value||1500);
    if(proposalRadiusCircle){
        proposalRadiusCircle.setLatLng([lat,lng]);
        proposalRadiusCircle.setRadius(radius);
    }else{
        proposalRadiusCircle=L.circle([lat,lng],{radius,weight:2,fillOpacity:.08}).addTo(proposalMap);
    }
}

async function reverseProposalLocation(lat,lng){
    window.bdInvalidateLocation?.();
    const requestKey = `${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;
    setProposalLocationMessage('Resolving the selected pin. Review the resulting address before assessment.','loading');
    try{
        const response=await demoMapFetch(`https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&lat=${lat}&lon=${lng}`);
        if(!response.ok) throw new Error('Address lookup failed');
        const data=await response.json();
        if (`${document.getElementById('latitude').value},${document.getElementById('longitude').value}` !== requestKey) return;
        if(!data.display_name) throw new Error('No address found');
        const address=data.address||{};
        const results=document.getElementById('locationResults');results.replaceChildren();
        const note=document.createElement('p');note.textContent='The pin suggests this address. Confirm it to replace the draft address: '+data.display_name;results.append(note);
        const button=Object.assign(document.createElement('button'),{type:'button',className:'secondary-btn',textContent:'Use this pin address'});
        button.addEventListener('click',()=>{
            if (`${document.getElementById('latitude').value},${document.getElementById('longitude').value}` !== requestKey) return;
            document.getElementById('locationSearch').value=data.display_name;
            applyProposalLocation({latitude:lat,longitude:lng,formattedAddress:data.display_name,municipality:address.city||address.municipality||address.town||address.village||'',province:address.state||address.region||address.province||'',label:data.display_name});
        });results.append(button);

    }catch(error){
        setProposalLocationMessage('Could not resolve this pin. The previous address is retained as a draft but conflicts with the pin. Retry address lookup or search again.','error');
    }
}

function renderProposalFiles(event){
    const container=document.getElementById("uploadedFiles");
    if(!container) return;
    const files=Array.from(event.target.files||[]);
    container.innerHTML=files.map(file=>`<div class="uploaded-file-row"><i data-lucide="file-check-2"></i><div><strong>${escapeProposalHtml(file.name)}</strong><span>${formatProposalBytes(file.size)}</span></div></div>`).join("");
    B2B.icon();
}

/* ---------- Site photo ----------
   The photo is resized in the browser and stored on the application document
   as a JPEG data URL (Firestore documents are limited to 1 MB). */
const SITE_PHOTO_MAX_SOURCE_BYTES=15*1024*1024;
const SITE_PHOTO_MAX_DATA_URL_LENGTH=600*1024;
let sitePhotoDataUrl="";

function loadImageFile(file){
    return new Promise((resolve,reject)=>{
        const url=URL.createObjectURL(file);
        const image=new Image();
        image.onload=()=>{URL.revokeObjectURL(url);resolve(image);};
        image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("The selected file could not be read as an image."));};
        image.src=url;
    });
}

/** Downscales until the JPEG data URL fits within SITE_PHOTO_MAX_DATA_URL_LENGTH. */
async function compressSitePhoto(file){
    const image=await loadImageFile(file);
    const canvas=document.createElement("canvas");
    const context=canvas.getContext("2d");
    for(const [maxSide,quality] of [[1280,.8],[1280,.65],[1024,.6],[800,.55],[640,.5]]){
        const scale=Math.min(1,maxSide/Math.max(image.naturalWidth,image.naturalHeight));
        canvas.width=Math.round(image.naturalWidth*scale);
        canvas.height=Math.round(image.naturalHeight*scale);
        context.fillStyle="#ffffff"; // transparent PNG areas become white, not black
        context.fillRect(0,0,canvas.width,canvas.height);
        context.drawImage(image,0,0,canvas.width,canvas.height);
        const dataUrl=canvas.toDataURL("image/jpeg",quality);
        if(dataUrl.length<=SITE_PHOTO_MAX_DATA_URL_LENGTH) return dataUrl;
    }
    throw new Error("This photo is too detailed to store. Please choose a smaller image.");
}

async function handleSitePhotoSelection(event){
    const input=event.target;
    const file=input.files?.[0];
    clearSitePhoto({keepInput:true});
    if(!file) return;

    if(!["image/jpeg","image/png","image/webp"].includes(file.type)){
        input.value="";
        window.bdProposalError?.("Choose a JPG, PNG, or WEBP image for the site photo.");
        return;
    }
    if(file.size>SITE_PHOTO_MAX_SOURCE_BYTES){
        input.value="";
        window.bdProposalError?.("The site photo must be 15 MB or smaller.");
        return;
    }

    window.bdPhotoBusy=true;
    const submit=document.getElementById("submitProposalBtn");
    const wasDisabled=submit?.disabled;
    if(submit) submit.disabled=true;
    document.getElementById("sitePhotoName").textContent=`Processing ${file.name}…`;
    document.getElementById("sitePhotoSize").textContent="";
    document.getElementById("sitePhotoPreview").hidden=false;
    try{
        sitePhotoDataUrl=await compressSitePhoto(file);
        document.getElementById("sitePhotoPreviewImage").src=sitePhotoDataUrl;
        document.getElementById("sitePhotoName").textContent=file.name;
        document.getElementById("sitePhotoSize").textContent=`${formatProposalBytes(file.size)} • saved as ${formatProposalBytes(Math.round(sitePhotoDataUrl.length*.75))}`;
    }catch(error){
        console.error("Site photo processing failed:",error);
        clearSitePhoto();
        window.bdProposalError?.(error.message||"Could not process the site photo. Retry with another image.");
    }finally{
        window.bdPhotoBusy=false;
        if(submit) submit.disabled=wasDisabled;
    }
}

function clearSitePhoto({keepInput=false}={}){
    sitePhotoDataUrl="";
    const input=document.getElementById("sitePhotoFile");
    if(input&&!keepInput) input.value="";
    const preview=document.getElementById("sitePhotoPreview");
    if(preview) preview.hidden=true;
    const image=document.getElementById("sitePhotoPreviewImage");
    if(image) image.removeAttribute("src");
}

function formatProposalBytes(bytes){
    if(bytes<1024) return `${bytes} B`;
    if(bytes<1048576) return `${(bytes/1024).toFixed(1)} KB`;
    return `${(bytes/1048576).toFixed(1)} MB`;
}

function validateProposalFields(){
    if(!window.bdValidateLocation?.()) return false;
    const required=["locationSearch","latitude","longitude","formattedAddress","municipality","monthlyRent","leaseTerm","lotArea","floorArea","frontage","propertyType"];
    for(const id of required){
        const field=document.getElementById(id);
        if(!field||!String(field.value).trim()){
            field?.focus();
            B2B.toast("Complete the required site details before assessment.");
            return false;
        }
    }
    return true;
}

async function runProposalViabilityAssessment(){
    if(window.bdAssessing) return;
    if(!validateProposalFields()) return;
    const inputKey=window.bdAssessmentKey?.();
    window.bdAssessing=true;
    B2B.closeModal("analysisModal");

    const rent=Number(document.getElementById("monthlyRent")?.value||0);
    const floor=Number(document.getElementById("floorArea")?.value||1);
    const frontage=Number(document.getElementById("frontage")?.value||0);
    const parking=Number(document.getElementById("parkingSlots")?.value||0);
    const roadAccess=document.getElementById("roadAccess")?.value||"";
    const propertyType=document.getElementById("propertyType")?.value||"";
    const lat=parseCoordinateField("latitude");
    const lng=parseCoordinateField("longitude");

    const {score,lease,property,accessibility,footTraffic}=computeInstantSiteScore({monthlyRent:rent,floorArea:floor,frontage,parkingSlots:parking,roadAccess,propertyType});

    window.bdAssessing=false;
    if(inputKey!==window.bdAssessmentKey?.()) {window.bdProposalError?.('Site details changed during assessment. Assess the current details again.');return;}

    currentProposalAssessment={score,footTraffic:footTraffic.score,accessibility:accessibility.score,competitors:null,lease:lease.score,property:property.score};
    const status=score>=85?"Highly Viable":score>=70?"Moderate Potential":"Needs Further Review";

    const values={
        viabilityScore:score,
        viabilityStatus:status,
        viabilityExplanation:score>=85?"Strong lease, property, and access indicators support expansion.":score>=70?"The site is viable, but selected factors need review.":"Additional validation is recommended before endorsement.",
        footTrafficScore:`${footTraffic.score}/100`,accessibilityScore:`${accessibility.score}/100`,
        footTrafficBreakdown:`${footTraffic.score}/100 — ${footTraffic.reason}`,
        accessibilityBreakdown:`${accessibility.score}/100 — ${accessibility.reason}`,
        leaseBreakdown:`${lease.score}/100 — ${lease.reason}`,
        propertyBreakdown:`${property.score}/100 — ${property.reason}`,
        competitorBreakdown:"Pending live map data (optional)",
        competitorCount:"—",mallCount:"—",schoolCount:"—",transportCount:"—",
        analysisState:"Scored instantly from site details"
    };
    Object.entries(values).forEach(([id,value])=>{const e=document.getElementById(id);if(e)e.textContent=value;});
    ["competitorPlaces","mallPlaces","schoolPlaces","transportPlaces"].forEach(id=>{
        const e=document.getElementById(id); if(e) e.innerHTML="";
    });

    const submit=document.getElementById("submitProposalBtn");
    if(submit) submit.disabled=false;
    B2B.toast("Site viability assessment completed.");
    if(typeof window!=='undefined'&&window.B2BNotify)window.B2BNotify({title:"Site viability assessment completed.",icon:"map-pin-check",section:"analysis"});

    attachLiveMarketContext(lat,lng,inputKey);
}

// Best-effort only: nearby counts and competitor density from live OSM data,
// shown as supplementary context. The score above never waits on this and is
// never changed if it fails, so a flaky public map API can no longer block
// or fail the assessment.
async function attachLiveMarketContext(lat,lng,inputKey){
    const stateEl=document.getElementById("analysisState");

    if(!Number.isFinite(lat) || !Number.isFinite(lng)){
        if(stateEl) stateEl.textContent="Scored instantly from site details • select a location to load sample map context";
        return;
    }

    if(stateEl) stateEl.textContent="Scored instantly from site details • loading sample map context…";

    try{
        const data=await fetchViability({lat,lng});
        if(inputKey!==window.bdAssessmentKey?.()) return;
        if(!data.counts) throw new Error("Viability response is missing counts.");

        const competitorKnown=data.counts.competitorCount!==null && data.counts.competitorCount!==undefined;
        const values={
            competitorCount:liveContextCountText(data.counts.competitorCount),
            mallCount:liveContextCountText(data.counts.mallCount),
            schoolCount:liveContextCountText(data.counts.schoolCount),
            transportCount:liveContextCountText(data.counts.transportCount),
            competitorBreakdown:competitorKnown?`${data.competition}/100 — live nearby competitor density (context only)`:"Unavailable"
        };
        Object.entries(values).forEach(([id,value])=>{const e=document.getElementById(id);if(e)e.textContent=value;});
        if(competitorKnown && currentProposalAssessment) currentProposalAssessment.competitors=data.competition;

        renderNearbyPlacesList(document.getElementById("competitorPlaces"),data.places?.competitorCount,data.counts.competitorCount);
        renderNearbyPlacesList(document.getElementById("mallPlaces"),data.places?.mallCount,data.counts.mallCount);
        renderNearbyPlacesList(document.getElementById("schoolPlaces"),data.places?.schoolCount,data.counts.schoolCount);
        renderNearbyPlacesList(document.getElementById("transportPlaces"),data.places?.transportCount,data.counts.transportCount);

        const summary=liveContextStateSummary({
            competitorCount:data.counts.competitorCount,
            mallCount:data.counts.mallCount,
            schoolCount:data.counts.schoolCount,
            transportCount:data.counts.transportCount
        });
        if(stateEl){
            stateEl.textContent=`Scored instantly from site details • ${summary.text.charAt(0).toLowerCase()}${summary.text.slice(1)}`;
            setLiveStateRetryable(stateEl,summary.retry,()=>attachLiveMarketContext(lat,lng,inputKey));
        }
    }catch(error){
        console.error("Sample map context unavailable:",error);
        if(inputKey!==window.bdAssessmentKey?.()) return;
        ["competitorCount","mallCount","schoolCount","transportCount"].forEach(id=>{
            const e=document.getElementById(id); if(e) e.textContent="Unavailable";
        });
        ["competitorPlaces","mallPlaces","schoolPlaces","transportPlaces"].forEach(id=>{
            const e=document.getElementById(id); if(e) e.innerHTML="";
        });
        const breakdownEl=document.getElementById("competitorBreakdown");
        if(breakdownEl) breakdownEl.textContent="Unavailable";
        if(stateEl){
            stateEl.textContent="Scored instantly from site details • sample map context unavailable — tap to retry";
            setLiveStateRetryable(stateEl,true,()=>attachLiveMarketContext(lat,lng,inputKey));
        }
    }
}

async function submitNewSiteProposal(event){
    event.preventDefault();
    const form=event.currentTarget;
    if(window.bdSubmitting) return;
    if(!window.bdValidateLocation?.()) return;
    if(!window.bdBackend || window.bdLoadState!=='ready'){window.bdProposalError?.('Site service is unavailable. Retry loading before submitting.');return;}
    if(!form.checkValidity()){form.reportValidity();return;}
    if(!currentProposalAssessment){window.bdProposalError?.("Assess the site before submitting.");return;}
    if(window.bdPhotoBusy){window.bdProposalError?.("Wait for the selected photo to finish processing.");return;}

    // Sourced from the explicitly selected map address, not the free-text search box: the
    // box's text can be edited after a successful search without re-triggering one,
    // letting the stored location drift from what was actually geocoded.
    const location=document.getElementById("formattedAddress")?.value?.trim()||document.getElementById("locationSearch").value.trim();
    const isEditing=!!editingApplication;
    const generatedId=isEditing ? editingApplication.id : (window.bdDraftId || (window.bdDraftId=nextSiteId()));
    if(!isEditing) window.bdPersistDraft?.();
    const municipality=document.getElementById("municipality").value.trim();
    const status=currentProposalAssessment.score>=85?"Recommended":"Pending Review";
    const value=id=>document.getElementById(id)?.value?.trim()||"";
    let signedInUser=null;
    try{ signedInUser=JSON.parse(localStorage.getItem("loggedInUser")||"null"); }catch{}

    const application={
        id:generatedId,
        submissionToken:isEditing ? editingApplication.submissionToken : generatedId,
        siteName:document.getElementById('siteName').value.trim(),
        submittedAt:isEditing ? editingApplication.submittedAt : (window.bdDraftSubmittedAt || (window.bdDraftSubmittedAt=new Date().toISOString())),
        workflowStatus:isEditing ? editingApplication.workflowStatus : {legal:'Pending Review',engineering:'Pending Review',finance:'Pending Review',operations:'Pending Review'},
        location,
        municipality,
        province:value("province"),
        formattedAddress:value("formattedAddress"),
        latitude:Number(value("latitude")),
        longitude:Number(value("longitude")),
        monthlyRent:Number(value("monthlyRent"))||0,
        leaseTerm:value("leaseTerm"),
        lotArea:Number(value("lotArea"))||0,
        floorArea:Number(value("floorArea"))||0,
        frontage:Number(value("frontage"))||0,
        parkingSlots:value("parkingSlots")!==""?Number(value("parkingSlots")):null,
        propertyType:value("propertyType"),
        roadAccess:value('roadAccess'),propertyNotes:value('propertyNotes'),
        annualEscalation:value('annualEscalation')!==''?Number(value('annualEscalation')):null,
        advanceDeposit:value('advanceDeposit')!==''?Number(value('advanceDeposit')):null,
        securityDeposit:value('securityDeposit')!==''?Number(value('securityDeposit')):null,
        leaseAvailability:value('leaseAvailability'),
        analysisRadius:Number(value('analysisRadius')),
        assessmentMethod:'Location and property indicators; not a verified-site certification',
        image:sitePhotoDataUrl,
        status,
        submittedDate:isEditing ? editingApplication.submittedDate : BDUI.day(window.bdDraftSubmittedAt),
        submittedBy:isEditing ? editingApplication.submittedBy : (signedInUser?.name||businessDevelopmentData.user?.name||""),
        aiAnalysis:{evaluated:true,score:currentProposalAssessment.score,traffic:currentProposalAssessment.footTraffic,accessibility:currentProposalAssessment.accessibility,competitors:currentProposalAssessment.competitors,lease:currentProposalAssessment.lease,property:currentProposalAssessment.property},
        schools:document.getElementById("schoolCount")?.textContent||"Analyzing",
        footTraffic:`${currentProposalAssessment.footTraffic}/100`,
        commercial:"Assessment completed"
    };

    const submitButton=document.getElementById("submitProposalBtn");
    let isNew=isEditing ? false : !businessDevelopmentData.applications.some(site=>site.id===generatedId);
    if(window.bdBackend){
        const landTitles=Array.from(document.getElementById("landTitleFiles")?.files||[]);
        // Editing retains the already-uploaded land titles unless the user picks new files.
        const replacingDocuments=!isEditing || landTitles.length>0;
        if(replacingDocuments){
            if(!window.siteDocuments){
                window.bdProposalError?.("Document upload is still loading. Try again in a moment.");
                return;
            }
            try{
                window.siteDocuments.validateFiles(landTitles);
            }catch(error){
                window.bdProposalError?.(error.message);
                return;
            }
        }

        const submitLabel=submitButton?.textContent;
        if(submitButton) submitButton.disabled=true;
        window.bdSubmitting=true;
        form.inert=true;
        window.bdProposalError?.('');
        try{
            if(replacingDocuments){
                // Documents first, so a saved proposal always has its land titles.
                const uploadKey=landTitles.map(f=>`${f.name}:${f.size}:${f.lastModified}`).join('|');
                if(!window.bdUploadedDraft || window.bdUploadedDraft.id!==generatedId || window.bdUploadedDraft.key!==uploadKey) {
                await window.siteDocuments.uploadSiteDocuments(generatedId,landTitles,{
                    uploaderName:application.submittedBy,
                    onProgress:(done,total)=>{
                        if(submitButton) submitButton.textContent=`Uploading documents ${Math.round(done/total*100)}%`;
                    }
                });
                window.bdUploadedDraft={id:generatedId,key:uploadKey};
                }
                application.documentCount=landTitles.length;
            }else{
                application.documentCount=editingApplication.documentCount||0;
            }
            if(submitButton) submitButton.textContent="Saving proposal…";
            const saved=isEditing
                ? await window.bdBackend.updateSiteProposal(application)
                : await window.bdBackend.saveSiteProposal(application);
            isNew=isEditing ? false : saved.isNew;
            if(saved.application)Object.assign(application,saved.application);
        }catch(error){
            console.error("Failed to save site proposal:",error);
            // Firestore errors carry a `code`; upload validation errors are already readable.
            window.bdProposalError?.(error.code||!error.message
                ? "Could not save the proposal. Your draft and selected files are retained. Retry submission."
                : error.message);
            if(submitButton) submitButton.disabled=false;
            return;
        }finally{
            window.bdSubmitting=false;
            form.inert=false;
            if(document.getElementById('proposalError').textContent) document.getElementById('proposalError').focus();
            if(submitButton&&submitLabel) submitButton.textContent=submitLabel;
        }
    }

    businessDevelopmentData.applications=businessDevelopmentData.applications.filter(site=>site.id!==generatedId);
    businessDevelopmentData.applications.unshift(application);

    const count=document.getElementById("applicationCount");
    if(count) count.textContent=businessDevelopmentData.applications.length;
    document.getElementById("generatedSiteId").textContent=generatedId;
    document.getElementById("submittedViabilityStatus").textContent=status;

    B2B.openModal("proposalSuccessModal");
    if(typeof window!=='undefined'&&window.B2BNotify)window.B2BNotify({title:isNew?`Site proposal ${generatedId} submitted.`:`Site proposal ${generatedId} updated.`,icon:"map-pin-check",section:"applications"});
    window.bdDraftId=null;
    window.bdDraftSubmittedAt=null;
    window.bdUploadedDraft=null;
    window.bdDraftDirty=false;
    delete window.bdProposalDraft;
    editingApplication=null;
    const titleEl=document.getElementById("proposalModalTitle");
    if(titleEl) titleEl.textContent="New Site Proposal";
    const landTitleInput=document.getElementById("landTitleFiles");
    if(landTitleInput) landTitleInput.required=true;
    form.reset();
    currentProposalAssessment=null;
    window.bdClearAssessment?.();
    proposalMarker?.remove();proposalMarker=null;
    proposalRadiusCircle?.remove();proposalRadiusCircle=null;
    const submit=document.getElementById("submitProposalBtn");
    if(submit){submit.disabled=true;submit.textContent="Submit Proposal";}
    const uploads=document.getElementById("uploadedFiles");
    if(uploads) uploads.innerHTML="";
    clearSitePhoto();
    const locationResults=document.getElementById("locationResults");
    if(locationResults) locationResults.innerHTML="";
}

function escapeProposalHtml(value){
    return String(value).replace(/[&<>'"]/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#039;",'"':"&quot;"}[char]));
}

document.addEventListener("DOMContentLoaded",initializeProposalControls);
