/**
 * Static completeness audit for every persona dashboard.
 *
 * This does not exercise a browser or Firestore (see each persona's own
 * *-review.cjs for that). It checks the structural contract this app has
 * converged on across every persona today:
 *   - the expected files exist
 *   - the dashboard is Firestore-backed (not static fixture data)
 *   - no page auto-seeds Firestore with bundled sample data anymore
 *   - its Reports feature offers both CSV and a printable/PDF export
 *   - it has a real, data-driven "needs attention" surface
 *   - a successful save pushes a live notification (window.B2BNotify)
 *   - it has its own scripts/tests/*-review.cjs
 *
 * Run: node --test scripts/tests/persona-completeness.cjs
 * Or just: node scripts/tests/persona-completeness.cjs   (prints the table, no pass/fail exit code)
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const read = (relPath) => {
  try { return fs.readFileSync(path.join(ROOT, relPath), 'latin1'); } // latin1: never throws on odd bytes, good enough for substring/regex checks
  catch { return null; }
};
const exists = (relPath) => fs.existsSync(path.join(ROOT, relPath));

const ATTENTION_PATTERN = /attention-grid|bd-attention-grid|executive-attention|focus-grid|needs[\s-]?attention|requiring attention/i;
const FIRESTORE_PATTERN = /onSnapshot\(|watchCollection\(|from ['"]\.\/role-backend\.js['"]|from ['"]\.\/firebase\.js['"]/;
const CSV_PATTERN = /text\/csv/;
const PRINT_PATTERN = /window\.open\(|jsPDF\(/;
const NOTIFY_PATTERN = /B2BNotify\(/;
const TEST_PATTERN = /require\(['"]node:test['"]\)|test\(/;

/** Finds a non-empty literal seed array handed to watchCollection(name, [...]),
 * the one thing every persona was told to remove today. An empty `[]` is fine. */
function findAutoSeed(source) {
  const matches = [...source.matchAll(/watchCollection\(\s*[^,]+,\s*(\[[^\]]*\])/g)];
  return matches.filter((m) => m[1].replace(/\s/g, '') !== '[]').map((m) => m[0]);
}

function readMany(relPaths) {
  return relPaths
    .filter((p) => exists(p))
    .map((p) => ({ path: p, source: read(p) }));
}

/**
 * @param {string} name persona display name
 * @param {object} spec
 * @param {string} spec.html
 * @param {string[]} spec.js        persona-owned or shared JS files that implement its backend/UI
 * @param {string[]} spec.report    JS file(s) implementing the Reports export
 * @param {string[]} spec.css
 * @param {string[]} spec.test      scripts/tests/*.cjs file(s)
 * @param {boolean}  [spec.notifyNotApplicable] true for read-only dashboards with no save action
 */
function auditPersona(name, spec) {
  const findings = []; // {check, ok, detail}
  const record = (check, ok, detail) => findings.push({ check, ok, detail });

  const allFiles = [spec.html, ...spec.js, ...spec.report, ...spec.css];
  const missingFiles = allFiles.filter((p) => !exists(p));
  record('Files present', missingFiles.length === 0, missingFiles.length ? `missing: ${missingFiles.join(', ')}` : `${allFiles.length} files checked`);

  const htmlSource = read(spec.html) || '';
  const jsFiles = readMany(spec.js);
  const reportFiles = readMany(spec.report);
  const combinedJs = jsFiles.map((f) => f.source).join('\n');
  const combinedReport = reportFiles.map((f) => f.source).join('\n');

  const firestoreBacked = FIRESTORE_PATTERN.test(combinedJs);
  record('Firestore-backed (not fixture-only)', firestoreBacked, firestoreBacked ? 'onSnapshot/watchCollection/role-backend import found' : 'no Firestore read call found in its own JS files');

  const seeds = jsFiles.flatMap((f) => findAutoSeed(f.source).map((m) => `${path.basename(f.path)}: ${m.slice(0, 60)}…`));
  record('No automatic demo-seeding', seeds.length === 0, seeds.length ? seeds.join('; ') : 'every watchCollection() call uses an empty seed list');

  const hasCsv = CSV_PATTERN.test(combinedReport) || CSV_PATTERN.test(combinedJs);
  record('Reports: CSV export', hasCsv, hasCsv ? 'text/csv blob found' : 'no text/csv export found in report file(s)');

  const hasPrint = PRINT_PATTERN.test(combinedReport) || PRINT_PATTERN.test(combinedJs);
  record('Reports: printable/PDF export', hasPrint, hasPrint ? 'window.open()+print or jsPDF() found' : 'no printable/PDF export found');

  const hasAttention = ATTENTION_PATTERN.test(htmlSource) || ATTENTION_PATTERN.test(combinedJs);
  record('Needs-attention surface', hasAttention, hasAttention ? 'attention markup found' : 'no attention-grid / "needs attention" markup found');

  if (spec.notifyNotApplicable) {
    record('Notification wiring (B2BNotify)', true, 'not applicable (read-only dashboard, no save action)');
  } else {
    const notifies = NOTIFY_PATTERN.test(combinedJs);
    record('Notification wiring (B2BNotify)', notifies, notifies ? 'B2BNotify(...) call found' : 'no B2BNotify(...) call found after a save');
  }

  const missingTests = spec.test.filter((p) => !exists(p));
  const testSource = spec.test.filter((p) => exists(p)).map((p) => read(p)).join('\n');
  const hasRealTest = missingTests.length === 0 && TEST_PATTERN.test(testSource);
  record('Dedicated test file', hasRealTest, missingTests.length ? `missing: ${missingTests.join(', ')}` : (hasRealTest ? spec.test.join(', ') : 'test file exists but looks empty/trivial'));

  return findings;
}

const PERSONAS = {
  'Business Development': {
    html: 'src/business-development.html',
    js: ['src/js/business-development.js', 'src/js/business-development-backend.js', 'src/js/business-development-access.js', 'src/js/business-development-data.js', 'src/js/business-development-utils.js'],
    report: ['src/js/business-development-report.js'],
    css: ['src/css/business-development.css', 'src/css/business-development-report.css'],
    test: ['scripts/tests/business-development-review.cjs']
  },
  'Operations Head': {
    html: 'src/operations-head.html',
    js: ['src/js/operations-head.js', 'src/js/operations-head-dashboard.js', 'src/js/operations-head-backend.js', 'src/js/operations-head-decision.js', 'src/js/operations-head-provenance.js'],
    report: ['src/js/operations-head-report.js'],
    css: ['src/css/operations-head.css'],
    test: ['scripts/tests/operations-review.cjs']
  },
  'HR Specialist': {
    html: 'src/hr-specialist.html',
    js: ['src/js/hr-specialist.js', 'src/js/hr-specialist-backend.js', 'src/js/hr-specialist-data.js', 'src/js/hr-utils.js'],
    report: ['src/js/hr-report.js'],
    css: ['src/css/hr-specialist.css'],
    test: ['scripts/tests/hr-review.cjs']
  },
  'Store Trainer': {
    html: 'src/store-trainer.html',
    js: ['src/js/store-trainer.js', 'src/js/store-trainer-backend.js', 'src/js/store-trainer-reports.js'],
    report: ['src/js/store-trainer-reports.js', 'src/js/store-trainer.js'],
    css: ['src/css/store-trainer.css'],
    test: ['scripts/tests/store-trainer-review.cjs']
  },
  'Store Manager': {
    html: 'src/store-manager.html',
    js: ['src/js/store-manager.js', 'src/js/store-manager-provenance.js'],
    report: ['src/js/store-manager-report.js'],
    css: ['src/css/store-manager.css'],
    test: ['scripts/tests/store-manager-review.cjs']
  },
  'Supply Chain Officer': {
    html: 'src/supply-chain.html',
    js: ['src/js/supply-chain.js'],
    report: ['src/js/supply-chain-report.js'],
    css: ['src/css/supply-chain.css'],
    test: ['scripts/tests/supply-chain-review.cjs']
  },
  'Area Manager': {
    html: 'src/area-manager.html',
    js: ['src/js/area-manager.js'],
    report: ['src/js/area-manager-report.js'],
    css: ['src/css/area-manager.css'],
    test: ['scripts/tests/area-manager-review.cjs']
  },
  'Engineering Head': {
    html: 'src/engineering-head.html',
    js: ['src/js/engineering-head.js', 'src/js/department-head-dashboard.js', 'src/js/decision-backend.js', 'src/js/department-head-backend.js', 'src/js/engineering-head-provenance.js'],
    report: ['src/js/engineering-report.js'],
    css: ['src/css/engineering-head.css'],
    test: ['scripts/tests/engineering-review.cjs']
  },
  'Executive Management': {
    html: 'src/executive-management.html',
    js: ['src/js/executive-management.js', 'src/js/executive-management-backend.js', 'src/js/executive-management-provenance.js'],
    report: ['src/js/executive-management-report.js'],
    css: ['src/css/executive-management.css'],
    test: ['scripts/tests/executive-management-review.cjs'],
    notifyNotApplicable: true
  },
  'Finance Head': {
    html: 'src/finance-head.html',
    js: ['src/js/finance-head.js', 'src/js/department-head-dashboard.js', 'src/js/decision-backend.js', 'src/js/department-head-backend.js'],
    report: ['src/js/finance-report.js'],
    css: ['src/css/finance-head.css', 'src/css/finance-report.css'],
    test: ['scripts/tests/finance-review.cjs']
  },
  'Legal Head': {
    html: 'src/legal-head.html',
    js: ['src/js/legal-head.js', 'src/js/department-head-dashboard.js', 'src/js/legal-head-backend.js', 'src/js/department-head-backend.js'],
    report: ['src/js/legal-report.js'],
    css: ['src/css/legal-head.css'],
    test: ['scripts/tests/legal-review.cjs']
  }
};

/** Flags *.js files that look like a persona's backend (by filename prefix)
 * but are never <script>-tagged from any page -- dead code left behind by a
 * refactor, worth knowing about even though it isn't a per-persona failure. */
function findOrphanedFiles() {
  const jsDir = path.join(ROOT, 'src/js');
  const allJsFiles = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'));
  const htmlFiles = fs.readdirSync(path.join(ROOT, 'src')).filter((f) => f.endsWith('.html'));
  const referenced = new Set();
  htmlFiles.forEach((file) => {
    const source = read(`src/${file}`) || '';
    // Tolerate a cache-busting query string, e.g. src="js/x.js?v=...".
    [...source.matchAll(/src="js\/([\w.-]+\.js)(?:\?[^"]*)?"/g)].forEach((m) => referenced.add(m[1]));
  });
  // A file can also only be reachable via another JS file's ES module import
  // (e.g. store-manager.js importing store-manager-provenance.js), not a
  // <script> tag at all.
  allJsFiles.forEach((file) => {
    const source = read(`src/js/${file}`) || '';
    [...source.matchAll(/from\s+['"]\.\/([\w.-]+\.js)['"]/g)].forEach((m) => referenced.add(m[1]));
  });
  const personaPrefixes = ['business-development', 'operations-head', 'hr-specialist', 'store-trainer', 'store-manager', 'supply-chain', 'area-manager', 'engineering-head', 'executive-management', 'finance-head', 'legal-head', 'department-head'];
  return allJsFiles.filter((file) => !referenced.has(file) && personaPrefixes.some((prefix) => file.startsWith(prefix)));
}

function printReport() {
  const lines = [];
  lines.push('');
  lines.push('='.repeat(78));
  lines.push('PERSONA COMPLETENESS AUDIT');
  lines.push('='.repeat(78));
  const results = {};
  for (const [name, spec] of Object.entries(PERSONAS)) {
    const findings = auditPersona(name, spec);
    results[name] = findings;
    const incomplete = findings.filter((f) => !f.ok);
    const verdict = incomplete.length === 0 ? 'COMPLETE' : incomplete.length <= 2 ? 'PARTIAL' : 'INCOMPLETE';
    lines.push('');
    lines.push(`${name} — ${verdict} (${findings.length - incomplete.length}/${findings.length} checks passed)`);
    findings.forEach((f) => {
      lines.push(`  ${f.ok ? '✔' : '✘'} ${f.check}${f.ok ? '' : `  — ${f.detail}`}`);
    });
  }
  const orphans = findOrphanedFiles();
  lines.push('');
  lines.push('-'.repeat(78));
  lines.push(orphans.length
    ? `Unreferenced persona backend files (not <script>-tagged by any page): ${orphans.join(', ')}`
    : 'No unreferenced persona backend files found.');
  lines.push('='.repeat(78));
  console.log(lines.join('\n'));
  return results;
}

const results = printReport();

for (const [name, spec] of Object.entries(PERSONAS)) {
  test(`${name} dashboard is complete`, () => {
    const findings = results[name];
    const incomplete = findings.filter((f) => !f.ok);
    assert.equal(incomplete.length, 0, `${name} is incomplete:\n` + incomplete.map((f) => `  - ${f.check}: ${f.detail}`).join('\n'));
  });
}
