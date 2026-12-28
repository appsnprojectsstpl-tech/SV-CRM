import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canUserDecideDiscountApproval,
  computeDiscountBreakdown,
  createDefaultDiscountApprovalConfig,
  evaluateDiscountDecision,
  checkLeadConversionDiscountGate,
  buildDiscountRequestEmailContent,
  buildDiscountDecisionEmailContent,
} from './discountApprovalEngine';
import { SEED_USERS, SEED_LEADS } from '../data/seedData';
import { DiscountApprovalRequest } from '../types/crm';

test('computeDiscountBreakdown computes Fixed INR and Percentage accurately and guards invalid bounds', () => {
  const fixed = computeDiscountBreakdown(185000, 'Fixed INR', 15000);
  assert.equal(fixed.valid, true);
  assert.equal(fixed.discountAmountINR, 15000);
  assert.equal(fixed.netPayableFee, 170000);
  assert.equal(fixed.discountPercent, 8.11);

  const pct = computeDiscountBreakdown(100000, 'Percentage', 12.5);
  assert.equal(pct.valid, true);
  assert.equal(pct.discountAmountINR, 12500);
  assert.equal(pct.netPayableFee, 87500);
  assert.equal(pct.discountPercent, 12.5);

  const invalidFee = computeDiscountBreakdown(0, 'Fixed INR', 5000);
  assert.equal(invalidFee.valid, false);

  const invalidOverFee = computeDiscountBreakdown(50000, 'Fixed INR', 50000);
  assert.equal(invalidOverFee.valid, false);

  const invalidOverPct = computeDiscountBreakdown(100000, 'Percentage', 96);
  assert.equal(invalidOverPct.valid, false);
});

test('createDefaultDiscountApprovalConfig populates exactly 4 Management approvers (2 Super Admins + 2 Admins)', () => {
  const cfg = createDefaultDiscountApprovalConfig(SEED_USERS);
  assert.equal(cfg.quorumMode, 'ANY_ONE');
  assert.equal(cfg.approvers.length, 4);
  const roles = cfg.approvers.map(a => a.role);
  assert.equal(roles.filter(r => r === 'Super Admin').length, 2);
  assert.equal(roles.filter(r => r === 'Admin').length, 2);
});

test('1-of-4 Management approval completes immediately and blocks duplicate decisions', () => {
  const cfg = createDefaultDiscountApprovalConfig(SEED_USERS);
  const counsellor = SEED_USERS.find(u => u.UserRoleName === 'Counsellor')!;
  const manager1 = SEED_USERS.find(u => u.id === cfg.approvers[2].userId)!; // Admin (Priya)
  const manager2 = SEED_USERS.find(u => u.id === cfg.approvers[0].userId)!; // Super Admin (Rajesh)

  const req: DiscountApprovalRequest = {
    id: 'dap-test-1',
    requestCode: 'DISC-1001',
    leadId: SEED_LEADS[0].id,
    leadName: SEED_LEADS[0].Name,
    courseId: 'crs-1',
    courseName: 'PG Program in Data Analytics & AI',
    standardFee: 185000,
    discountType: 'Fixed INR',
    requestedDiscountValue: 15000,
    discountAmountINR: 15000,
    discountPercent: 8.11,
    netPayableFee: 170000,
    justification: 'Merit scholarship candidate with 92% B.Tech score.',
    requestedByUserId: counsellor.id,
    requestedByName: counsellor.Name,
    requestedByEmail: counsellor.Email,
    requestedAt: '2026-12-14 10:00:00',
    approvalLevel: 1,
    quorumMode: 'ANY_ONE',
    approverUserIds: cfg.approvers.map(a => a.userId),
    approverNames: cfg.approvers.map(a => a.name),
    approverEmails: cfg.approvers.map(a => a.email),
    status: 'Pending Approval',
  };

  // Counsellor cannot self-approve
  const selfRes = evaluateDiscountDecision(req, 'Approved', counsellor, 'Self approve', '2026-12-14 10:05:00', cfg);
  assert.equal(selfRes.ok, false);

  // First of 4 managers approves -> completes immediately
  const firstRes = evaluateDiscountDecision(req, 'Approved', manager1, 'Approved for merit batch.', '2026-12-14 10:10:00', cfg);
  assert.equal(firstRes.ok, true);
  assert.equal(firstRes.updatedRequest?.status, 'Approved');
  assert.equal(firstRes.updatedRequest?.decidedByUserId, manager1.id);
  assert.equal(firstRes.leadPatch?.Approved_Net_Fee__c, 170000);
  assert.equal(firstRes.otherManagerEmails?.length, 3);

  // Second manager attempting to decide gets graceful alreadyDecided error
  const dupRes = evaluateDiscountDecision(
    firstRes.updatedRequest!,
    'Rejected',
    manager2,
    'Trying late rejection',
    '2026-12-14 10:12:00',
    cfg
  );
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.alreadyDecided, true);
});

test('checkLeadConversionDiscountGate blocks while Pending Approval and supplies Net Fee once Approved', () => {
  const baseLead = { ...SEED_LEADS[0], Discount_Approval_Status__c: 'Pending Approval' as const };
  const blocked = checkLeadConversionDiscountGate(baseLead, []);
  assert.equal(blocked.blocked, true);

  const approvedLead = {
    ...SEED_LEADS[0],
    Discount_Approval_Status__c: 'Approved' as const,
    Standard_Course_Fee__c: 185000,
    Approved_Discount_Amount__c: 15000,
    Approved_Net_Fee__c: 170000,
  };
  const unlocked = checkLeadConversionDiscountGate(approvedLead, []);
  assert.equal(unlocked.blocked, false);
  assert.equal(unlocked.approvedNetFee, 170000);
});

test('Email template builders escape HTML and include key discount numbers', () => {
  const req: DiscountApprovalRequest = {
    id: 'dap-test-2',
    requestCode: 'DISC-2002',
    leadId: 'ld-101',
    leadName: 'Rohan <script>alert(1)</script>',
    courseName: 'PG Program in Data Analytics & AI',
    standardFee: 185000,
    discountType: 'Percentage',
    requestedDiscountValue: 10,
    discountAmountINR: 18500,
    discountPercent: 10,
    netPayableFee: 166500,
    justification: 'Early-bird offer & alumni reference',
    requestedByUserId: 'usr-3',
    requestedByName: 'Amitabh Verma',
    requestedByEmail: 'amitabh.v@svprofessionals.in',
    requestedAt: '2026-12-14 10:00:00',
    approvalLevel: 1,
    quorumMode: 'ANY_ONE',
    approverUserIds: ['usr-1', 'usr-10', 'usr-2', 'usr-11'],
    approverNames: ['Rajesh Sharma', 'Vikram Malhotra', 'Priya Sundaram', 'Deepak Menon'],
    approverEmails: ['rajesh@sv.in', 'vikram@sv.in', 'priya@sv.in', 'deepak@sv.in'],
    status: 'Approved',
    decidedByUserId: 'usr-2',
    decidedByName: 'Priya Sundaram',
    decidedAt: '2026-12-14 10:15:00',
    decisionRemarks: 'Approved.',
  };

  const reqMail = buildDiscountRequestEmailContent(req);
  assert.equal(reqMail.html.includes('<script>'), false);
  assert.equal(reqMail.html.includes('&lt;script&gt;'), true);
  assert.equal(reqMail.text.includes('18,500'), true);

  const decMail = buildDiscountDecisionEmailContent(req);
  assert.equal(decMail.subject.includes('APPROVED'), true);
  assert.equal(decMail.text.includes('Priya Sundaram'), true);
});

test('Managers Approval Queue allows any active Admin or Super Admin Manager to approve/reject while blocking Counsellor/Sales Exec', () => {
  const cfg = createDefaultDiscountApprovalConfig(SEED_USERS);
  const superAdmin = SEED_USERS.find(u => u.id === 'usr-1')!;
  const adminMgr = SEED_USERS.find(u => u.id === 'usr-2')!;
  const adminMgr2 = SEED_USERS.find(u => u.id === 'usr-11')!;
  const counsellor = SEED_USERS.find(u => u.id === 'usr-3')!;
  const salesExec = SEED_USERS.find(u => u.id === 'usr-4')!;

  const req: DiscountApprovalRequest = {
    id: 'dap-mgr-queue-1',
    requestCode: 'DISC-3003',
    leadId: SEED_LEADS[0].id,
    leadName: SEED_LEADS[0].Name,
    courseId: 'crs-1',
    courseName: 'PG Program in Data Analytics & AI',
    standardFee: 185000,
    discountType: 'Fixed INR',
    requestedDiscountValue: 10000,
    discountAmountINR: 10000,
    discountPercent: 5.41,
    netPayableFee: 175000,
    justification: 'Merit scholarship request.',
    requestedByUserId: salesExec.id,
    requestedByName: salesExec.Name,
    requestedByEmail: salesExec.Email,
    requestedAt: '2026-12-14 11:00:00',
    approvalLevel: 1,
    quorumMode: 'ANY_ONE',
    approverUserIds: cfg.approvers.map(a => a.userId),
    approverNames: cfg.approvers.map(a => a.name),
    approverEmails: cfg.approvers.map(a => a.email),
    status: 'Pending Approval',
  };

  assert.equal(canUserDecideDiscountApproval(superAdmin, req, cfg), true);
  assert.equal(canUserDecideDiscountApproval(adminMgr, req, cfg), true);
  assert.equal(canUserDecideDiscountApproval(adminMgr2, req, cfg), true);
  assert.equal(canUserDecideDiscountApproval(counsellor, req, cfg), false);
  assert.equal(canUserDecideDiscountApproval(salesExec, req, cfg), false);

  const rejectRes = evaluateDiscountDecision(
    req,
    'Rejected',
    adminMgr2,
    'Scholarship cap reached for current batch.',
    '2026-12-14 11:15:00',
    cfg
  );
  assert.equal(rejectRes.ok, true);
  assert.equal(rejectRes.updatedRequest?.status, 'Rejected');
  assert.equal(rejectRes.leadPatch?.Discount_Approval_Status__c, 'Rejected');
  assert.equal(rejectRes.leadPatch?.Approved_Net_Fee__c, 185000);
});

