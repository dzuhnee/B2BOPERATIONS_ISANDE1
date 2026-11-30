/* ==========================================================
   BEE-TO-BEE OPERATIONS
   SITE VIABILITY SCORING — LIVE BACKEND

   Replaces the former client-side Math.random() generators with a
   deterministic score computed from real OpenStreetMap data (via the
   public Overpass API) plus the submitted lease/property figures.
   Same location + same inputs always produce the same score.
========================================================== */

const OVERPASS_ENDPOINT = "https://overpass-api.de/api/interpreter";

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function buildQuery(lat, lng) {
    return `
[out:json][timeout:12];
node(around:1000,${lat},${lng})[amenity~"^(school|university|college)$"]->.schools;
(
  node(around:800,${lat},${lng})[shop~"^(mall|supermarket|department_store)$"];
  way(around:800,${lat},${lng})[landuse=retail];
)->.malls;
node(around:500,${lat},${lng})[shop~"^(convenience|supermarket)$"]->.competitors;
(
  node(around:400,${lat},${lng})[highway=bus_stop];
  node(around:400,${lat},${lng})[railway~"^(station|halt)$"];
  node(around:400,${lat},${lng})[amenity=bus_station];
)->.transport;
way(around:300,${lat},${lng})[highway~"^(primary|secondary|tertiary|trunk|residential|unclassified|service)$"]->.roads;
way(around:150,${lat},${lng})[highway~"^(primary|secondary|tertiary|trunk)$"]->.majorroads;
.schools out count;
.malls out count;
.competitors out count;
.transport out count;
.roads out count;
.majorroads out count;
`.trim();
}

const RETRYABLE_STATUS = new Set([429, 502, 503, 504]);
const REQUEST_TIMEOUT_MS = 12000;
const MAX_ATTEMPTS = 2;

async function queryOverpass(lat, lng, attempt = 0) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    let response;
    try {
        response = await fetch(OVERPASS_ENDPOINT, {
            method: "POST",
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                // The public instance's anti-bot layer rejects requests with no
                // descriptive User-Agent (406), independent of query correctness.
                "User-Agent": "BeeToBeeOperations/1.0 (site-viability tool; contact: business-development@5joys.com)"
            },
            body: `data=${encodeURIComponent(buildQuery(lat, lng))}`,
            signal: controller.signal
        });
    } catch (error) {
        if (error.name === "AbortError" && attempt < MAX_ATTEMPTS) {
            return queryOverpass(lat, lng, attempt + 1);
        }
        throw new Error(error.name === "AbortError" ? "Overpass API timed out" : error.message);
    } finally {
        clearTimeout(timer);
    }

    if (!response.ok) {
        if (RETRYABLE_STATUS.has(response.status) && attempt < MAX_ATTEMPTS) {
            await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
            return queryOverpass(lat, lng, attempt + 1);
        }
        throw new Error(`Overpass API responded with ${response.status}`);
    }

    return response.json();
}

async function fetchNearbyCounts(lat, lng) {
    const data = await queryOverpass(lat, lng);
    const counts = data.elements
        .filter(element => element.type === "count")
        .map(element => Number(element.tags?.total || 0));

    const [schoolCount, mallCount, competitorCount, transportCount, roadCount, majorRoadCount] = counts;
    return { schoolCount, mallCount, competitorCount, transportCount, roadCount, majorRoadCount };
}

function scoreLocation(counts) {
    const footTraffic = clamp(Math.round(40 + counts.majorRoadCount * 9 + counts.transportCount * 7), 30, 98);
    const accessibility = clamp(Math.round(42 + counts.roadCount * 5 + counts.transportCount * 4), 30, 97);
    const schools = clamp(Math.round(48 + counts.schoolCount * 8), 40, 97);
    const commercialActivity = clamp(Math.round(46 + counts.mallCount * 9), 35, 97);
    const competition = clamp(Math.round(95 - counts.competitorCount * 9), 20, 95);

    const locationScore = Math.round(
        footTraffic * 0.30 +
        schools * 0.15 +
        commercialActivity * 0.20 +
        accessibility * 0.20 +
        competition * 0.15
    );

    return { footTraffic, accessibility, schools, commercialActivity, competition, locationScore };
}

function scoreLease(monthlyRent, floorArea) {
    if (!monthlyRent || !floorArea) return null;
    return clamp(Math.round(94 - (monthlyRent / floorArea) * 0.055), 45, 96);
}

function scoreProperty(floorArea, frontage, parkingSlots) {
    if (!floorArea && !frontage && !parkingSlots) return null;
    return clamp(
        Math.round(62 + Math.min((floorArea || 0) / 12, 18) + Math.min(frontage || 0, 12) + Math.min(parkingSlots || 0, 8)),
        55,
        98
    );
}

module.exports = async function handler(req, res) {
    const params = req.method === "POST" ? (req.body || {}) : (req.query || {});
    const lat = Number(params.lat);
    const lng = Number(params.lng);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        res.status(400).json({ error: "lat and lng are required numbers." });
        return;
    }

    try {
        const counts = await fetchNearbyCounts(lat, lng);
        const location = scoreLocation(counts);

        const lease = scoreLease(Number(params.monthlyRent), Number(params.floorArea));
        const property = scoreProperty(Number(params.floorArea), Number(params.frontage), Number(params.parkingSlots));

        const score = lease != null && property != null
            ? Math.round(location.locationScore * 0.65 + lease * 0.18 + property * 0.17)
            : location.locationScore;

        res.status(200).json({
            score,
            locationScore: location.locationScore,
            footTraffic: location.footTraffic,
            accessibility: location.accessibility,
            schools: location.schools,
            commercialActivity: location.commercialActivity,
            competition: location.competition,
            lease,
            property,
            counts
        });
    } catch (error) {
        console.error("Viability lookup failed:", error);
        res.status(502).json({ error: "Could not reach live location data. Try again." });
    }
};
