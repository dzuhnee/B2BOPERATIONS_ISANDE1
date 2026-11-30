const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const SUPPLY_JS = fs.readFileSync('src/js/supply-chain.js', 'utf8');
const REPORT_JS = fs.readFileSync('src/js/supply-chain-report.js', 'utf8');
const HTML = fs.readFileSync('src/supply-chain.html', 'utf8');

function slice(source, start, end) {
  const from = source.indexOf(start);
  if (from === -1) throw new Error(`marker not found: ${start}`);
  const to = end ? source.indexOf(end, from) : source.length;
  if (end && to === -1) throw new Error(`marker not found: ${end}`);
  return source.slice(from, to === -1 ? undefined : to);
}

function reportApi() {
  const context = {window: {}, Intl, Date, JSON};
  vm.createContext(context);
  const body = REPORT_JS.slice(REPORT_JS.indexOf('(() => {') + '(() => {'.length, REPORT_JS.indexOf("document.addEventListener('click'"));
  const api = vm.runInContext(`(function(){${body} return {reportModel, csvCell, escape};})()`, context);
  return api;
}

test('isDemoFixture only matches a byte-for-byte unchanged bundled record', () => {
  const context = {JSON};
  vm.createContext(context);
  const fn = slice(SUPPLY_JS, 'function isDemoFixture', '\n\nconst DELIVERY_STATUSES');
  vm.runInContext(fn, context);
  const fixtures = [{id: 'DEL-1', item: 'Widget', expected: 4, received: 2, status: 'Incomplete'}];
  assert.equal(context.isDemoFixture({...fixtures[0], updatedAt: 'anything'}, fixtures), true, 'unchanged fixture plus audit fields is still demo');
  assert.equal(context.isDemoFixture({...fixtures[0], received: 4, status: 'Received'}, fixtures), false, 'an edited record is never treated as demo');
  assert.equal(context.isDemoFixture({id: 'DEL-NEW', item: 'New', expected: 1, received: 0, status: 'Scheduled'}, fixtures), false, 'a genuinely new record is never treated as demo');
});

test('Supply Chain report model periods on the correct date field per report type and never invents totals', () => {
  const {reportModel} = reportApi();
  const records = [
    {id: 'DEL-A', item: 'Early', branch: 'Pulilan', supplier: 'S1', expected: 10, received: 10, status: 'Received', date: '2026-11-05', createdAt: {toDate: () => new Date('2026-10-01T00:00:00Z')}},
    {id: 'DEL-B', item: 'InRange', branch: 'Pulilan', supplier: 'S2', expected: 8, received: 3, status: 'Incomplete', date: '2026-11-15', createdAt: {toDate: () => new Date('2026-11-10T00:00:00Z')}},
    {id: 'DEL-C', item: 'Late', branch: 'Pulilan', supplier: 'S3', expected: 5, received: 0, status: 'Scheduled', date: '2026-12-01', createdAt: {toDate: () => new Date('2026-12-05T00:00:00Z')}}
  ];
  // Procurement periods on the request/order (createdAt) date.
  const procurement = reportModel(records, {type: 'procurement', from: '2026-11-01', to: '2026-11-30'});
  assert.deepEqual(procurement.records.map(r => r.id), ['DEL-B']);
  // Receiving periods on the recorded delivery (date) field instead.
  const receiving = reportModel(records, {type: 'receiving', from: '2026-11-01', to: '2026-11-30'});
  assert.deepEqual(receiving.records.map(r => r.id), ['DEL-A', 'DEL-B']);
  assert.throws(() => reportModel(records, {from: '2026-12-01', to: '2026-11-01'}), /on or after/);
  // Never fabricate inventory balances or supplier performance metrics.
  const summaryKeys = receiving.summary.map(([key]) => key);
  assert.ok(summaryKeys.includes('Inventory balances'));
  assert.ok(summaryKeys.includes('Supplier performance metrics'));
  assert.deepEqual(Object.fromEntries(receiving.summary)['Inventory balances'], 'Not available');
  assert.deepEqual(Object.fromEntries(receiving.summary)['Supplier performance metrics'], 'Not available');
  // Summary totals are computed from the actual filtered records, not invented.
  assert.equal(Object.fromEntries(receiving.summary)['Total received units'], 13);
});

test('Supply Chain CSV and report-HTML exports escape markup, quotes, and spreadsheet formulas', () => {
  const {csvCell, escape} = reportApi();
  assert.equal(escape('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(csvCell(' =HYPERLINK("x")'), '"\' =HYPERLINK(""x"")"');
  assert.equal(csvCell('A,"B"'), '"A,""B"""');
  assert.equal(csvCell(-5), '"-5"');
  assert.equal(csvCell(null), '"Not available"');
});

test('Delivery form validation blocks impossible quantities and auto-reconciles status', () => {
  const ValidationError = class extends Error {};
  const wholeNumber = (value, label, min, max) => {
    const n = Number(value);
    if (String(value).trim() === '' || !Number.isInteger(n) || n < min || n > max) throw new ValidationError(`${label} must be a whole number from ${min} to ${max}.`);
    return n;
  };
  const oneOf = (value, allowed, label) => { if (!allowed.includes(value)) throw new ValidationError(`${label} must be one of: ${allowed.join(', ')}.`); return value; };
  const isoDate = (value) => String(value ?? '').trim();
  const optionalText = (value) => String(value ?? '').trim();
  const requiredText = (value, label) => { const t = String(value ?? '').trim(); if (!t) throw new ValidationError(`${label} is required.`); return t; };
  const fields = {deliveryItem: 'Widget', deliveryBranch: 'Pulilan, Bulacan', deliverySupplier: 'Acme', expectedQty: '4', receivedQty: '6', deliveryStatus: 'Received', revisedDate: '', deliveryNote: ''};
  const context = {
    ValidationError, wholeNumber, oneOf, isoDate, optionalText, requiredText,
    document: {getElementById: id => ({value: fields[id]})},
    DELIVERY_STATUSES: ['Scheduled', 'In Transit', 'Received', 'Incomplete', 'Delayed', 'Damaged']
  };
  vm.createContext(context);
  const fn = slice(SUPPLY_JS, 'function readDeliveryForm', '\n\nasync function saveDelivery');
  vm.runInContext(fn, context);
  assert.throws(() => context.readDeliveryForm(), /cannot exceed the expected quantity/);
  fields.receivedQty = '2';
  const data = context.readDeliveryForm();
  assert.equal(data.status, 'Incomplete', 'Received status is auto-corrected to Incomplete when short');
  fields.receivedQty = '4';
  fields.deliveryStatus = 'Incomplete';
  assert.equal(context.readDeliveryForm().status, 'Received', 'Incomplete is auto-corrected to Received once fully received');
  fields.deliveryStatus = 'Delayed';
  fields.deliveryNote = '';
  assert.throws(() => context.readDeliveryForm(), /corrective action/, 'a Delayed delivery requires a note');
});

test('Dashboard markup carries the accessibility and reporting contract', () => {
  assert.match(HTML, /class="supply-skip-link"/);
  assert.match(HTML, /id="deliveryModal"[^>]*role="dialog"/);
  assert.match(HTML, /id="toast"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(HTML, /data-section="attention"/);
  assert.match(HTML, /data-section="reports"/);
  assert.match(HTML, /<optgroup label="Exception">/);
  assert.match(HTML, /id="deliveryError"/);
  assert.doesNotMatch(HTML, /report-export\.js/, 'the legacy fabricated-data report module must not be loaded for this persona');
  assert.match(HTML, /supply-chain-report\.js/);
  assert.match(HTML, /css\/supply-chain\.css/);
});
