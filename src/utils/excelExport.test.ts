import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  createFullCrmWorkbook,
  createObjectWorkbook,
  sanitizeExcelCell,
  sanitizeSheetName,
} from './excelExport';

test('sanitizeExcelCell blocks formula injection while keeping numbers and clean text', () => {
  assert.equal(sanitizeExcelCell('=CMD|"/C calc"!A0'), `'=CMD|"/C calc"!A0`);
  assert.equal(sanitizeExcelCell('+123456'), `'+123456`);
  assert.equal(sanitizeExcelCell('-2+3'), `'-2+3`);
  assert.equal(sanitizeExcelCell('@SUM(A1:A5)'), `'@SUM(A1:A5)`);
  assert.equal(sanitizeExcelCell(125000), 125000);
  assert.equal(sanitizeExcelCell(true), 'Yes');
  assert.equal(sanitizeExcelCell(false), 'No');
  assert.equal(sanitizeExcelCell('Finance & Accounts'), 'Finance & Accounts');
});

test('sanitizeSheetName strips Excel-forbidden characters and enforces 31 char limit', () => {
  assert.equal(sanitizeSheetName('Leads / Q4:2026 [All]*?'), 'Leads   Q4 2026  All');
  assert.equal(sanitizeSheetName('A'.repeat(45)).length, 31);
});

test('createObjectWorkbook generates valid .xlsx sheet with headers and sanitized rows', () => {
  const wb = createObjectWorkbook(
    'Leads',
    [
      { Name: 'Rohan Kapoor', Phone: '+91 98200 11111', Status: 'New Enquiry', Fee: 85000 },
      { Name: '=HYPERLINK("bad")', Phone: '9820022222', Status: 'Demo Confirmed', Fee: 120000 },
    ],
    [
      { key: 'Name', label: 'Student Name' },
      { key: 'Phone', label: 'Phone' },
      { key: 'Status', label: 'Lead Status' },
      { key: 'Fee', label: 'Course Fee' },
    ]
  );

  assert.deepEqual(wb.SheetNames, ['Leads']);
  const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets['Leads']);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]['Student Name'], 'Rohan Kapoor');
  assert.equal(rows[0]['Phone'], `'+91 98200 11111`);
  assert.equal(rows[1]['Student Name'], `'=HYPERLINK("bad")`);
  assert.equal(rows[1]['Course Fee'], 120000);
});

test('createFullCrmWorkbook creates all 10 CRM workbook tabs including empty collections', () => {
  const wb = createFullCrmWorkbook({
    leads: [{ id: 'ld-1', Name: 'Aarav Patel', Status: 'New Enquiry' }],
    opportunities: [],
    accounts: [],
    contacts: [],
    campaigns: [{ id: 'cmp-1', Name: 'Q1 Finance Campaign', Status: 'In Progress' }],
    courses: [],
    tasks: [],
    discountApprovals: [],
    referrals: [],
    users: [{ id: 'usr-1', Name: 'Suri Raja', Email: 'suriraja@gmail.com', UserRoleName: 'Super Admin', IsActive: true }],
  });

  assert.equal(wb.SheetNames.length, 10);
  assert.ok(wb.SheetNames.includes('Leads'));
  assert.ok(wb.SheetNames.includes('Opportunities'));
  assert.ok(wb.SheetNames.includes('Staff Users'));
  const staffRows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets['Staff Users']);
  assert.equal(staffRows.length, 1);
  assert.equal(staffRows[0]['Full Name'], 'Suri Raja');
  assert.equal(staffRows[0]['Active'], 'Yes');
});
