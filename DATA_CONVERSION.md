# IG2S5-2 — Data Conversion

## 1. Data Inventory

This section identifies the existing sample data sources and corresponding Firestore collections for the Supply Chain Officer's Inventory and Business Development Officer's New Site Proposal Map.

### 1.1 Supply Chain Officer — Inventory

**Source:** `src/js/supply-chain.js`  
**Target:** Firestore collection `supplyDeliveries`

The `deliveryRecords` array contains four bundled sample delivery records. Inventory and delivery readiness information are derived from these records.

| Document ID | Item | Expected | Received | Status |
|---|---|---:|---:|---|
| DEL-2026-0731 | POS Terminals | 4 | 2 | Incomplete |
| DEL-2026-0734 | Kitchen Equipment Package | 14 | 14 | Received |
| DEL-2026-0725 | Opening Inventory Batch B | 100 | 94 | Incomplete |
| DEL-2026-0735 | Packaging & Consumables | 86 | 0 | Scheduled |

**Existing fields:** `id`, `issueId`, `item`, `branch`, `supplier`, `expected`, `received`, `schedule`, `date`, `status`, and `note`.

Firestore records may also contain metadata such as `order`, `seededAt`, `createdAt`, and `updatedAt`.

The existing `supplyDeliveries` collection contains five documents. Four correspond to the bundled samples, while `DEL-2026-0736` contains values that appear inconsistent with the bundled sample records and should be reviewed before migration.

### 1.2 Business Development Officer — New Site Proposal Map

**Source:** `src/js/business-development-data.js` and `src/js/business-development.js`  
**Target:** Firestore collection `siteApplications`

The `businessDevelopmentData.applications` array in `business-development-data.js` contains seven bundled site application records. These records represent proposed expansion locations with varying statuses and levels of detail.

| Document ID | Proposed Location | Municipality | Status |
|---|---|---|---|
| SP-2026-027 | Mexico Shell | Mexico, Pampanga | Ready for Submission |
| PROP-2026-014 | Pulilan Junction | Pulilan, Bulacan | Under Analysis |
| SP-2026-038 | Calumpit Mc Arthur Highway | Calumpit, Bulacan | Needs Validation |
| SP-2026-041 | Bocaue Town Center | Bocaue, Bulacan | Submitted |
| SP-2026-044 | Balagtas Public Market | Balagtas, Bulacan | Archived |
| SP-2026-047 | San Jose del Monte Highway | San Jose del Monte, Bulacan | Submitted |
| SP-2026-051 | Meycauayan Junction | Meycauayan, Bulacan | Pending Review |

The source also contains three archive records under `businessDevelopmentData.archives`. These include SP-2026-044, SP-2026-019 (Malolos Heritage District), and SP-2026-022 (Pulilan Town Center). The archive records should be considered separately from the seven application records to avoid counting duplicate proposal IDs as additional applications.

The map implementation also defines a staged location:

| Field | Sample value |
|---|---|
| Label | Pulilan Junction, Longos, Pulilan, Bulacan |
| Formatted address | Pulilan Junction, Longos, Pulilan, Bulacan |
| Latitude | 14.9012 |
| Longitude | 120.8496 |
| Municipality | Pulilan |
| Province | Bulacan / Central Luzon |

**Map-related fields:** `location`, `municipality`, `province`, `formattedAddress`, `latitude`, and `longitude`.

The proposal submission function prepares these fields in the application object and saves it to `siteApplications` using the application ID as the document ID.

The existing Firestore collection contains 12 documents. Five detailed property records contain geographic coordinates and formatted addresses, while seven older summary-style records do not show these map-related fields.

Missing coordinates must not be replaced with invented values.

### 1.3 Initial Findings

1. Supply Chain inventory information is derived from delivery records rather than a separate inventory dataset.
2. Both target Firestore collections are already populated, so existing document IDs must be checked before importing.
3. Some records contain incomplete or questionable values that require validation.
4. Business Development records have inconsistent location fields due to differences between older and newer records.
5. Existing seeding functions initialize empty collections but do not provide complete synchronization or migration for populated collections.

## 2. Data Mapping and Validation

### 2.1 Supply Chain Officer — Inventory

**Source:** `deliveryRecords`  
**Target:** `supplyDeliveries`  
**Document ID:** The value of the `id` field.

| Source field | Target field | Data type | Validation |
|---|---|---|---|
| `id` | Document ID and `id` | String | Required and unique |
| `issueId` | `issueId` | String | Optional; must reference a valid issue when provided |
| `item` | `item` | String | Required and nonblank |
| `branch` | `branch` | String | Required and nonblank |
| `supplier` | `supplier` | String | Required and nonblank |
| `expected` | `expected` | Number | Required; must be a whole number greater than or equal to 1 |
| `received` | `received` | Number | Required; must be a whole number greater than or equal to 0 and must not exceed `expected` |
| `schedule` | `schedule` | String | Recommended to be nonblank when provided |
| `date` | `date` | String | Must follow `YYYY-MM-DD` when provided |
| `status` | `status` | String | Required; must be an approved delivery status |
| `note` | `note` | String | Optional |

Metadata such as `order`, `seededAt`, `createdAt`, and `updatedAt` should be preserved where appropriate.

### 2.2 Business Development Officer — New Site Proposal Map

**Source:** Proposal submission function in `business-development.js`  
**Target:** `siteApplications`  
**Document ID:** The value of the proposal's `id` field.

| Source field | Target field | Data type | Validation |
|---|---|---|---|
| `id` | Document ID and `id` | String | Required and unique |
| `location` | `location` | String | Required and nonblank |
| `municipality` | `municipality` | String | Required and nonblank |
| `province` | `province` | String | Required and nonblank |
| `formattedAddress` | `formattedAddress` | String | Required for new map-enabled proposals |
| `latitude` | `latitude` | Number | Required for new map-enabled proposals; must be between -90 and 90 |
| `longitude` | `longitude` | Number | Required for new map-enabled proposals; must be between -180 and 180 |

**Additional validation rules:**

1. Latitude and longitude must be provided together.
2. Coordinates must correspond to the submitted property location.
3. Existing records without coordinates must retain their original values unless their actual locations can be verified.
4. Existing application IDs must be checked before importing to prevent accidental overwriting.

**Note:** These are proposed conversion rules. They are not all currently enforced by the application.

## 3. Migration Sequence

The following sequence is recommended for converting the existing sample records safely.

| Step | Activity | Description |
|---|---|---|
| 1 | Identify source data | Retrieve the sample delivery records and proposal records from their respective JavaScript files. |
| 2 | Inspect existing records | Check the target Firestore collections for existing document IDs, duplicates, and incomplete records. |
| 3 | Map fields | Match source fields with their corresponding Firestore fields using the mappings in Section 2. |
| 4 | Validate records | Check required fields, data types, quantities, IDs, and geographic coordinates. Flag questionable records for review. |
| 5 | Prepare import fixture | Create a small JSON fixture containing representative, validated sample records. |
| 6 | Test import | Import the fixture into a separate test environment or Firebase test project and verify the resulting documents. |
| 7 | Verify results | Compare imported documents with the source records and confirm that field values and document IDs are correct. |

**Important:** The existing backend uses seeding functions that only initialize empty collections. The Business Development backend also uses document writes that can replace existing records with the same ID. Therefore, migration testing must use a safe test environment and avoid overwriting existing production records.

## 4. Sample Import Fixture

A small JSON fixture was prepared to demonstrate the expected document structure for the two target Firestore collections. It contains one representative Supply Chain delivery record and one Business Development proposal location record.

**Fixture file:** `fixtures/data-conversion-fixture.json`

The fixture contains the following sample records:

| Collection | Document ID | Purpose |
|---|---|---|
| `supplyDeliveries` | `DEL-2026-0731` | Represents a delivery record with incomplete received quantities. |
| `siteApplications` | `TEST-PROP-001` | Represents a proposal location with a formatted address and geographic coordinates. |

The Supply Chain record uses values from the existing `deliveryRecords` array. The Business Development record uses the staged Pulilan Junction location defined in `business-development.js`. The `TEST-PROP-001` ID is a test identifier and does not represent an existing production proposal.

### Fixture Verification

The sample fixture was validated locally using Node.js. The following checks passed:

- Valid JSON syntax.
- Presence of the Supply Chain delivery fixture.
- Presence of the Business Development proposal location fixture.
- Delivery quantity validation (`received` does not exceed `expected`).
- Geographic coordinate validation (latitude and longitude are within valid ranges).

**Note:** These checks confirm the JSON structure and basic validation rules. They do not represent an actual Firestore import. The fixture is intended for isolated testing and must not be uploaded directly to the production Firebase project.