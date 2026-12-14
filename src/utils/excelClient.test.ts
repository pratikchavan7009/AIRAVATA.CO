import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createWorkbook,
  safeAddWorksheet,
  safeFilename,
  safeMergeCells,
  safeNumber,
  safeSheetName,
  workbookToUint8Array,
} from './excelClient.ts';
import { getTodayLocalDate, toLocalIsoDate } from './dateUtils.ts';
import {
  createUnifiedBackupPayload,
  validateUnifiedBackupJson,
} from './unifiedBackup.ts';
import { DEFAULT_SETTINGS, INITIAL_BOQ_ITEMS } from '../data/sampleData.ts';
import { INITIAL_BBS_DOCUMENT } from '../data/bbsShapes.ts';
import { createSampleWorkforceData } from './workerStorage.ts';
import { createSampleSiteExpensesData } from './expenseStorage.ts';
import { createInitialSitesAndBills } from './siteStorage.ts';

test('excelClient creates a valid ZIP/XLSX Uint8Array with PK magic bytes and round-trips cleanly', async () => {
  const wb = createWorkbook();
  const ws = safeAddWorksheet(wb, 'Measurement / Sheet: *2026* [Very Long Title Exceeding 31 Chars]');
  assert.ok(ws.name.length <= 31, `Worksheet name must be <= 31 chars, got "${ws.name}"`);
  assert.equal(/[\\/*?:[\]]/.test(ws.name), false, 'Worksheet name must strip illegal Excel characters');

  ws.getCell('A1').value = 'Airavata Business Suite';
  ws.getCell('B2').value = safeNumber(1234.56);
  ws.getCell('B3').value = safeNumber(Number.NaN);
  ws.getCell('B4').value = safeNumber(Number.POSITIVE_INFINITY);
  ws.getCell('B5').value = { formula: 'SUM(B2:B4)', result: 1234.56 };

  // Duplicate and overlapping merges must NOT crash workbook generation
  assert.doesNotThrow(() => {
    safeMergeCells(ws, 'A1:D1');
    safeMergeCells(ws, 'A1:D1');
    ws.mergeCells('A1:D1');
    ws.mergeCells('B1:C1');
  });

  const bytes = await workbookToUint8Array(wb);
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.byteLength > 1000, 'Generated XLSX must be non-empty');
  // ZIP magic bytes: PK\x03\x04
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);

  // Round-trip load using the same browser-safe ExcelJS loader
  const reloaded = createWorkbook();
  await reloaded.xlsx.load(bytes as unknown as ArrayBuffer);
  const reloadedSheet = reloaded.getWorksheet(ws.name);
  assert.ok(reloadedSheet, 'Reloaded workbook should contain the worksheet');
  assert.equal(reloadedSheet.getCell('A1').value, 'Airavata Business Suite');
  assert.equal(reloadedSheet.getCell('B2').value, 1234.56);
  assert.equal(reloadedSheet.getCell('B3').value, 0);
  assert.equal(reloadedSheet.getCell('B4').value, 0);
});

test('safeSheetName guarantees unique <= 31 char names when colliding', () => {
  const wb = createWorkbook();
  const n1 = safeSheetName('Tower 2: Sub-Structure / Long Worksheet Name', wb.worksheets.map((w) => w.name));
  safeAddWorksheet(wb, n1);
  const n2 = safeSheetName('Tower 2: Sub-Structure / Long Worksheet Name', wb.worksheets.map((w) => w.name));
  safeAddWorksheet(wb, n2);
  const n3 = safeSheetName('', wb.worksheets.map((w) => w.name));

  assert.notEqual(n1, n2);
  assert.ok(n1.length <= 31);
  assert.ok(n2.length <= 31);
  assert.equal(n3, 'Sheet');
});

test('safeFilename strips illegal Windows/iPadOS path characters and enforces extension', () => {
  assert.equal(
    safeFilename('Tower 2 / RA-01: Bill*? <Final>', '.xlsx'),
    'Tower_2_RA-01_Bill_Final.xlsx'
  );
  assert.equal(safeFilename('AlreadyValid.xlsx', '.xlsx'), 'AlreadyValid.xlsx');
  assert.equal(safeFilename('   ', '.xlsx'), 'Airavata_Export.xlsx');
});

test('safeNumber sanitizes NaN, Infinity, null, and undefined safely', () => {
  assert.equal(safeNumber(42.5), 42.5);
  assert.equal(safeNumber(Number.NaN), 0);
  assert.equal(safeNumber(Number.POSITIVE_INFINITY), 0);
  assert.equal(safeNumber(Number.NEGATIVE_INFINITY), 0);
  assert.equal(safeNumber(null), 0);
  assert.equal(safeNumber(undefined), 0);
  assert.equal(safeNumber('150.25'), 150.25);
});

test('dateUtils formats local calendar date without UTC off-by-one drift', () => {
  const localMidnight = new Date(2026, 3, 15, 0, 15, 0); // April 15, 2026 00:15 local time
  assert.equal(toLocalIsoDate(localMidnight), '2026-04-15');
  const today = getTodayLocalDate();
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
});

test('unifiedBackup creates and strictly validates full multi-site backup JSON', () => {
  const store = createInitialSitesAndBills({
    settings: DEFAULT_SETTINGS,
    items: INITIAL_BOQ_ITEMS,
    bbs: INITIAL_BBS_DOCUMENT,
    includeBbs: true,
    includeProforma: true,
  });
  const workforce = createSampleWorkforceData();
  const expenses = createSampleSiteExpensesData(store.sites[0].name);
  expenses.expenses[0].siteId = store.sites[0].id;

  const payload = createUnifiedBackupPayload({
    sites: store.sites,
    activeSiteId: store.activeSiteId,
    siteBills: store.siteBills,
    projectSettings: DEFAULT_SETTINGS,
    boqItems: INITIAL_BOQ_ITEMS,
    bbsDocument: INITIAL_BBS_DOCUMENT,
    includeBbs: true,
    workforce,
    siteExpenses: expenses,
    vendors: [
      {
        id: 'vendor-1',
        name: 'Shree Cement Suppliers',
        tradeCategory: 'Materials',
        openingUdhaar: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
  });

  const validated = validateUnifiedBackupJson(JSON.stringify(payload));
  assert.equal(validated.summary.sitesCount, store.sites.length);
  assert.equal(validated.summary.billsCount, store.siteBills.length);
  assert.equal(validated.summary.workersCount, workforce.workers.length);
  assert.equal(validated.summary.expensesCount, expenses.expenses.length);
  assert.equal(validated.summary.vendorsCount, 1);
  // Confirm siteId survives backup validation intact
  assert.equal(validated.payload.siteExpenses.expenses[0].siteId, store.sites[0].id);

  // Corrupt or wrong-format payloads must throw without mutating anything
  assert.throws(() => validateUnifiedBackupJson('{not-json'), /Invalid JSON/);
  assert.throws(
    () => validateUnifiedBackupJson(JSON.stringify({ format: 'WRONG', sites: [] })),
    /not an Airavata Full Suite Backup/
  );
  assert.throws(
    () =>
      validateUnifiedBackupJson(
        JSON.stringify({
          format: payload.format,
          sites: [],
        })
      ),
    /missing valid Sites/
  );
});
