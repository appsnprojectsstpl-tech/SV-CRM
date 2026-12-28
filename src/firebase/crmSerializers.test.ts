import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import blueprint from '../../firebase-blueprint.json';
import {
  FIRESTORE_COLLECTIONS_ORDER,
  FIRESTORE_SCHEMA_CATALOG,
  FirestoreCollectionName,
  serializeForCollection,
} from './crmSerializers';
import {
  SEED_ACCOUNTS,
  SEED_CAMPAIGNS,
  SEED_CONTACTS,
  SEED_COURSES,
  SEED_LEADS,
  SEED_OPPORTUNITIES,
  SEED_PERMISSION_SETS,
  SEED_PROFILES,
  SEED_REFERRALS,
  SEED_REFERRERS,
  SEED_ROLES,
  SEED_TASKS,
  SEED_USERS,
  SEED_WHATSAPP_MESSAGES,
} from '../data/seedData';
import {
  createDefaultAllocationQueues,
  createDefaultSLAPolicy,
} from '../metadata/allocationQueue';

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function validateSerializedAgainstBlueprint(
  collectionName: FirestoreCollectionName,
  doc: Record<string, any>
) {
  const catalogEntry = FIRESTORE_SCHEMA_CATALOG.find(c => c.collectionName === collectionName);
  assert.ok(catalogEntry, `Missing catalog entry for ${collectionName}`);

  const entityDef = (blueprint as any).entities[catalogEntry.entityName];
  assert.ok(entityDef, `Missing entity ${catalogEntry.entityName} in blueprint`);

  const allowedKeys = new Set(Object.keys(entityDef.properties));
  const requiredKeys: string[] = (entityDef.required || []).filter(
    (k: string) => k !== 'createdAt' && k !== 'updatedAt'
  );

  for (const key of Object.keys(doc)) {
    assert.ok(
      allowedKeys.has(key),
      `[${collectionName}] Unexpected shadow key "${key}" not allowed by blueprint`
    );
    assert.notEqual(doc[key], undefined, `[${collectionName}] Key "${key}" cannot be undefined`);
  }

  for (const req of requiredKeys) {
    assert.ok(req in doc, `[${collectionName}] Missing required field "${req}"`);
  }

  assert.match(doc.id, ID_REGEX, `[${collectionName}] Invalid doc ID "${doc.id}"`);

  for (const [key, value] of Object.entries(doc)) {
    const prop = entityDef.properties[key];
    if (!prop) continue;
    if (prop.type === 'string') {
      assert.equal(typeof value, 'string', `[${collectionName}.${key}] Expected string`);
      if (typeof prop.maxLength === 'number') {
        assert.ok(
          value.length <= prop.maxLength,
          `[${collectionName}.${key}] Length ${value.length} exceeds maxLength ${prop.maxLength}`
        );
      }
      if (typeof prop.minLength === 'number') {
        assert.ok(
          value.length >= prop.minLength,
          `[${collectionName}.${key}] Length ${value.length} below minLength ${prop.minLength}`
        );
      }
      if (Array.isArray(prop.enum)) {
        assert.ok(
          prop.enum.includes(value),
          `[${collectionName}.${key}] Value "${value}" not in enum [${prop.enum.join(', ')}]`
        );
      }
    } else if (prop.type === 'number') {
      assert.equal(typeof value, 'number', `[${collectionName}.${key}] Expected number`);
    } else if (prop.type === 'boolean') {
      assert.equal(typeof value, 'boolean', `[${collectionName}.${key}] Expected boolean`);
    } else if (prop.type === 'array') {
      assert.ok(Array.isArray(value), `[${collectionName}.${key}] Expected array`);
      assert.ok(value.length <= 50, `[${collectionName}.${key}] Exceeds max array size 50`);
    } else if (prop.type === 'object') {
      assert.ok(value && typeof value === 'object' && !Array.isArray(value), `[${collectionName}.${key}] Expected object map`);
    }
  }
}

describe('Firestore Blueprint Serialization & Schema Conformance', () => {
  const testUid = 'uid_test_admin_001';

  it('exposes all 27 collections in the Schema Explorer catalog', () => {
    assert.equal(FIRESTORE_COLLECTIONS_ORDER.length, 27);
    assert.equal(FIRESTORE_SCHEMA_CATALOG.length, 27);
  });

  it('serializes all 4 standard Roles and 4 paired Profiles cleanly', () => {
    assert.equal(SEED_ROLES.length, 4);
    assert.equal(SEED_PROFILES.length, 4);
    SEED_ROLES.forEach(r => validateSerializedAgainstBlueprint('crm_roles', serializeForCollection('crm_roles', r, testUid)));
    SEED_PROFILES.forEach(p => validateSerializedAgainstBlueprint('crm_profiles', serializeForCollection('crm_profiles', p, testUid)));
    SEED_PERMISSION_SETS.forEach(ps => validateSerializedAgainstBlueprint('crm_permission_sets', serializeForCollection('crm_permission_sets', ps, testUid)));
  });

  it('serializes all seed Users, Auth Directory, 2 Allocation Queues, and SLA Policy cleanly', () => {
    SEED_USERS.forEach(u =>
      validateSerializedAgainstBlueprint(
        'crm_users',
        serializeForCollection('crm_users', { ...u, firebaseUid: 'uid_seed_user', PasswordResetRequired: false }, testUid)
      )
    );
    validateSerializedAgainstBlueprint(
      'crm_auth_directory',
      serializeForCollection(
        'crm_auth_directory',
        {
          id: 'uid_staff_01',
          crmUserId: 'usr-1',
          email: 'suriraja@gmail.com',
          role: 'Super Admin',
          isActive: true,
          isFrozen: false,
        },
        testUid
      )
    );
    const queues = createDefaultAllocationQueues();
    assert.equal(queues.length, 2);
    assert.equal(queues[0].assignmentMode, 'FirstAvailable');
    queues.forEach(q => validateSerializedAgainstBlueprint('crm_queues', serializeForCollection('crm_queues', q, testUid)));
    const policy = createDefaultSLAPolicy();
    validateSerializedAgainstBlueprint('crm_sla_policy', serializeForCollection('crm_sla_policy', policy, testUid));
  });

  it('serializes all core CRM objects, activities, and seed sentinel cleanly', () => {
    SEED_COURSES.forEach(c => validateSerializedAgainstBlueprint('crm_courses', serializeForCollection('crm_courses', c, testUid)));
    SEED_CAMPAIGNS.forEach(c => validateSerializedAgainstBlueprint('crm_campaigns', serializeForCollection('crm_campaigns', c, testUid)));
    SEED_REFERRERS.forEach(r => validateSerializedAgainstBlueprint('crm_referrers', serializeForCollection('crm_referrers', r, testUid)));
    SEED_ACCOUNTS.forEach(a => validateSerializedAgainstBlueprint('crm_accounts', serializeForCollection('crm_accounts', a, testUid)));
    SEED_CONTACTS.forEach(c => validateSerializedAgainstBlueprint('crm_contacts', serializeForCollection('crm_contacts', c, testUid)));
    SEED_LEADS.forEach(l => validateSerializedAgainstBlueprint('crm_leads', serializeForCollection('crm_leads', l, testUid)));
    SEED_OPPORTUNITIES.forEach(o => validateSerializedAgainstBlueprint('crm_opportunities', serializeForCollection('crm_opportunities', o, testUid)));
    validateSerializedAgainstBlueprint(
      'crm_wa_config',
      serializeForCollection(
        'crm_wa_config',
        {
          id: 'wa-config-primary',
          wabaId: 'WABA_SVP_01',
          primaryPhoneNumberId: '10492837465',
          monitoredNumbers: [{ id: 'wa-num-1', label: 'Primary', displayPhone: '+91 98200 11223', phoneNumberId: '10492837465', isActive: true }],
          defaultAssignmentMethod: 'CampaignBased',
          defaultLeadSource: 'WhatsApp – Organic',
        },
        testUid
      )
    );
    validateSerializedAgainstBlueprint(
      'crm_wa_webhook_logs',
      serializeForCollection(
        'crm_wa_webhook_logs',
        {
          id: 'whlog-test-1',
          eventId: 'msg_wamid_1',
          receivedAt: new Date().toISOString(),
          eventType: 'message',
          status: 'Processed',
          retryCount: 0,
          summary: 'Processed test Meta webhook event',
        },
        testUid
      )
    );
    SEED_REFERRALS.forEach(r => validateSerializedAgainstBlueprint('crm_referrals', serializeForCollection('crm_referrals', r, testUid)));
    SEED_TASKS.forEach(t => validateSerializedAgainstBlueprint('crm_tasks', serializeForCollection('crm_tasks', t, testUid)));
    SEED_WHATSAPP_MESSAGES.forEach(m => validateSerializedAgainstBlueprint('crm_wa_messages', serializeForCollection('crm_wa_messages', m, testUid)));

    validateSerializedAgainstBlueprint(
      'crm_sla_events',
      serializeForCollection(
        'crm_sla_events',
        {
          id: 'sla-ev-seed-1',
          timestamp: '2026-11-12 09:20:00',
          leadId: 'ld-102',
          leadName: 'Meenakshi Sundaram',
          queueId: 'queue-2',
          queueName: 'Finance & Leadership Queue',
          breachType: 'FirstResponseSLA',
          actionTaken: 'AlertOnly',
          previousOwnerId: 'usr-6',
          previousOwnerName: 'Rohan Deshmukh',
          slaThresholdLabel: '15m First Response',
          elapsedLabel: '22m',
          reason: 'Hot LinkedIn lead breached 15-minute first response SLA.',
        },
        testUid
      )
    );

    validateSerializedAgainstBlueprint(
      'crm_notifications',
      serializeForCollection(
        'crm_notifications',
        {
          id: 'notif-1',
          userId: 'usr-3',
          title: 'Overdue Follow-Up',
          message: 'Task "Follow up with Rohan Kapoor" is due today.',
          type: 'task',
          read: false,
          createdDate: '2026-11-12 09:00:00',
          link: '/Leads/ld-101',
        },
        testUid
      )
    );

    validateSerializedAgainstBlueprint(
      'crm_audit_logs',
      serializeForCollection(
        'crm_audit_logs',
        {
          id: 'log-1',
          userId: 'usr-1',
          userName: 'Rajesh Sharma',
          timestamp: '2026-11-12 08:30:00',
          objectType: 'System',
          recordId: 'sys',
          action: 'CREATE',
          fieldChanged: 'Firestore Seed',
          newValue: 'Dummy Data Loaded',
        },
        testUid
      )
    );

    validateSerializedAgainstBlueprint(
      'crm_meta',
      serializeForCollection(
        'crm_meta',
        {
          id: 'seed_status',
          seeded: true,
          seededAt: new Date().toISOString(),
          seededByEmail: 'suriraja@gmail.com',
          totalSeededDocs: 72,
          rolesBootstrapped: true,
        },
        testUid
      )
    );

    validateSerializedAgainstBlueprint(
      'crm_discount_approvals',
      serializeForCollection(
        'crm_discount_approvals',
        {
          id: 'dap-test-1',
          requestCode: 'DISC-2026-001',
          leadId: 'ld-104',
          leadName: 'Shruti Joshi',
          courseName: 'HR Analytics & Talent Management',
          standardFee: 120000,
          discountType: 'Percentage',
          requestedDiscountValue: 10,
          discountAmountINR: 12000,
          discountPercent: 10,
          netPayableFee: 108000,
          justification: 'Alumni referral discount request.',
          requestedByUserId: 'usr-3',
          requestedByName: 'Amitabh Verma',
          requestedByEmail: 'amitabh.v@svprofessionals.in',
          requestedAt: '2026-11-12 10:15:00',
          status: 'Pending Approval',
          quorumMode: 'ANY_ONE',
          approverUserIds: ['usr-1', 'usr-10', 'usr-2', 'usr-11'],
          approverNames: ['Rajesh Sharma', 'Vikram Malhotra', 'Priya Sundaram', 'Deepak Menon'],
          approverEmails: ['rajesh.sharma@svprofessionals.in', 'vikram.malhotra@svprofessionals.in', 'priya.s@svprofessionals.in', 'deepak.menon@svprofessionals.in'],
        },
        testUid
      )
    );

    validateSerializedAgainstBlueprint(
      'crm_approval_config',
      serializeForCollection(
        'crm_approval_config',
        {
          id: 'discount-approval-config-primary',
          isEnabled: true,
          quorumMode: 'ANY_ONE',
          maxApproverSlots: 4,
          blockLeadConversionWhilePending: true,
          maxRecommendedDiscountPercent: 25,
          approvers: [
            { userId: 'usr-1', name: 'Rajesh Sharma', email: 'rajesh.sharma@svprofessionals.in', role: 'Super Admin', isActive: true },
          ],
          updatedBy: 'Rajesh Sharma',
        },
        testUid
      )
    );

    validateSerializedAgainstBlueprint(
      'crm_email_config',
      serializeForCollection(
        'crm_email_config',
        {
          id: 'email-service-config-primary',
          isEnabled: true,
          senderDisplayName: 'SV Professionals CRM Alerts',
          replyToEmail: 'admissions@svprofessionals.in',
          notifyManagersOnDiscountRequest: true,
          notifyCounsellorOnDiscountDecision: true,
          notifyOtherManagersOnResolution: true,
          updatedBy: 'Rajesh Sharma',
        },
        testUid
      )
    );

    validateSerializedAgainstBlueprint(
      'crm_email_logs',
      serializeForCollection(
        'crm_email_logs',
        {
          id: 'eml-test-1',
          triggerType: 'DISCOUNT_REQUEST',
          toEmails: ['rajesh.sharma@svprofessionals.in'],
          subject: '[Approval Needed] Student Discount — Shruti Joshi',
          bodyPreview: 'Requested 10% discount.',
          status: 'Sandbox Logged',
          providerMode: 'Sandbox',
          relatedObjectType: 'Lead',
          relatedRecordId: 'ld-104',
          relatedRecordName: 'Shruti Joshi',
          sentByUserId: 'usr-3',
          sentByName: 'Amitabh Verma',
          sentAt: '2026-11-12 10:15:02',
        },
        testUid
      )
    );

    const welcomeLog = serializeForCollection(
      'crm_email_logs',
      {
        id: 'eml-welcome-1',
        triggerType: 'STAFF_WELCOME',
        toEmails: ['rebbaphani07@gmail.com'],
        subject: 'Welcome to SV CRM — Your Counsellor Account is Active',
        bodyPreview: 'Welcome & account activation notice sent.',
        status: 'Sent',
        providerMode: 'Gmail SMTP',
        relatedObjectType: 'User',
        relatedRecordId: 'usr-c1',
        relatedRecordName: 'Phani Rebba',
        sentByUserId: 'usr-1',
        sentByName: 'Suri Raja',
        sentAt: '2026-11-12 10:20:00',
      },
      testUid
    );
    assert.equal(welcomeLog.triggerType, 'STAFF_WELCOME');
    validateSerializedAgainstBlueprint('crm_email_logs', welcomeLog);
  });

  it('truncates oversized strings and strips shadow keys safely', () => {
    const dirtyLead = {
      id: 'ld-dirty-1',
      FirstName: 'A'.repeat(250),
      LastName: 'B'.repeat(250),
      Name: 'C'.repeat(400),
      Phone: '+91 98200 11223',
      Email: 'test@example.com',
      Status: 'InvalidStatus',
      Rating: 'SuperHot',
      Channel_Source__c: 'Facebook',
      OwnerId: 'usr-3',
      IsConverted: false,
      shadowEvilKey: 'should-be-stripped',
    };
    const serialized = serializeForCollection('crm_leads', dirtyLead, testUid);
    assert.equal('shadowEvilKey' in serialized, false);
    assert.equal(serialized.FirstName.length, 100);
    assert.equal(serialized.Status, 'New Enquiry');
    assert.equal(serialized.LeadSource, 'WhatsApp / Social');
    assert.equal(serialized.Rating, 'Warm');
    validateSerializedAgainstBlueprint('crm_leads', serialized);
  });

  it('normalizes legacy Opportunity stage/source and strips deactivated Type field', () => {
    const legacyOpp = {
      id: 'opp-legacy-1',
      Name: 'Legacy Opportunity Test',
      AccountId: 'acc-1',
      Amount: 150000,
      CloseDate: '2026-12-01',
      StageName: 'Proposal/Price Quote',
      Probability: 75,
      Type: 'Existing Customer - Upgrade',
      LeadSource: 'Purchased List',
      Loss_Reason__c: 'Deferred to Next Batch',
      IsClosed: false,
      IsWon: false,
      OwnerId: 'usr-2',
    };
    const serialized = serializeForCollection('crm_opportunities', legacyOpp, testUid);
    assert.equal('Type' in serialized, false);
    assert.equal(serialized.StageName, 'Fee Quote & EMI');
    assert.equal(serialized.LeadSource, 'Other');
    assert.equal(serialized.Loss_Reason__c, 'Deferred to Next Batch');
    validateSerializedAgainstBlueprint('crm_opportunities', serialized);

    const legacySixStage = serializeForCollection(
      'crm_opportunities',
      { ...legacyOpp, StageName: 'On Hold / Next Batch' },
      testUid
    );
    assert.equal(legacySixStage.StageName, 'Fee Quote & EMI');
    validateSerializedAgainstBlueprint('crm_opportunities', legacySixStage);
  });
});
