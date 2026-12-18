/**
 * SV CRM - Excel (.xlsx) Workbook Export Engine
 * Exports individual CRM object views or a full multi-sheet CRM backup workbook
 * with spreadsheet formula-injection sanitization and auto-fitted column widths.
 */

import * as XLSX from 'xlsx';

export interface ExcelColumnSpec {
  key: string;
  label: string;
}

export interface FullCrmExportDatasets {
  leads: Record<string, any>[];
  opportunities: Record<string, any>[];
  accounts: Record<string, any>[];
  contacts: Record<string, any>[];
  campaigns: Record<string, any>[];
  courses: Record<string, any>[];
  tasks: Record<string, any>[];
  discountApprovals: Record<string, any>[];
  referrals: Record<string, any>[];
  users: Record<string, any>[];
}

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

/**
 * Neutralize CSV/Excel formula injection on string cells while preserving numbers and clean text.
 */
export function sanitizeExcelCell(value: unknown): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  if (Array.isArray(value)) {
    return sanitizeExcelCell(value.map(v => String(v ?? '')).join(', '));
  }
  if (typeof value === 'object') {
    try {
      return sanitizeExcelCell(JSON.stringify(value));
    } catch {
      return '';
    }
  }
  const str = String(value);
  if (FORMULA_PREFIX_REGEX.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function sanitizeSheetName(name: string): string {
  const cleaned = String(name || 'Sheet')
    .replace(/[\\/?*[\]:]/g, ' ')
    .trim()
    .slice(0, 31);
  return cleaned || 'Sheet';
}

export function buildWorksheetFromRecords(
  records: Record<string, any>[],
  columns: ExcelColumnSpec[]
): XLSX.WorkSheet {
  const headers = columns.map(c => c.label);
  const aoa: (string | number)[][] = [headers];

  for (const rec of records) {
    aoa.push(columns.map(col => sanitizeExcelCell(rec[col.key])));
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = columns.map((col, idx) => {
    let maxLen = col.label.length;
    for (let r = 1; r < aoa.length; r++) {
      const cellLen = String(aoa[r][idx] ?? '').length;
      if (cellLen > maxLen) maxLen = cellLen;
    }
    return { wch: Math.min(Math.max(maxLen + 3, 12), 48) };
  });

  return ws;
}

export function createObjectWorkbook(
  sheetName: string,
  records: Record<string, any>[],
  columns: ExcelColumnSpec[]
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const ws = buildWorksheetFromRecords(records, columns);
  XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(sheetName));
  return wb;
}

export const FULL_CRM_SHEET_SPECS: Array<{
  datasetKey: keyof FullCrmExportDatasets;
  sheetName: string;
  columns: ExcelColumnSpec[];
}> = [
  {
    datasetKey: 'leads',
    sheetName: 'Leads',
    columns: [
      { key: 'id', label: 'Lead ID' },
      { key: 'Name', label: 'Student Name' },
      { key: 'Phone', label: 'Phone' },
      { key: 'Email', label: 'Email' },
      { key: 'Status', label: 'Lead Status' },
      { key: 'Rating', label: 'Rating' },
      { key: 'CourseName__c', label: 'Course Interested' },
      { key: 'Training_Type__c', label: 'Training Type' },
      { key: 'LeadSource', label: 'Lead Source' },
      { key: 'Channel_Source__c', label: 'Channel Source' },
      { key: 'CampaignName__c', label: 'Campaign' },
      { key: 'City', label: 'City' },
      { key: 'Preferred_Mode__c', label: 'Preferred Mode' },
      { key: 'Discount_Approval_Status__c', label: 'Discount Status' },
      { key: 'OwnerName', label: 'Owner' },
      { key: 'createdDate', label: 'Created Date' },
    ],
  },
  {
    datasetKey: 'opportunities',
    sheetName: 'Opportunities',
    columns: [
      { key: 'id', label: 'Opportunity ID' },
      { key: 'Name', label: 'Opportunity Name' },
      { key: 'AccountName', label: 'Account' },
      { key: 'PrimaryContactName__c', label: 'Student Contact' },
      { key: 'CourseName__c', label: 'Course' },
      { key: 'StageName', label: 'Stage' },
      { key: 'Probability', label: 'Probability (%)' },
      { key: 'Amount', label: 'Fee Amount (INR)' },
      { key: 'CloseDate', label: 'Close Date' },
      { key: 'LeadSource', label: 'Lead Source' },
      { key: 'Loss_Reason__c', label: 'Loss Reason' },
      { key: 'OwnerName', label: 'Owner' },
    ],
  },
  {
    datasetKey: 'accounts',
    sheetName: 'Accounts',
    columns: [
      { key: 'id', label: 'Account ID' },
      { key: 'Name', label: 'Account Name' },
      { key: 'Account_Category__c', label: 'Category' },
      { key: 'Type', label: 'Type' },
      { key: 'Phone', label: 'Phone' },
      { key: 'Email__c', label: 'Email' },
      { key: 'BillingCity', label: 'City' },
      { key: 'OwnerName', label: 'Owner' },
    ],
  },
  {
    datasetKey: 'contacts',
    sheetName: 'Contacts',
    columns: [
      { key: 'id', label: 'Contact ID' },
      { key: 'Name', label: 'Full Name' },
      { key: 'AccountName', label: 'Account' },
      { key: 'Phone', label: 'Phone' },
      { key: 'Email', label: 'Email' },
      { key: 'Contact_Type__c', label: 'Contact Type' },
      { key: 'Course_Interested__c', label: 'Course' },
      { key: 'MailingCity', label: 'City' },
      { key: 'OwnerName', label: 'Owner' },
    ],
  },
  {
    datasetKey: 'campaigns',
    sheetName: 'Campaigns',
    columns: [
      { key: 'id', label: 'Campaign ID' },
      { key: 'Name', label: 'Campaign Name' },
      { key: 'Type', label: 'Type' },
      { key: 'Status', label: 'Status' },
      { key: 'StartDate', label: 'Start Date' },
      { key: 'EndDate', label: 'End Date' },
      { key: 'BudgetedCost', label: 'Budgeted Cost (INR)' },
      { key: 'ActualCost', label: 'Actual Cost (INR)' },
      { key: 'NumberOfLeads', label: 'Leads' },
      { key: 'NumberOfConvertedLeads', label: 'Converted Leads' },
      { key: 'OwnerName', label: 'Owner' },
    ],
  },
  {
    datasetKey: 'courses',
    sheetName: 'Courses',
    columns: [
      { key: 'id', label: 'Course ID' },
      { key: 'Name', label: 'Course Name' },
      { key: 'Category__c', label: 'Category' },
      { key: 'Training_Mode__c', label: 'Mode' },
      { key: 'Duration_Weeks__c', label: 'Duration (Weeks)' },
      { key: 'Course_Fee__c', label: 'Standard Fee (INR)' },
      { key: 'Is_Active__c', label: 'Active' },
    ],
  },
  {
    datasetKey: 'tasks',
    sheetName: 'Tasks',
    columns: [
      { key: 'id', label: 'Task ID' },
      { key: 'Subject', label: 'Subject' },
      { key: 'Status', label: 'Status' },
      { key: 'Priority', label: 'Priority' },
      { key: 'ActivityDate', label: 'Due Date' },
      { key: 'Related_Record_Name__c', label: 'Related To' },
      { key: 'OwnerName', label: 'Assigned To' },
    ],
  },
  {
    datasetKey: 'discountApprovals',
    sheetName: 'Discount Approvals',
    columns: [
      { key: 'requestCode', label: 'Request Code' },
      { key: 'leadName', label: 'Student Lead' },
      { key: 'courseName', label: 'Course' },
      { key: 'standardFee', label: 'Standard Fee (INR)' },
      { key: 'discountAmountINR', label: 'Discount (INR)' },
      { key: 'discountPercent', label: 'Discount (%)' },
      { key: 'netPayableFee', label: 'Net Payable (INR)' },
      { key: 'status', label: 'Status' },
      { key: 'requestedByName', label: 'Requested By' },
      { key: 'decidedByName', label: 'Decided By' },
      { key: 'requestedAt', label: 'Requested At' },
    ],
  },
  {
    datasetKey: 'referrals',
    sheetName: 'Referrals',
    columns: [
      { key: 'id', label: 'Referral ID' },
      { key: 'Name', label: 'Referral Code' },
      { key: 'ReferrerName__c', label: 'Referrer' },
      { key: 'LeadName__c', label: 'Referred Lead' },
      { key: 'Status__c', label: 'Status' },
      { key: 'Reward_Amount__c', label: 'Reward (INR)' },
    ],
  },
  {
    datasetKey: 'users',
    sheetName: 'Staff Users',
    columns: [
      { key: 'id', label: 'User ID' },
      { key: 'Name', label: 'Full Name' },
      { key: 'Email', label: 'Email' },
      { key: 'Username', label: 'Username' },
      { key: 'Phone', label: 'Phone' },
      { key: 'UserRoleName', label: 'Role' },
      { key: 'ProfileName', label: 'Profile' },
      { key: 'IsActive', label: 'Active' },
      { key: 'IsFrozen', label: 'Frozen' },
      { key: 'LastLoginDate', label: 'Last Login' },
    ],
  },
];

export function createFullCrmWorkbook(datasets: FullCrmExportDatasets): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  for (const spec of FULL_CRM_SHEET_SPECS) {
    const ws = buildWorksheetFromRecords(datasets[spec.datasetKey] || [], spec.columns);
    XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(spec.sheetName));
  }
  return wb;
}

export function exportObjectRecordsToExcel(
  sheetName: string,
  records: Record<string, any>[],
  columns: ExcelColumnSpec[],
  filenamePrefix: string
): string {
  const wb = createObjectWorkbook(sheetName, records, columns);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `${filenamePrefix}_${dateStamp}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

export function exportFullCrmToExcel(datasets: FullCrmExportDatasets): string {
  const wb = createFullCrmWorkbook(datasets);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `SV_CRM_Full_Export_${dateStamp}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}
