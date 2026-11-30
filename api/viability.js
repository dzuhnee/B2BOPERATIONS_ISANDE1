/* ==========================================================
   BEE-TO-BEE OPERATIONS
   SITE VIABILITY SCORING — LIVE BACKEND

   Replaces the former client-side Math.random() generators with a
   deterministic score computed from real OpenStreetMap data (via the
   public Overpass API) plus the submitted lease/property figures.
   Same location + same inputs always produce the same score.
========================================================== */

const { getCache } = require("@vercel/functions");

// OSM features near a point change rarely, so a successful lookup is cached
// for a week keyed by a ~11m-precision grid cell. This makes repeat/retry
// lookups of the same site instant and shields the app from Overpass's
// public-instance rate limiting and outages. Failures are never cached (see
// getCategoryCount) so a later request gets a fresh chance to succeed.
const COUNTS_CACHE_TTL_SECONDS = 60 * 60 * 24 * 7;

// overpass.kumi.systems was dropped: it never completed a connection in
// testing (no response to even a plain GET across multiple attempts),
// unlike the two mirrors below which at least connect and respond.
const OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter"
];

const GEOAPIFY_ENDPOINT = "https://api.geoapify.com/v2/places";
const GEOAPIFY_CATEGORIES = {
    schoolCount: { radius: 1000, categories: "education.school,education.university,education.college" },
    mallCount: { radius: 800, categories: "commercial.shopping_mall,commercial.supermarket,commercial.department_store" },
    competitorCount: { radius: 500, categories: "catering.fast_food" },
    transportCount: { radius: 400, categories: "public_transport" }
};

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

// One small, independent query per category instead of one combined query.
// A combined query fails (or is slow) as a whole on the public Overpass
// instances; splitting means a failure for "malls" no longer also blows up
// "schools", "competitors", etc.
// The four categories shown in the Live Nearby Context UI fetch full
// elements ("out body") instead of a bare count, so a name is available for
// each one when Overpass is used (Geoapify is primary; see
// queryGeoapifyCategory). roadCount/majorRoadCount are score-only internals
// never shown in that UI, so they keep the cheaper "out count" form.
const CATEGORY_QUERIES = {
    schoolCount: (lat, lng) => `[out:json][timeout:10];node(around:1000,${lat},${lng})[amenity~"^(school|university|college)$"];out body;`,
    mallCount: (lat, lng) => `[out:json][timeout:10];(node(around:800,${lat},${lng})[shop~"^(mall|supermarket|department_store)$"];way(around:800,${lat},${lng})[landuse=retail];);out body;`,
    competitorCount: (lat, lng) => `[out:json][timeout:10];node(around:500,${lat},${lng})[shop~"^(convenience|supermarket)$"];out body;`,
    transportCount: (lat, lng) => `[out:json][timeout:10];(node(around:400,${lat},${lng})[highway=bus_stop];node(around:400,${lat},${lng})[railway~"^(station|halt)$"];node(around:400,${lat},${lng})[amenity=bus_station];);out body;`,
    roadCount: (lat, lng) => `[out:json][timeout:10];way(around:300,${lat},${lng})[highway~"^(primary|secondary|tertiary|trunk|residential|unclassified|service)$"];out count;`,
    majorRoadCount: (lat, lng) => `[out:json][timeout:10];way(around:150,${lat},${lng})[highway~"^(primary|secondary|tertiary|trunk)$"];out count;`
};

const REQUEST_TIMEOUT_MS = 6000;

// Named places are shown in the Live Nearby Context UI as a representative
// sample, not an exhaustive list -- the count (which always reflects every
// matching place, not just the ones listed here) is what the score uses.
const PLACES_DISPLAY_LIMIT = 15;

// Throws on anything that isn't a trustworthy result: a non-2xx status, a
// body that isn't JSON, an Overpass "remark" error (Overpass returns 200
// with a remark field when a query fails server-side, e.g. rate limiting or
// an internal timeout), or a missing/malformed elements array. Promise.any
// below only ever resolves with a real {count, places} as a result of this.
async function queryCategoryAtEndpoint(endpoint, category, lat, lng) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
        const response = await fetch(endpoint, {
            method: "POST",
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                // The public instances' anti-bot layer rejects requests with no
                // descriptive User-Agent (406), independent of query correctness.
                "User-Agent": "BeeToBeeOperations/1.0 (site-viability tool; contact: business-development@5joys.com)"
            },
            body: `data=${encodeURIComponent(CATEGORY_QUERIES[category](lat, lng))}`,
            signal: controller.signal
        });

        if (!response.ok) throw new Error(`${endpoint} responded with ${response.status}`);

        const text = await response.text();
        let json;
        try {
            json = JSON.parse(text);
        } catch {
            throw new Error(`${endpoint} returned a non-JSON body: ${text.slice(0, 200)}`);
        }

        if (json.remark) throw new Error(`${endpoint} returned a remark error: ${json.remark}`);
        if (!Array.isArray(json.elements)) {
            throw new Error(`${endpoint} returned an unexpected shape: ${JSON.stringify(json).slice(0, 200)}`);
        }

        // roadCount/majorRoadCount use "out count;" (a single count-type
        // pseudo-element); the other categories use "out body;" (the real
        // matching elements, so a name is available for each).
        if (json.elements[0]?.type === "count") {
            if (json.elements[0]?.tags?.total === undefined) {
                throw new Error(`${endpoint} returned an unexpected shape: ${JSON.stringify(json).slice(0, 200)}`);
            }
            return { count: Number(json.elements[0].tags.total), places: [] };
        }

        const places = json.elements.map(element => element.tags?.name).filter(Boolean).slice(0, PLACES_DISPLAY_LIMIT);
        return { count: json.elements.length, places };
    } catch (error) {
        throw new Error(error.name === "AbortError" ? `${endpoint} timed out after ${REQUEST_TIMEOUT_MS}ms` : error.message);
    } finally {
        clearTimeout(timer);
    }
}

// Public Overpass instances get rate-limited or go down independently and
// unpredictably, so all mirrors are queried at once for this one category
// and whichever answers first with valid data wins.
async function queryCategory(category, lat, lng) {
    try {
        return await Promise.any(OVERPASS_ENDPOINTS.map(endpoint => queryCategoryAtEndpoint(endpoint, category, lat, lng)));
    } catch (error) {
        // AggregateError: every mirror failed. Log each mirror's own error so
        // failures are visible instead of being swallowed into one generic message.
        const errors = error.errors || [error];
        errors.forEach((mirrorError, index) => {
            console.error(`[viability] ${category} failed on mirror ${OVERPASS_ENDPOINTS[index] || "?"}:`, mirrorError.message);
        });
        throw error;
    }
}

async function queryGeoapifyCategory(category, lat, lng) {
    const apiKey = process.env.GEOAPIFY_KEY;
    if (!apiKey) throw new Error("GEOAPIFY_KEY is not configured");

    const config = GEOAPIFY_CATEGORIES[category];
    const params = new URLSearchParams({
        categories: config.categories,
        filter: `circle:${lng},${lat},${config.radius}`,
        limit: "500",
        apiKey
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
        const response = await fetch(`${GEOAPIFY_ENDPOINT}?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error(`Geoapify responded with ${response.status}`);
        const json = await response.json();
        if (!Array.isArray(json?.features)) throw new Error("Geoapify returned no valid features list");
        const places = json.features.map(feature => feature.properties?.name).filter(Boolean).slice(0, PLACES_DISPLAY_LIMIT);
        return { count: json.features.length, places };
    } catch (error) {
        throw new Error(error.name === "AbortError" ? `Geoapify timed out after ${REQUEST_TIMEOUT_MS}ms` : error.message);
    } finally {
        clearTimeout(timer);
    }
}

async function getCategoryCount(cache, category, lat, lng) {
    // "v2" because the cached value's shape changed from a bare number to
    // {count, places} -- a new prefix avoids misreading a stale pre-change
    // entry during its remaining TTL.
    const key = `countv2:${category}:${lat.toFixed(4)}:${lng.toFixed(4)}`;
    const cached = await cache.get(key);
    if (cached !== null && cached !== undefined) return cached;

    try {
        let value;
        if (Object.hasOwn(GEOAPIFY_CATEGORIES, category)) {
            try {
                value = await queryGeoapifyCategory(category, lat, lng);
            } catch (error) {
                console.error(`[viability] Geoapify failed for ${category}: ${error.message}; falling back to Overpass`);
                value = await queryCategory(category, lat, lng);
            }
        } else {
            value = await queryCategory(category, lat, lng);
        }
        await cache.set(key, value, { ttl: COUNTS_CACHE_TTL_SECONDS, tags: ["viability-counts"] });
        return value;
    } catch (error) {
        // Do not cache a failure -- the next request should get a fresh attempt.
        console.error(`[viability] giving up on ${category} for ${lat},${lng}: all mirrors failed`);
        return null;
    }
}

async function fetchNearbyCounts(lat, lng) {
    if (!process.env.GEOAPIFY_KEY) {
        console.error("[viability] GEOAPIFY_KEY is missing; using Overpass for nearby place categories.");
    }
    const cache = getCache({ namespace: "viability" });
    const categories = Object.keys(CATEGORY_QUERIES);

    const values = await Promise.all(categories.map(category => getCategoryCount(cache, category, lat, lng)));
    const counts = {};
    const places = {};
    categories.forEach((category, index) => {
        const value = values[index];
        counts[category] = value === null ? null : value.count;
        places[category] = value === null ? null : value.places;
    });

    if (categories.every(category => counts[category] === null)) {
        throw new Error("All categories failed on every Overpass mirror.");
    }

    return { counts, places };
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
        const { counts, places } = await fetchNearbyCounts(lat, lng);
        // scoreLocation's formula is unchanged; a category that failed on every
        // mirror (null) is treated as 0 for this calculation only, the same way
        // a confirmed zero nearby would be. The raw counts below -- which keep
        // null for a failed category -- are what the client uses to tell
        // "confirmed zero" apart from "unavailable".
        const location = scoreLocation({
            schoolCount: counts.schoolCount ?? 0,
            mallCount: counts.mallCount ?? 0,
            competitorCount: counts.competitorCount ?? 0,
            transportCount: counts.transportCount ?? 0,
            roadCount: counts.roadCount ?? 0,
            majorRoadCount: counts.majorRoadCount ?? 0
        });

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
            counts,
            places: {
                schoolCount: places.schoolCount,
                mallCount: places.mallCount,
                competitorCount: places.competitorCount,
                transportCount: places.transportCount
            }
        });
    } catch (error) {
        console.error("Viability lookup failed:", error);
        res.status(502).json({ error: "Could not reach live location data. Try again." });
    }
};
