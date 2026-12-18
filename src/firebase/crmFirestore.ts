/**
 * SV CRM - Firestore Storage, Dummy Data Seeder & Live Collection Reader
 * Uses Firebase Client SDK (v11 modular) with hardened firestore.rules.
 */

import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  FIRESTORE_COLLECTIONS_ORDER,
  FIRESTORE_SCHEMA_CATALOG,
  FirestoreCollectionName,
  sanitizeDocId,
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
import {
  createDefaultDiscountApprovalConfig,
  createDefaultEmailServiceConfig,
  getActiveApprovers,
} from '../utils/discountApprovalEngine';
import { AuthDirectoryRecord } from '../utils/authPolicy';
import { DiscountApprovalRequest, Lead, User } from '../types/crm';

export interface FirestoreCollectionSnapshot {
  collectionName: FirestoreCollectionName;
  count: number;
  docs: Record<string, any>[];
  fetchedAt: string;
}

export interface SeedStepProgress {
  collectionName: FirestoreCollectionName;
  label: string;
  status: 'pending' | 'writing' | 'done' | 'skipped' | 'error';
  writtenCount: number;
  skippedCount: number;
  totalInBatch: number;
  durationMs?: number;
  errorMessage?: string;
}

export interface SeedRunSummary {
  totalWritten: number;
  totalSkipped: number;
  collectionsProcessed: number;
  seededAt: string;
  steps: SeedStepProgress[];
}

export interface SeedStatusMeta {
  seeded: boolean;
  seededAt?: string;
  seededByEmail?: string;
  totalSeededDocs?: number;
  rolesBootstrapped?: boolean;
}

function buildScopedCollectionQuery(colName: FirestoreCollectionName, _user: FirebaseUser, maxDocs = 100) {
  const colRef = collection(db, colName);
  // Active staff members are verified by crm_auth_directory/{request.auth.uid} inside firestore.rules
  return query(colRef, limit(maxDocs));
}

export async function fetchMyAuthDirectoryEntry(
  user: FirebaseUser
): Promise<AuthDirectoryRecord | null> {
  const docPath = `crm_auth_directory/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'crm_auth_directory', user.uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: snap.id,
      crmUserId: String(data.crmUserId || ''),
      email: String(data.email || ''),
      role: String(data.role || 'Counsellor'),
      isActive: Boolean(data.isActive ?? true),
      isFrozen: Boolean(data.isFrozen ?? false),
    };
  } catch (error) {
    // Non-existent entry or first-time bootstrapped admin may not have a doc yet
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function upsertAuthDirectoryEntry(
  entry: AuthDirectoryRecord,
  actorUser: FirebaseUser
): Promise<void> {
  await upsertDocumentToFirestore('crm_auth_directory', entry, actorUser);
}

/**
 * Updates only LastLoginDate, PasswordResetRequired, and updatedAt on a user's own
 * crm_users doc so Counsellor/Sales Executive logins never trip affectedKeys().hasOnly(...) rules.
 */
export async function updateOwnUserLoginMetadata(
  userId: string,
  lastLoginDate: string
): Promise<void> {
  const docId = sanitizeDocId(userId, 'crm_users');
  const ref = doc(db, 'crm_users', docId);
  await updateDoc(ref, {
    LastLoginDate: String(lastLoginDate || '').slice(0, 60),
    PasswordResetRequired: false,
    updatedAt: serverTimestamp(),
  });
}

/**
 * First-run clean workspace initialization for the real Super Admin account (zero dummy QA users).
 * Step 1 atomically claims ownership via crm_auth_directory/{uid} + crm_meta/auth_bootstrap_lock
 * (allowing ANY valid email to initialize once, then locking out future self-elevation in firestore.rules).
 * Step 2 safely upserts the Super Admin profile, roles, profiles, permission sets, and operational configs.
 */
export async function bootstrapCleanSuperAdminWorkspace(
  adminUser: User,
  firebaseUser: FirebaseUser,
  instituteName?: string
): Promise<void> {
  const uid = firebaseUser.uid;
  const nowIso = new Date().toISOString();
  const normalizedEmail = (adminUser.Email || firebaseUser.email || '').trim().toLowerCase();

  // Step 1: Atomic one-time Super Admin claim + permanent workspace bootstrap lock
  const claimBatch = writeBatch(db);
  const authDirDoc = serializeForCollection(
    'crm_auth_directory',
    {
      id: uid,
      crmUserId: adminUser.id,
      email: normalizedEmail,
      role: 'Super Admin',
      isActive: true,
      isFrozen: false,
    },
    uid
  );
  claimBatch.set(doc(db, 'crm_auth_directory', authDirDoc.id), {
    ...authDirDoc,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const lockDoc = serializeForCollection(
    'crm_meta',
    {
      id: 'auth_bootstrap_lock',
      seeded: true,
      seededAt: nowIso,
      seededByEmail: normalizedEmail,
      rolesBootstrapped: true,
    },
    uid
  );
  claimBatch.set(doc(db, 'crm_meta', lockDoc.id), {
    ...lockDoc,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await claimBatch.commit();
  } catch (err) {
    const isRootFallback =
      normalizedEmail.length > 0 &&
      normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL.trim().toLowerCase();
    if (isRootFallback) {
      // Bootstrapped root owner can still upsert their own directory entry even if auth_bootstrap_lock already exists
      await upsertAuthDirectoryEntry(
        {
          id: uid,
          crmUserId: adminUser.id,
          email: normalizedEmail,
          role: 'Super Admin',
          isActive: true,
          isFrozen: false,
        },
        firebaseUser
      );
    } else {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
        const lockedError: Error & { code?: string } = new Error(
          'A Super Admin has already been initialized for this workspace. Please sign in with an existing account or ask your Super Admin to create your login in User Management.'
        );
        lockedError.code = 'workspace/already-initialized';
        throw lockedError;
      }
      throw err;
    }
  }

  // Step 2: Now that crm_auth_directory/{uid} grants Super Admin access in firestore.rules,
  // safely upsert the Super Admin user, RBAC metadata, and default configs without violating immutable createdAt.
  await upsertDocumentToFirestore(
    'crm_users',
    { ...adminUser, Email: normalizedEmail, Username: normalizedEmail, firebaseUid: uid },
    firebaseUser
  );

  await Promise.all([
    ...SEED_ROLES.map(role => upsertDocumentToFirestore('crm_roles', role, firebaseUser)),
    ...SEED_PROFILES.map(profile => upsertDocumentToFirestore('crm_profiles', profile, firebaseUser)),
    ...SEED_PERMISSION_SETS.map(perm =>
      upsertDocumentToFirestore('crm_permission_sets', perm, firebaseUser)
    ),
    upsertDocumentToFirestore('crm_sla_policy', createDefaultSLAPolicy(), firebaseUser),
    upsertDocumentToFirestore(
      'crm_approval_config',
      createDefaultDiscountApprovalConfig([adminUser]),
      firebaseUser
    ),
    upsertDocumentToFirestore('crm_email_config', createDefaultEmailServiceConfig(), firebaseUser),
    upsertDocumentToFirestore(
      'crm_meta',
      {
        id: 'seed_status',
        seeded: false,
        seededAt: nowIso,
        seededByEmail: normalizedEmail,
        totalSeededDocs: 0,
        rolesBootstrapped: true,
        companySettings: {
          companyName: instituteName?.trim() || 'SV Professionals Training Pvt Ltd',
          currencyFormat: 'INR (₹ / Lakh / Crore)',
          timezone: 'IST (GMT+5:30)',
        },
      },
      firebaseUser
    ),
  ]);
}

function formatFirestoreValue(val: any): any {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (Array.isArray(val)) {
    return val.map(formatFirestoreValue);
  }
  if (val && typeof val === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = formatFirestoreValue(v);
    }
    return out;
  }
  return val;
}

export function buildDummyDatasetByCollection(user: FirebaseUser): Record<FirestoreCollectionName, Record<string, any>[]> {
  const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
  const queues = createDefaultAllocationQueues();
  const slaPolicy = createDefaultSLAPolicy();

  const slaEvents = [
    {
      id: 'sla-ev-seed-1',
      timestamp: nowStr,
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
      reason: 'Hot LinkedIn lead awaiting counsellor contact beyond 15-minute SLA threshold.',
    },
    {
      id: 'sla-ev-seed-2',
      timestamp: nowStr,
      leadId: 'ld-103',
      leadName: 'Tushar Bhalla',
      queueId: 'queue-3',
      queueName: 'HR, Marketing & Referral Pool',
      breachType: 'CounsellingSLA',
      actionTaken: 'AlertOnly',
      previousOwnerId: 'usr-5',
      previousOwnerName: 'Neha Kulkarni',
      slaThresholdLabel: '48h Counselling Follow-up',
      elapsedLabel: '54h',
      reason: 'Working lead exceeded 48-hour counselling follow-up window.',
    },
  ];

  const notifications = [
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
    {
      id: 'notif-2',
      userId: 'usr-6',
      title: '15-Minute SLA Alert',
      message: 'Hot LinkedIn lead Meenakshi Sundaram needs immediate response.',
      type: 'warning',
      read: false,
      createdDate: nowStr,
      link: '/Leads/ld-102',
    },
  ];

  const auditLogs = [
    {
      id: 'log-seed-1',
      userId: 'usr-1',
      userName: user.displayName || 'Rajesh Sharma',
      timestamp: nowStr,
      objectType: 'System',
      recordId: 'seed_status',
      action: 'CREATE',
      fieldChanged: 'Firestore Seed',
      newValue: 'Initial SV CRM Dummy Dataset & 4-Role Profiles Loaded',
    },
  ];

  const collectionsData: Record<FirestoreCollectionName, Record<string, any>[]> = {
    crm_roles: SEED_ROLES,
    crm_profiles: SEED_PROFILES,
    crm_permission_sets: SEED_PERMISSION_SETS,
    crm_users: SEED_USERS,
    crm_auth_directory: [],
    crm_queues: queues,
    crm_sla_policy: [slaPolicy],
    crm_sla_events: slaEvents,
    crm_courses: SEED_COURSES,
    crm_campaigns: SEED_CAMPAIGNS,
    crm_referrers: SEED_REFERRERS,
    crm_accounts: SEED_ACCOUNTS,
    crm_contacts: SEED_CONTACTS,
    crm_leads: SEED_LEADS,
    crm_opportunities: SEED_OPPORTUNITIES,
    crm_referrals: SEED_REFERRALS,
    crm_tasks: SEED_TASKS,
    crm_wa_messages: SEED_WHATSAPP_MESSAGES,
    crm_wa_config: [
      {
        id: 'wa-config-primary',
        wabaId: 'WABA_SVP_INDIA_01',
        primaryPhoneNumberId: '10492837465',
        monitoredNumbers: [
          {
            id: 'wa-num-1',
            label: 'SVP Admissions Desk (Primary)',
            displayPhone: '+91 98200 11223',
            phoneNumberId: '10492837465',
            defaultCourseId: 'crs-1',
            defaultQueueId: 'queue-1',
            isActive: true,
          },
          {
            id: 'wa-num-2',
            label: 'SVP Finance & Executive Desk',
            displayPhone: '+91 98200 44556',
            phoneNumberId: '10492837999',
            defaultCourseId: 'crs-2',
            defaultQueueId: 'queue-2',
            isActive: true,
          },
        ],
        defaultAssignmentMethod: 'CampaignBased',
        defaultLeadSource: 'WhatsApp – Organic',
        autoAcknowledgeEnabled: true,
        webhookStatus: 'Sandbox',
        connectionStatus: 'Sandbox Ready',
        healthSummary: 'Official Meta Cloud API proxy ready; awaiting server secrets for live traffic.',
      },
    ],
    crm_wa_webhook_logs: [],
    crm_discount_approvals: (() => {
      const approvalCfg = createDefaultDiscountApprovalConfig(SEED_USERS);
      const activePanel = getActiveApprovers(approvalCfg);
      return [
        {
          id: 'dap-seed-1',
          requestCode: 'DISC-2026-001',
          leadId: 'ld-104',
          leadName: 'Shruti Joshi',
          leadPhone: '+91 98224 88990',
          leadEmail: 'shruti.joshi@rediffmail.com',
          courseId: 'crs-4',
          courseName: 'HR Analytics & Talent Management',
          standardFee: 120000,
          discountType: 'Percentage',
          requestedDiscountValue: 10,
          discountAmountINR: 12000,
          discountPercent: 10,
          netPayableFee: 108000,
          justification: 'Alumni referral (Rohan Mehta) + full upfront fee commitment for Saturday Pune classroom cohort.',
          requestedByUserId: 'usr-3',
          requestedByName: 'Amitabh Verma',
          requestedByEmail: 'amitabh.v@svprofessionals.in',
          requestedAt: '2026-11-12 10:15:00',
          status: 'Pending Approval',
          quorumMode: 'ANY_ONE',
          approverUserIds: activePanel.map(a => a.userId),
          approverNames: activePanel.map(a => a.name),
          approverEmails: activePanel.map(a => a.email),
        },
        {
          id: 'dap-seed-2',
          requestCode: 'DISC-2026-002',
          leadId: 'ld-103',
          leadName: 'Tushar Bhalla',
          leadPhone: '+91 98115 77889',
          leadEmail: 'tushar.bhalla@outlook.com',
          courseId: 'crs-3',
          courseName: 'Digital Marketing Growth Masterclass',
          standardFee: 95000,
          discountType: 'Fixed INR',
          requestedDiscountValue: 9500,
          discountAmountINR: 9500,
          discountPercent: 10,
          netPayableFee: 85500,
          justification: 'Early-bird startup founder cohort grant for Q4 Digital Marketing batch.',
          requestedByUserId: 'usr-5',
          requestedByName: 'Neha Kulkarni',
          requestedByEmail: 'neha.k@svprofessionals.in',
          requestedAt: '2026-11-11 14:20:00',
          status: 'Approved',
          quorumMode: 'ANY_ONE',
          approverUserIds: activePanel.map(a => a.userId),
          approverNames: activePanel.map(a => a.name),
          approverEmails: activePanel.map(a => a.email),
          decidedByUserId: 'usr-1',
          decidedByName: 'Rajesh Sharma',
          decidedByEmail: 'rajesh.sharma@svprofessionals.in',
          decidedAt: '2026-11-11 16:45:00',
          decisionRemarks: 'Approved 10% early-bird scholarship for confirmed Q4 enrolment.',
        },
      ];
    })(),
    crm_approval_config: [createDefaultDiscountApprovalConfig(SEED_USERS)],
    crm_email_config: [createDefaultEmailServiceConfig()],
    crm_email_logs: [
      {
        id: 'eml-seed-1',
        triggerType: 'DISCOUNT_REQUEST',
        toEmails: [
          'rajesh.sharma@svprofessionals.in',
          'vikram.malhotra@svprofessionals.in',
          'priya.s@svprofessionals.in',
          'deepak.menon@svprofessionals.in',
        ],
        subject: '[Approval Needed] Student Discount ₹12,000 (10%) — Shruti Joshi',
        bodyPreview: 'Amitabh Verma requested 10% (₹12,000) Alumni referral discount on HR Analytics & Talent Management.',
        status: 'Sandbox Logged',
        providerMode: 'Sandbox',
        relatedObjectType: 'Lead',
        relatedRecordId: 'ld-104',
        relatedRecordName: 'Shruti Joshi',
        approvalRequestId: 'dap-seed-1',
        sentByUserId: 'usr-3',
        sentByName: 'Amitabh Verma',
        sentAt: nowStr,
      },
    ],
    crm_notifications: notifications,
    crm_audit_logs: auditLogs,
    crm_meta: [],
  };

  const totalDocs = Object.entries(collectionsData)
    .filter(([k]) => k !== 'crm_meta')
    .reduce((sum, [, list]) => sum + list.length, 0);

  collectionsData.crm_meta = [
    {
      id: 'seed_status',
      seeded: true,
      seededAt: new Date().toISOString(),
      seededByEmail: user.email || '',
      totalSeededDocs: totalDocs + 1,
      rolesBootstrapped: true,
      companySettings: {
        companyName: 'SV Professionals Training Pvt Ltd',
        currencyFormat: 'INR (₹ / Lakh / Crore)',
        timezone: 'IST (GMT+5:30)',
      },
    },
  ];

  return collectionsData;
}

export async function fetchSeedStatusMeta(user: FirebaseUser): Promise<SeedStatusMeta | null> {
  const docPath = 'crm_meta/seed_status';
  try {
    const snap = await getDoc(doc(db, 'crm_meta', 'seed_status'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      seeded: Boolean(data.seeded),
      seededAt: data.seededAt,
      seededByEmail: data.seededByEmail,
      totalSeededDocs: data.totalSeededDocs,
      rolesBootstrapped: Boolean(data.rolesBootstrapped),
    };
  } catch (error) {
    // Missing doc may trigger permission-denied if non-owner tries direct get on another user's doc;
    // fall back to scoped list query when appropriate.
    try {
      const q = buildScopedCollectionQuery('crm_meta', user, 5);
      const listSnap = await getDocs(q);
      const match = listSnap.docs.find(d => d.id === 'seed_status');
      if (!match) return null;
      const data = match.data();
      return {
        seeded: Boolean(data.seeded),
        seededAt: data.seededAt,
        seededByEmail: data.seededByEmail,
        totalSeededDocs: data.totalSeededDocs,
        rolesBootstrapped: Boolean(data.rolesBootstrapped),
      };
    } catch {
      handleFirestoreError(error, OperationType.GET, docPath);
    }
  }
}

export async function fetchCollectionDocuments(
  colName: FirestoreCollectionName,
  user: FirebaseUser,
  maxDocs = 100
): Promise<FirestoreCollectionSnapshot> {
  try {
    const q = buildScopedCollectionQuery(colName, user, maxDocs);
    const snap = await getDocs(q);
    const docs = snap.docs.map(d => formatFirestoreValue({ id: d.id, ...d.data() }));
    return {
      collectionName: colName,
      count: docs.length,
      docs,
      fetchedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colName);
  }
}

export async function fetchAllFirestoreCollections(
  user: FirebaseUser,
  onCollectionLoaded?: (snap: FirestoreCollectionSnapshot) => void
): Promise<Record<FirestoreCollectionName, FirestoreCollectionSnapshot>> {
  const results = {} as Record<FirestoreCollectionName, FirestoreCollectionSnapshot>;
  // Fetch in small parallel waves (5 at a time) for fast UI feedback without bursting connections
  const waveSize = 5;
  for (let i = 0; i < FIRESTORE_COLLECTIONS_ORDER.length; i += waveSize) {
    const wave = FIRESTORE_COLLECTIONS_ORDER.slice(i, i + waveSize);
    const snaps = await Promise.all(
      wave.map(async colName => {
        // Non-admins only read their own crm_auth_directory/{uid} doc via fetchMyAuthDirectoryEntry
        if (colName === 'crm_auth_directory') {
          try {
            const snap = await fetchCollectionDocuments(colName, user, 100);
            onCollectionLoaded?.(snap);
            return snap;
          } catch {
            const emptySnap: FirestoreCollectionSnapshot = {
              collectionName: colName,
              count: 0,
              docs: [],
              fetchedAt: new Date().toISOString(),
            };
            onCollectionLoaded?.(emptySnap);
            return emptySnap;
          }
        }
        const snap = await fetchCollectionDocuments(colName, user, 100);
        onCollectionLoaded?.(snap);
        return snap;
      })
    );
    snaps.forEach(s => {
      results[s.collectionName] = s;
    });
  }
  return results;
}

export async function loadDummyDataToFirestore(
  user: FirebaseUser,
  options: {
    overwriteExisting?: boolean;
    onProgress?: (steps: SeedStepProgress[]) => void;
  } = {}
): Promise<SeedRunSummary> {
  const { overwriteExisting = false, onProgress } = options;
  const dataset = buildDummyDatasetByCollection(user);

  const steps: SeedStepProgress[] = FIRESTORE_COLLECTIONS_ORDER.map(colName => {
    const catalog = FIRESTORE_SCHEMA_CATALOG.find(c => c.collectionName === colName);
    return {
      collectionName: colName,
      label: catalog?.label || colName,
      status: 'pending',
      writtenCount: 0,
      skippedCount: 0,
      totalInBatch: (dataset[colName] || []).length,
    };
  });

  onProgress?.([...steps]);

  let totalWritten = 0;
  let totalSkipped = 0;

  for (let idx = 0; idx < FIRESTORE_COLLECTIONS_ORDER.length; idx++) {
    const colName = FIRESTORE_COLLECTIONS_ORDER[idx];
    const records = dataset[colName] || [];
    const startTs = performance.now();

    steps[idx] = { ...steps[idx], status: 'writing' };
    onProgress?.([...steps]);

    try {
      // Discover already-existing doc IDs so we use create vs update safely without violating immutable createdAt
      const existingSnap = await getDocs(buildScopedCollectionQuery(colName, user, 200));
      const existingIds = new Set(existingSnap.docs.map(d => d.id));
      const hasRealStaffUsers =
        colName === 'crm_users' && existingSnap.docs.some(d => Boolean(d.data()?.firebaseUid));

      const batch = writeBatch(db);
      let written = 0;
      let skipped = 0;

      for (const rawRecord of records) {
        // Never pollute a real production staff roster with dummy QA accounts
        if (hasRealStaffUsers) {
          skipped++;
          continue;
        }
        const serialized = serializeForCollection(colName, rawRecord, user.uid);
        const docId = serialized.id;
        const ref = doc(db, colName, docId);

        if (!existingIds.has(docId)) {
          batch.set(ref, {
            ...serialized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          written++;
        } else if (overwriteExisting || colName === 'crm_meta') {
          const { id: _id, firebaseOwnerUid: _owner, ...mutableFields } = serialized;
          batch.update(ref, {
            ...mutableFields,
            updatedAt: serverTimestamp(),
          });
          written++;
        } else {
          skipped++;
        }
      }

      if (written > 0) {
        await batch.commit();
      }

      totalWritten += written;
      totalSkipped += skipped;

      steps[idx] = {
        ...steps[idx],
        status: written > 0 ? 'done' : 'skipped',
        writtenCount: written,
        skippedCount: skipped,
        durationMs: Math.max(1, Math.round(performance.now() - startTs)),
      };
      onProgress?.([...steps]);
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      steps[idx] = {
        ...steps[idx],
        status: 'error',
        errorMessage: errMsg,
        durationMs: Math.max(1, Math.round(performance.now() - startTs)),
      };
      onProgress?.([...steps]);
      handleFirestoreError(error, OperationType.WRITE, colName);
    }
  }

  return {
    totalWritten,
    totalSkipped,
    collectionsProcessed: FIRESTORE_COLLECTIONS_ORDER.length,
    seededAt: new Date().toISOString(),
    steps,
  };
}

export async function upsertDocumentToFirestore(
  colName: FirestoreCollectionName,
  rawRecord: Record<string, any>,
  user: FirebaseUser
): Promise<void> {
  const serialized = serializeForCollection(colName, rawRecord, user.uid);
  const docId = sanitizeDocId(serialized.id, colName);
  const docPath = `${colName}/${docId}`;
  const ref = doc(db, colName, docId);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...serialized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = existing.data();
      const existingCreatedAt = existingData?.createdAt || serverTimestamp();
      const existingOwnerUid = existingData?.firebaseOwnerUid || user.uid;
      await setDoc(ref, {
        ...serialized,
        firebaseOwnerUid: existingOwnerUid,
        createdAt: existingCreatedAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteDocumentFromFirestore(
  colName: FirestoreCollectionName,
  rawDocId: string
): Promise<void> {
  const docId = sanitizeDocId(rawDocId, colName);
  const docPath = `${colName}/${docId}`;
  try {
    await deleteDoc(doc(db, colName, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeToLiveClaimPoolLeads(
  user: FirebaseUser,
  onUpdate: (leads: Record<string, any>[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = buildScopedCollectionQuery('crm_leads', user, 50);
  return onSnapshot(
    q,
    snapshot => {
      const leads = snapshot.docs.map(d => {
        const data = formatFirestoreValue({ id: d.id, ...d.data() });
        // Unpack extraFields back onto lead object for seamless UI display
        if (data.extraFields && typeof data.extraFields === 'object') {
          return { ...data.extraFields, ...data };
        }
        return data;
      });
      onUpdate(leads);
    },
    error => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'crm_leads');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * Atomic 1-of-4 Management approval decision transaction in Firestore.
 * Prevents duplicate decisions when 2 of the 4 Management approvers act simultaneously.
 */
export async function commitDiscountDecisionTransaction(
  updatedRequest: DiscountApprovalRequest,
  updatedLead: Lead,
  user: FirebaseUser
): Promise<{ committed: boolean; alreadyDecided?: boolean; message?: string }> {
  const reqId = sanitizeDocId(updatedRequest.id, 'crm_discount_approvals');
  const leadId = sanitizeDocId(updatedLead.id, 'crm_leads');
  const reqRef = doc(db, 'crm_discount_approvals', reqId);
  const leadRef = doc(db, 'crm_leads', leadId);

  const serializedReq = serializeForCollection('crm_discount_approvals', updatedRequest, user.uid);
  const serializedLead = serializeForCollection('crm_leads', updatedLead, user.uid);

  return runTransaction(db, async tx => {
    const reqSnap = await tx.get(reqRef);
    const leadSnap = await tx.get(leadRef);

    if (reqSnap.exists()) {
      const currentStatus = String(reqSnap.data()?.status || '');
      if (currentStatus && currentStatus !== 'Pending Approval') {
        const decider = reqSnap.data()?.decidedByName || 'another Management approver';
        return {
          committed: false,
          alreadyDecided: true,
          message: `This request was already ${currentStatus} by ${decider}.`,
        };
      }
      const { id: _id, firebaseOwnerUid: _owner, ...mutableReq } = serializedReq;
      tx.update(reqRef, {
        ...mutableReq,
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.set(reqRef, {
        ...serializedReq,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (leadSnap.exists()) {
      const { id: _lid, firebaseOwnerUid: _lowner, ...mutableLead } = serializedLead;
      tx.update(leadRef, {
        ...mutableLead,
        updatedAt: serverTimestamp(),
      });
    }

    return { committed: true };
  });
}
