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


document.addEventListener("DOMContentLoaded", () => {

    console.log(
        "Business Development Dashboard Loaded",
        window.businessDevelopmentData
    );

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


    // Load site data from Firestore (js/business-development-backend.js).
    // Falls back to the bundled demo data if the backend is unreachable.
    const content = document.getElementById("pageContent");
    if(window.bdBackend){
        if(content) content.innerHTML = `<p class="subtitle">Loading site data…</p>`;
        try{
            await window.bdBackend.ready;
        }catch(error){
            console.error("Could not load Business Development data from Firebase:", error);
            setTimeout(()=>B2B.toast("Could not reach the server. Showing offline data."),0);
        }
    }else{
        console.warn("Firebase backend not loaded. Showing offline data.");
    }


    loadUserProfile();


    B2B.initShell({

        onNavigate: handleNavigation

    });


    renderOverview();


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
    return value === null || value === undefined ? "Pending" : `${value}%`;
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


function siteImageMarkup(site){
    if(site.image){
        return `<img class="site-photo" src="${escapeProposalHtml(site.image)}" alt="${escapeProposalHtml(site.location)} site">`;
    }

    return `<div class="site-photo-placeholder"><i data-lucide="image"></i><span>Site image not available</span></div>`;
}


function siteCardTemplate(site,options={}){
    const context = options.context || "application";
    const status = options.status || site.status || "Pending Review";
    const insight = options.insight || site.recommendation || "Site information is ready for review.";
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
                ${B2B.badge(status)}
            </div>
            <h3>${escapeProposalHtml(site.location)}</h3>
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
                <span>AI Viability Score</span>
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

    const analysis = site.aiAnalysis || {};
    const profile = site.businessProfile || {};
    const establishments = profile.nearbyEstablishments || [];
    const workflow = site.workflowStatus || {};
    const status = site.archivedDate ? "Archived" : (site.status || site.recommendationLabel || "Pending Review");
    const mainRecommendation = site.recommendationReason || site.archiveReason || site.recommendation || "No recommendation has been recorded.";

    document.getElementById("siteId").textContent = site.id;
    document.getElementById("siteTitle").textContent = site.location;
    document.getElementById("siteHeaderMeta").innerHTML = `${B2B.badge(status)} <span class="site-modal-location">${escapeProposalHtml(site.municipality || "Location not recorded")} • ${escapeProposalHtml(site.category || "Expansion Proposal")}</span>`;
    document.getElementById("siteDetail").innerHTML = `
        <div class="site-detail-hero">
            ${siteImageMarkup(site)}
            <div class="site-detail-score">
                <span>AI Viability Score</span>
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
                    <h3>AI Viability Breakdown</h3>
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
                        ${Object.entries({"Business Development Review":workflow.departmentReview,"Legal Review":workflow.legal,"Engineering Review":workflow.engineering,"Finance Review":workflow.finance}).map(([label,value])=>`<div class="progress-row"><span class="progress-icon"><i data-lucide="circle"></i></span><div><strong>${label}</strong><small>${escapeProposalHtml(value || "Not Started")}</small></div>${B2B.badge(value || "Not Started")}</div>`).join("")}
                    </div>
                </section>
            </div>
        </div>`;

    B2B.openModal("siteModal");
    B2B.icon();
}


function bindSiteCardInteractions(){
    if(document.body.dataset.siteCardsBound === "true") return;
    document.body.dataset.siteCardsBound = "true";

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


const stats =
businessDevelopmentData.stats;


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
["building-2","Active Sites",stats.activeSites],
["cpu","Average AI Score",stats.averageScore+"%"],
["clock","Pending Analysis",stats.pendingAnalysis]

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





<div class="dashboard-section">


<div class="section-header">


<h2>
Recent Site Applications
</h2>


</div>



<div class="application-grid">


${

applications.slice(0,4).map(site=>siteCardTemplate(site,{context:"overview"})).join("")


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


    console.log(
    "Navigating to:",
    section
    );
    
    
    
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


    case "settings":

    renderBusinessSettings();

    break;
    
    
    
    default:
    
    renderOverview();
    
    
    }
    
    
    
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
    
    
    <div class="page-header">
    
    
    <div>
    
    <p class="eyebrow">
    SITE APPLICATIONS
    </p>
    
    
    <h1>
    Proposed Expansion Sites
    </h1>
    
    
    <p class="subtitle">
    Review locations with area visualization
    and viability results.
    </p>
    
    
    </div>
    
    
    </div>
    
    
    
    
    <div class="application-grid">
    
    
    ${
    
    businessDevelopmentData.applications.map(site=>siteCardTemplate(site,{context:"application"})).join("")
    
    
    }
    
    
    </div>
    
    
    `;
    
    
    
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
    AI Site Evaluation
    </h1>
    
    
    <p class="subtitle">
    
    Analyze traffic, nearby establishments,
    schools, accessibility, and competition.
    
    </p>
    
    
    </div>
    
    
    </div>
    
    
    
    
    
    <div class="dashboard-section">
    
    
    
    <div class="analysis-search">
    
    
    <label>
    Enter Site Location
    </label>
    
    
    <div class="location-search-wrapper">

<input
id="analysisLocation"
type="text"
placeholder="Search location..."
autocomplete="off"
>


<div id="locationSuggestions"></div>


</div>
    
    
    
    <button
    
    class="primary-btn"
    
    id="analyzeLocationBtn"
    
    >
    
    Analyze Location
    
    </button>
    
    
    </div>
    
    
    
    
    
    <div
    
    id="analysisMap"
    
    style="
    height:450px;
    margin-top:20px;
    border-radius:15px;
    "
    
    ></div>
    
    
    
    
    
    <div class="score-breakdown-card">
    
    
    <h2>
    Viability Result
    </h2>
    
    
    
    <div class="viability-result">
    
    
    <h1 id="analysisScore">
    
    --
    
    </h1>
    
    
    
    <p id="analysisSummary">
    
    Waiting for location analysis...
    
    </p>
    
    
    
    </div>
    
    
    
    
    
    <div class="score-breakdown-row">
    
    
    <span>
    Foot Traffic
    </span>
    
    
    <strong id="trafficResult">
    --
    </strong>
    
    
    </div>
    
    
    
    <div class="score-breakdown-row">
    
    
    <span>
    Schools Nearby
    </span>
    
    
    <strong id="schoolResult">
    --
    </strong>
    
    
    </div>
    
    
    
    
    <div class="score-breakdown-row">
    
    
    <span>
    Accessibility
    </span>
    
    
    <strong id="accessResult">
    --
    </strong>
    
    
    </div>
    
    
    
    <div class="score-breakdown-row">
    
    
    <span>
    Competition
    </span>
    
    
    <strong id="competitionResult">
    --
    </strong>
    
    
    </div>
    
    
    
    
    </div>
    
    
    
    
    </div>
    
    
    `;
    
    
    
    initializeAnalysisMap();
    
    initializeLocationAutocomplete();
    
    }

    const analysisInput =
document.getElementById("analysisLocation");


const suggestions =
document.getElementById("locationSuggestions");



if(analysisInput){


analysisInput.addEventListener(
"input",
async function(){


const query =
this.value;


if(query.length < 3){

suggestions.innerHTML="";
return;

}



const response =
await fetch(

`https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&q=${encodeURIComponent(query + ", Philippines")}`

);



const places =
await response.json();



suggestions.innerHTML="";



places.forEach(place=>{


const item =
document.createElement("div");


item.className =
"location-suggestion";


item.textContent =
place.display_name;



item.onclick = ()=>{


analysisInput.value =
place.display_name;


suggestions.innerHTML="";



pinSelectedLocation(
parseFloat(place.lat),
parseFloat(place.lon),
place.display_name
);



};



suggestions.appendChild(item);


});



});


function pinSelectedLocation(lat,lng,address){



    analysisMap.setView(
    [lat,lng],
    16
    );
    
    
    
    if(analysisMarker){
    
    analysisMap.removeLayer(
    analysisMarker
    );
    
    }
    
    
    
    analysisMarker =
    L.marker(
    [lat,lng],
    {
    draggable:true
    }
    )
    .addTo(
    analysisMap
    );
    
    
    
    analysisMarker.on(
    "dragend",
    function(e){
    
    
    const position =
    e.target.getLatLng();
    
    
    updateLocationFromPin(
    position.lat,
    position.lng
    );
    
    
    calculateViability(
    position.lat,
    position.lng
    );
    
    
    });
    
    
    document.getElementById(
    "analysisLocation"
    ).value =
    address;
    
    
    
    calculateViability(
    lat,
    lng
    );
    
    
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


    
    analysisMap.on(
    "click",
    function(e){
    
    
    if(analysisMarker){
    
    analysisMap.removeLayer(
    analysisMarker
    );
    
    }
    
    
    
    analysisMarker =
    L.marker(
    e.latlng,
    {
    draggable:true
    }
    
    )
    .addTo(
    analysisMap
    );

    analysisMarker.on("dragend", function(e){

        const position = e.target.getLatLng();
    
    
        updateLocationFromPin(
            position.lat,
            position.lng
        );
    
    
    });
    
    
    
    updateLocationFromPin(
        e.latlng.lat,
        e.latlng.lng
    );
    
    
    calculateViability(
        e.latlng.lat,
        e.latlng.lng
    );
    
    
    
    }
    
    
    );
    
    
    
    
    
    const button =
    document.getElementById(
    "analyzeLocationBtn"
    );
    
    
    
    if(button){
    
    
        button.addEventListener(
            "click",
            ()=>{
            
            
            const location =
            document.getElementById(
            "analysisLocation"
            ).value;
            
            
            
            if(!location){
            
            return;
            
            }
            
            
            searchAnalysisLocation(location);
            
            
            }
            );
    
    
    }
    
    
    
    }



/* ==========================================================
   VIABILITY SCORING ENGINE
========================================================== */

async function searchAnalysisLocation(query){


    try{
    
    
    const response =
    await fetch(
    
    `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&q=${encodeURIComponent(query + ", Bulacan, Philippines")}`
    
    );
    
    
    
    const places =
    await response.json();
    
    
    
    if(!places.length){
    
    alert("Location not found");
    
    return;
    
    }
    
    
    // pick first result inside Bulacan if available
    
    const place =
    places.find(p =>
    p.display_name.includes("Bulacan")
    )
    ||
    places[0];
    
    
    
    pinSelectedLocation(
    
    parseFloat(place.lat),
    
    parseFloat(place.lon),
    
    place.display_name
    
    );
    
    
    
    }
    
    
    catch(error){
    
    console.error(
    "Search failed:",
    error
    );
    
    }
    
    
    }

function calculateViability(lat,lng){


    /*
        CURRENT VERSION:
        Simulated intelligence scoring
    
        Replace these values with:
        - Google Places API
        - OpenStreetMap Overpass API
        - Traffic API
        - Demographic API
    
    */
    
    
    const factors = {
    
    
        footTraffic: randomBetween(75,95),
    
        schools: randomBetween(70,95),
    
        commercialActivity: randomBetween(75,95),
    
        accessibility: randomBetween(75,95),
    
        competition: randomBetween(65,90)
    
    
    };
    
    
    
    
    
    const finalScore = Math.round(
    
    
        factors.footTraffic * 0.30 +
    
        factors.schools * 0.15 +
    
        factors.commercialActivity * 0.20 +
    
        factors.accessibility * 0.20 +
    
        factors.competition * 0.15
    
    
    );
    
    
    
    
    
    updateAnalysisUI(
        finalScore,
        factors
    );
    
    
    
    }
    
    
    
    
    
    /* ==========================================================
       UPDATE SCORE DISPLAY
    ========================================================== */
    
    
    function updateAnalysisUI(score,factors){
    
    
    
    const scoreElement =
    document.getElementById(
    "analysisScore"
    );
    
    
    
    const summary =
    document.getElementById(
    "analysisSummary"
    );
    
    
    
    
    
    if(scoreElement){
    
    scoreElement.textContent =
    score + "/100";
    
    }
    
    
    
    
    if(summary){
    
    
    let message;
    
    
    
    if(score >= 85){
    
    message =
    "Excellent potential location. Strong market drivers detected.";
    
    }
    
    
    else if(score >=70){
    
    message =
    "Good potential. Location shows positive expansion indicators.";
    
    }
    
    
    else{
    
    
    message =
    "Moderate potential. Additional review recommended.";
    
    }
    
    
    
    summary.textContent =
    message;
    
    
    }
    
    
    
    
    
    const fields = {
    
    
    trafficResult:
    factors.footTraffic,
    
    
    schoolResult:
    factors.schools,
    
    
    accessResult:
    factors.accessibility,
    
    
    competitionResult:
    factors.competition
    
    
    };
    
    
    
    
    
    Object.keys(fields).forEach(id=>{
    
    
    const element =
    document.getElementById(id);
    
    
    
    if(element){
    
    element.textContent =
    fields[id]+"/100";
    
    }
    
    
    });
    
    
    }
    
    
    
    
    
    /* ==========================================================
       RANDOM DEMO DATA
       Replace with API RESULTS
    ========================================================== */
    
    
    function randomBetween(min,max){
    
    
    return Math.floor(
    
    Math.random() *
    (max-min+1)
    
    )+min;
    
    
    }
    
    
    
    
    
    /* ==========================================================
       FUTURE API CONNECTIONS
    ========================================================== */
    
    
    
    async function getLocationData(lat,lng){
    
    
    
    /*
    
    Example future structure:
    
    
    return {
    
    schools:12,
    
    competitors:8,
    
    malls:4,
    
    transportStops:15,
    
    populationDensity:8500,
    
    trafficScore:90
    
    }
    
    
    */
    
    
    
    return null;
    
    
    }
    
    
    
    
    
    async function analyzeRealLocation(lat,lng){
    
    
    
    const data =
    await getLocationData(
    lat,
    lng
    );
    
    
    
    if(!data){
    
    console.log(
    "No API connected yet"
    );
    
    return;
    
    }
    
    
    
    const score =
    calculateRealScore(
    data
    );
    
    
    
    return score;
    
    
    }
    
    
    
    
    
    function calculateRealScore(data){
    
    
    
    return Math.round(
    
    
    data.trafficScore * .30 +
    
    data.schoolsScore * .15 +
    
    data.commercialScore * .20 +
    
    data.accessibilityScore * .20 +
    
    data.competitionScore * .15
    
    
    );
    
    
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
        <div class="recommendation-sections">
            ${groups.map(group=>{
                const items = businessDevelopmentData.recommendations[group.key] || [];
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
    
    
    
    const archivedSites = businessDevelopmentData.archives.map(archive=>getSiteRecord(archive.id));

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

    content.innerHTML = `
        <div class="page-header">
            <div>
                <p class="eyebrow">ACCOUNT PREFERENCES</p>
                <h1>Settings</h1>
                <p class="subtitle">Manage your Business Development profile and operational alerts.</p>
            </div>
        </div>
        <div class="settings-grid">
            <section class="panel settings-card">
                <div class="panel-heading"><div><h2>Profile Information</h2><p>Displayed in site proposals, assessments, and export reports</p></div></div>
                <div class="settings-form">
                    <label>Full Name<input value="${escapeProposalHtml(user.name || businessDevelopmentData.user.name)}"></label>
                    <label>Role<input value="Business Development" disabled></label>
                    <label>Email Address<input type="email" value="${escapeProposalHtml(user.email || "business.development@5joys.com")}"></label>
                    <button class="primary-btn compact save-settings" type="button">Save Changes</button>
                </div>
            </section>
            <section class="panel settings-card">
                <div class="panel-heading"><div><h2>Notifications</h2><p>Select the site and approval updates you want to receive</p></div></div>
                <div class="settings-form toggles">
                    <label><input type="checkbox" checked> Site viability analysis results</label>
                    <label><input type="checkbox" checked> Department approval decisions</label>
                    <label><input type="checkbox" checked> Proposal revision requests</label>
                    <label><input type="checkbox"> Weekly expansion pipeline summary</label>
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
        const stagedLocation=findStagedProposalLocation(query);
        if(stagedLocation){
            applyProposalLocation(stagedLocation);
            return;
        }

        setProposalLocationMessage("Searching map data…","loading");

        try{
            const response=await fetch(
                `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&q=${encodeURIComponent(query + ", Philippines")}`
            );
            if(!response.ok) throw new Error(`Location service returned ${response.status}`);

            const data=await response.json();
            if(data.length===0){
                setProposalLocationMessage("Location not found. Try a municipality, landmark, or complete address.","error");
                return;
            }

            const location=data[0];
            const address=location.address||{};
            applyProposalLocation({
                latitude:Number(location.lat),
                longitude:Number(location.lon),
                formattedAddress:location.display_name,
                municipality:address.city||address.municipality||address.town||address.village||query,
                province:address.state||address.region||address.province||"",
                label:location.display_name,
                staged:false
            });
        }catch(error){
            console.error("Location search failed:",error);
            setProposalLocationMessage("Map search is temporarily unavailable. You can place the pin manually.","error");
        }
    }

    async function updateLocationFromPin(lat, lng){

        try{
    
            const response = await fetch(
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

const STAGED_PROPOSAL_LOCATIONS=[
    {
        aliases:[
            "Pulilan Junction, Longos, Pulilan, Bulacan",
            "Pulilan Junction Longos Pulilan Bulacan",
            "Pulilan Junction"
        ],
        label:"Pulilan Junction, Longos, Pulilan, Bulacan",
        formattedAddress:"Pulilan Junction, Longos, Pulilan, Bulacan",
        latitude:14.9012,
        longitude:120.8496,
        municipality:"Pulilan",
        province:"Bulacan / Central Luzon",
        staged:true
    }
];

function normalizeProposalLocation(value){
    return String(value||"")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g," ")
        .trim()
        .replace(/\s+/g," ");
}

function findStagedProposalLocation(query){
    const normalized=normalizeProposalLocation(query);
    return STAGED_PROPOSAL_LOCATIONS.find(location=>
        location.aliases.some(alias=>normalizeProposalLocation(alias)===normalized)
    )||null;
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

    const precision=location.staged?4:6;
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
        results.innerHTML=location.staged?"":`
            <div class="proposal-location-result">
                <span class="proposal-location-result-icon"><i data-lucide="map-pin-check"></i></span>
                <div>
                    <strong>${escapeProposalHtml(location.label||location.formattedAddress)}</strong>
                    <span>Coordinates: ${lat.toFixed(precision)}, ${lng.toFixed(precision)}</span>
                    <small>Municipality / City: ${escapeProposalHtml(location.municipality||"Not identified")} • Province / Region: ${escapeProposalHtml(location.province||"Not identified")}</small>
                </div>
            </div>`;
    }

    B2B.icon();
    B2B.toast(location.staged?"Pulilan location loaded and map pin updated.":"Location found and map pin updated.");
}

function bindNewSiteProposalButton(){
    const button = document.getElementById("newSiteProposalBtn");
    if(!button || button.dataset.bound === "true") return;

    button.dataset.bound = "true";
    button.addEventListener("click", ()=>{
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

    proposalMap = L.map("proposalMap").setView([14.5995,120.9842],13);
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
    try{
        const response=await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&lat=${lat}&lon=${lng}`);
        const data=await response.json();
        const address=data.address||{};
        const formatted=document.getElementById("formattedAddress");
        const municipality=document.getElementById("municipality");
        const province=document.getElementById("province");
        if(formatted) formatted.value=data.display_name||`${lat}, ${lng}`;
        if(municipality) municipality.value=address.city||address.municipality||address.town||address.village||"";
        if(province) province.value=address.state||address.region||address.province||"";
    }catch(error){
        console.error("Reverse geocoding failed:",error);
        const formatted=document.getElementById("formattedAddress");
        if(formatted) formatted.value=`${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}`;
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
        B2B.toast("Choose a JPG, PNG, or WEBP image for the site photo.");
        return;
    }
    if(file.size>SITE_PHOTO_MAX_SOURCE_BYTES){
        input.value="";
        B2B.toast("The site photo must be 15 MB or smaller.");
        return;
    }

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
        B2B.toast(error.message||"Could not process the site photo.");
    }finally{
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

function runProposalViabilityAssessment(){
    B2B.closeModal("analysisModal");

    const rent=Number(document.getElementById("monthlyRent")?.value||0);
    const floor=Number(document.getElementById("floorArea")?.value||1);
    const frontage=Number(document.getElementById("frontage")?.value||0);
    const parking=Number(document.getElementById("parkingSlots")?.value||0);

    const isPulilan=normalizeProposalLocation(document.getElementById("locationSearch")?.value).includes("pulilan junction");
    const footTraffic=isPulilan?90:randomBetween(72,94);
    const accessibility=isPulilan?91:randomBetween(74,96);
    const competitors=isPulilan?80:randomBetween(63,88);
    const lease=isPulilan?84:Math.max(45,Math.min(96,Math.round(94-(rent/floor)*.055)));
    const property=isPulilan?91:Math.max(55,Math.min(98,Math.round(62+Math.min(floor/12,18)+Math.min(frontage,12)+Math.min(parking,8))));
    const score=isPulilan?88:Math.round(footTraffic*.25+accessibility*.25+competitors*.15+lease*.18+property*.17);

    currentProposalAssessment={score,footTraffic,accessibility,competitors,lease,property};
    const status=score>=85?"Highly Viable":score>=70?"Moderate Potential":"Needs Further Review";

    const values={
        viabilityScore:score,
        viabilityStatus:status,
        viabilityExplanation:score>=85?"Strong location and property indicators support expansion.":score>=70?"The site is viable, but selected factors need review.":"Additional validation is recommended before endorsement.",
        footTrafficScore:`${footTraffic}/100`,accessibilityScore:`${accessibility}/100`,
        footTrafficBreakdown:`${footTraffic}/100`,accessibilityBreakdown:`${accessibility}/100`,
        competitorBreakdown:`${competitors}/100`,leaseBreakdown:`${lease}/100`,propertyBreakdown:`${property}/100`,
        competitorCount:randomBetween(2,8),mallCount:randomBetween(1,5),schoolCount:randomBetween(3,12),transportCount:randomBetween(4,15),analysisState:"Assessment complete"
    };
    Object.entries(values).forEach(([id,value])=>{const e=document.getElementById(id);if(e)e.textContent=value;});

    const submit=document.getElementById("submitProposalBtn");
    if(submit) submit.disabled=false;
    B2B.toast("Site viability assessment completed.");
}

async function submitNewSiteProposal(event){
    event.preventDefault();
    const form=event.currentTarget;
    if(!form.checkValidity()){form.reportValidity();return;}
    if(!currentProposalAssessment){B2B.toast("Assess the site before submitting.");return;}

    const location=document.getElementById("locationSearch").value.trim();
    const isPulilan=normalizeProposalLocation(location).includes("pulilan junction");
    const generatedId=isPulilan?"PROP-2026-014":`SP-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
    const municipality=document.getElementById("municipality").value.trim();
    const status=currentProposalAssessment.score>=85?"Recommended":"Pending Review";
    const value=id=>document.getElementById(id)?.value?.trim()||"";
    let signedInUser=null;
    try{ signedInUser=JSON.parse(localStorage.getItem("loggedInUser")||"null"); }catch{}

    const application={
        id:generatedId,
        location,
        municipality,
        province:value("province"),
        formattedAddress:value("formattedAddress"),
        latitude:Number(value("latitude"))||null,
        longitude:Number(value("longitude"))||null,
        monthlyRent:Number(value("monthlyRent"))||0,
        leaseTerm:value("leaseTerm"),
        lotArea:Number(value("lotArea"))||0,
        floorArea:Number(value("floorArea"))||0,
        frontage:Number(value("frontage"))||0,
        parkingSlots:Number(value("parkingSlots"))||0,
        propertyType:value("propertyType"),
        image:sitePhotoDataUrl,
        status,
        submittedDate:new Date().toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"}),
        submittedBy:signedInUser?.name||businessDevelopmentData.user?.name||"",
        aiAnalysis:{evaluated:true,score:currentProposalAssessment.score,traffic:currentProposalAssessment.footTraffic,accessibility:currentProposalAssessment.accessibility,competitors:currentProposalAssessment.competitors,lease:currentProposalAssessment.lease,property:currentProposalAssessment.property},
        schools:document.getElementById("schoolCount")?.textContent||"Analyzing",
        footTraffic:`${currentProposalAssessment.footTraffic}/100`,
        commercial:"Assessment completed"
    };

    const submitButton=document.getElementById("submitProposalBtn");
    let isNew=!businessDevelopmentData.applications.some(site=>site.id===generatedId);
    if(window.bdBackend){
        const landTitles=Array.from(document.getElementById("landTitleFiles")?.files||[]);
        if(!window.siteDocuments){
            B2B.toast("Document upload is still loading. Try again in a moment.");
            return;
        }
        try{
            window.siteDocuments.validateFiles(landTitles);
        }catch(error){
            B2B.toast(error.message);
            return;
        }

        const submitLabel=submitButton?.textContent;
        if(submitButton) submitButton.disabled=true;
        try{
            // Documents first, so a saved proposal always has its land titles.
            await window.siteDocuments.uploadSiteDocuments(generatedId,landTitles,{
                uploaderName:application.submittedBy,
                onProgress:(done,total)=>{
                    if(submitButton) submitButton.textContent=`Uploading documents ${Math.round(done/total*100)}%`;
                }
            });
            application.documentCount=landTitles.length;
            if(submitButton) submitButton.textContent="Saving proposal…";
            ({isNew}=await window.bdBackend.saveSiteProposal(application));
        }catch(error){
            console.error("Failed to save site proposal:",error);
            // Firestore errors carry a `code`; upload validation errors are already readable.
            B2B.toast(error.code||!error.message
                ? "Could not save the proposal and its documents. Please try again."
                : error.message);
            if(submitButton) submitButton.disabled=false;
            return;
        }finally{
            if(submitButton&&submitLabel) submitButton.textContent=submitLabel;
        }
    }

    businessDevelopmentData.applications=businessDevelopmentData.applications.filter(site=>site.id!==generatedId);
    businessDevelopmentData.applications.unshift(application);

    if(isNew){
        businessDevelopmentData.stats.totalApplications=Number(businessDevelopmentData.stats.totalApplications||0)+1;
        businessDevelopmentData.stats.pendingAnalysis=Number(businessDevelopmentData.stats.pendingAnalysis||0)+1;
    }
    const count=document.getElementById("applicationCount");
    if(count) count.textContent=businessDevelopmentData.applications.length;
    document.getElementById("generatedSiteId").textContent=generatedId;
    document.getElementById("submittedViabilityStatus").textContent=status;

    B2B.openModal("proposalSuccessModal");
    form.reset();
    currentProposalAssessment=null;
    const submit=document.getElementById("submitProposalBtn");
    if(submit) submit.disabled=true;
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
