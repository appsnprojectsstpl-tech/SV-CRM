/**
 * SV CRM - Firestore Schema Explorer & Live Dummy Data Loader
 * Displays all 20 Firestore collections from firebase-blueprint.json,
 * provides one-click Google Sign-In + Load Dummy Data with per-collection progress,
 * and inspects live Firestore documents in real time.
 */

import React, { useMemo, useState } from 'react';
import {
  Database,
  UploadCloud,
  RefreshCw,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  ExternalLink,
  Search,
  ShieldCheck,
  Table2,
  Code2,
  FileSpreadsheet,
  LogOut,
  ChevronDown,
  ChevronRight,
  Clock,
  Layers,
  Lock,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  FIREBASE_CONFIG,
  FIREBASE_CONSOLE_DATA_URL,
  FIREBASE_CONSOLE_UPGRADE_URL,
  FirestoreErrorInfo,
  isQuotaExceededError,
} from '../../firebase/firebase';
import {
  CollectionDomainGroup,
  CollectionSchemaCatalogEntry,
  FIRESTORE_SCHEMA_CATALOG,
  FirestoreCollectionName,
} from '../../firebase/crmSerializers';
import { buildDummyDatasetByCollection } from '../../firebase/crmFirestore';

const DOMAIN_ORDER: CollectionDomainGroup[] = [
  'Identity & 4-Role RBAC',
  'Allocation Queues & SLA',
  'Core CRM Objects',
  'Activities & Governance',
];

function parseStructuredError(raw: string | null): {
  summary: string;
  operation?: string;
  path?: string | null;
  quotaExceeded: boolean;
} | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as FirestoreErrorInfo;
    if (parsed && typeof parsed.error === 'string') {
      return {
        summary: parsed.error,
        operation: parsed.operationType,
        path: parsed.path,
        quotaExceeded: isQuotaExceededError(parsed.error),
      };
    }
  } catch {
    // Plain text error
  }
  return {
    summary: raw,
    quotaExceeded: isQuotaExceededError(raw),
  };
}

function getPreviewColumns(collectionName: FirestoreCollectionName, docs: Record<string, any>[]): string[] {
  const preferredByCollection: Partial<Record<FirestoreCollectionName, string[]>> = {
    crm_roles: ['id', 'Name', 'ParentRoleId', 'Description'],
    crm_profiles: ['id', 'Name', 'UserLicense', 'Description'],
    crm_permission_sets: ['id', 'Name', 'Description'],
    crm_users: ['id', 'Name', 'Email', 'UserRoleName', 'ProfileName', 'IsActive'],
    crm_auth_directory: ['id', 'email', 'role', 'isActive', 'isFrozen'],
    crm_queues: ['id', 'name', 'strategy', 'isActive', 'slaFirstResponseMinutes'],
    crm_sla_policy: ['id', 'firstResponseMinutes', 'counsellingFollowUpHours', 'autoReassignEnabled'],
    crm_sla_events: ['id', 'leadName', 'queueName', 'breachType', 'actionTaken'],
    crm_courses: ['id', 'Name', 'Course_Code__c', 'Fee_INR__c', 'Duration_Weeks__c'],
    crm_campaigns: ['id', 'Name', 'Type', 'Status', 'BudgetedCost'],
    crm_referrers: ['id', 'Name', 'Referral_Code__c', 'Tier__c', 'City__c'],
    crm_accounts: ['id', 'Name', 'Type', 'Industry', 'BillingCity'],
    crm_contacts: ['id', 'Name', 'Email', 'Phone', 'MailingCity'],
    crm_leads: ['id', 'Name', 'CourseName__c', 'Status', 'Rating', 'OwnerName'],
    crm_opportunities: ['id', 'Name', 'StageName', 'Amount', 'OwnerName'],
    crm_referrals: ['id', 'Name', 'ReferrerName__c', 'Status__c', 'Reward_Amount__c'],
    crm_tasks: ['id', 'Subject', 'Status', 'Priority', 'ActivityDate'],
    crm_wa_messages: ['id', 'direction', 'senderName', 'status', 'timestamp'],
    crm_notifications: ['id', 'title', 'type', 'read', 'createdDate'],
    crm_audit_logs: ['id', 'userName', 'objectType', 'action', 'fieldChanged'],
    crm_meta: ['id', 'seeded', 'totalSeededDocs', 'seededByEmail', 'seededAt'],
  };

  const preferred = preferredByCollection[collectionName];
  if (preferred) return preferred;
  const first = docs[0];
  if (!first) return ['id'];
  return Object.keys(first)
    .filter(k => k !== 'firebaseOwnerUid' && k !== 'extraFields')
    .slice(0, 5);
}

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number') return val.toLocaleString('en-IN');
  if (Array.isArray(val)) return `[${val.length} items]`;
  if (typeof val === 'object') return '{object}';
  const str = String(val);
  return str.length > 56 ? `${str.slice(0, 53)}...` : str;
}

export const FirestoreSchemaExplorer: React.FC = () => {
  const {
    currentUser,
    isAuthBypassed,
    firebaseUser,
    firebaseAuthReady,
    firestoreSnapshots,
    firestoreLoading,
    firestoreError,
    seedMeta,
    seedProgress,
    lastSeedSummary,
    isSeeding,
    signOutFirebaseUser,
    exportFullCrmWorkbook,
    refreshFirestoreData,
    loadDummyDataToCloud,
    connectAnonymousSync,
  } = useCRM();

  const [selectedCollection, setSelectedCollection] = useState<FirestoreCollectionName>('crm_leads');
  const [detailTab, setDetailTab] = useState<'schema' | 'data'>('schema');
  const [collectionSearch, setCollectionSearch] = useState('');
  const [docSearch, setDocSearch] = useState('');
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);
  const [showSeedPreview, setShowSeedPreview] = useState(false);

  // Deterministic preview of dummy dataset counts per collection (does not write to Firestore)
  const dummyDatasetPreview = useMemo(() => {
    const pseudoUser = (firebaseUser || {
      uid: 'preview-uid',
      email: BOOTSTRAPPED_ADMIN_EMAIL,
      displayName: 'Rajesh Sharma',
    }) as any;
    return buildDummyDatasetByCollection(pseudoUser);
  }, [firebaseUser]);

  const totalSeedDocsReady = useMemo(
    () =>
      Object.values(dummyDatasetPreview).reduce((sum, list) => sum + list.length, 0),
    [dummyDatasetPreview]
  );

  const totalLiveFirestoreDocs = useMemo(
    () =>
      Object.values(firestoreSnapshots).reduce((sum, snap) => sum + (snap?.count || 0), 0),
    [firestoreSnapshots]
  );

  const populatedCollectionsCount = useMemo(
    () =>
      Object.values(firestoreSnapshots).filter(snap => (snap?.count || 0) > 0).length,
    [firestoreSnapshots]
  );

  const hasLiveOrSandboxData = Boolean(firebaseUser) || totalLiveFirestoreDocs > 0;

  const filteredCatalogByGroup = useMemo(() => {
    const q = collectionSearch.trim().toLowerCase();
    return DOMAIN_ORDER.map(group => {
      const items = FIRESTORE_SCHEMA_CATALOG.filter(entry => {
        if (entry.group !== group) return false;
        if (!q) return true;
        return (
          entry.collectionName.toLowerCase().includes(q) ||
          entry.label.toLowerCase().includes(q) ||
          entry.entityName.toLowerCase().includes(q) ||
          entry.description.toLowerCase().includes(q)
        );
      });
      return { group, items };
    }).filter(g => g.items.length > 0);
  }, [collectionSearch]);

  const selectedEntry: CollectionSchemaCatalogEntry = useMemo(
    () =>
      FIRESTORE_SCHEMA_CATALOG.find(c => c.collectionName === selectedCollection) ||
      FIRESTORE_SCHEMA_CATALOG[0],
    [selectedCollection]
  );

  const selectedSnapshot = firestoreSnapshots[selectedCollection];
  const liveDocs = selectedSnapshot?.docs || [];
  const filteredLiveDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    if (!q) return liveDocs;
    return liveDocs.filter(docItem => JSON.stringify(docItem).toLowerCase().includes(q));
  }, [liveDocs, docSearch]);

  const previewCols = useMemo(
    () => getPreviewColumns(selectedCollection, filteredLiveDocs),
    [selectedCollection, filteredLiveDocs]
  );

  const parsedError = useMemo(() => parseStructuredError(firestoreError), [firestoreError]);

  const seedCompletedSteps = seedProgress.filter(
    s => s.status === 'done' || s.status === 'skipped'
  ).length;
  const seedTotalWrittenSoFar = seedProgress.reduce((sum, s) => sum + s.writtenCount, 0);
  const seedProgressPct =
    seedProgress.length > 0 ? Math.round((seedCompletedSteps / seedProgress.length) * 100) : 0;

  const isBootstrappedAdminSignedIn = Boolean(
    firebaseUser &&
      (currentUser?.UserRoleName === 'Super Admin' ||
        currentUser?.UserRoleName === 'Admin' ||
        (firebaseUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase())
  );

  return (
    <div className="p-4 max-w-7xl mx-auto space-y-4">
      {/* TOP HEADER & CONNECTION BAR */}
      <div className="bg-white border border-[#D8DDE6] rounded-lg shadow-xs overflow-hidden">
        <div className="bg-[#0B2545] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#1E5BC6]/30 border border-white/15 flex items-center justify-center shrink-0">
              <Database className="w-5 h-5 text-[#00A38C]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight">
                  Firestore Schema &amp; Live Data Explorer
                </h1>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white/10 text-slate-200 font-mono">
                  {FIREBASE_CONFIG.projectId}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Database:{' '}
                <span className="font-mono text-white">
                  {FIREBASE_CONFIG.firestoreDatabaseId}
                </span>{' '}
                · Hardened <span className="font-mono text-[#00A38C]">firestore.rules</span> active
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={exportFullCrmWorkbook}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel Backup</span>
            </button>

            <a
              href={FIREBASE_CONSOLE_DATA_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Firebase Console</span>
            </a>

            {!firebaseAuthReady ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 text-slate-200 text-xs">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Checking session...</span>
              </span>
            ) : firebaseUser ? (
              <>
                <button
                  type="button"
                  onClick={() => void refreshFirestoreData()}
                  disabled={firestoreLoading || isSeeding}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${firestoreLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh Live Data</span>
                </button>
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-[#163359] border border-[#274773] text-xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                  <span className="font-medium text-white max-w-[180px] truncate">
                    {firebaseUser.isAnonymous
                      ? 'Anonymous Tester'
                      : firebaseUser.email || firebaseUser.displayName}
                  </span>
                  {firebaseUser.isAnonymous ? (
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#00A38C] text-white">
                      Shared Sync
                    </span>
                  ) : (
                    isBootstrappedAdminSignedIn && (
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#00A38C] text-white">
                        Super Admin
                      </span>
                    )
                  )}
                </div>
                {!firebaseUser.isAnonymous && (
                  <button
                    type="button"
                    onClick={() => void signOutFirebaseUser()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-white/10 hover:bg-rose-600/80 text-white text-xs font-semibold transition-colors"
                    title="Sign out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                )}
              </>
            ) : isAuthBypassed ? (
              <button
                type="button"
                onClick={() => void connectAnonymousSync()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
                title="Optional: Connect live Cloud Firestore sync (requires Anonymous Sign-In enabled in Firebase Console)"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#00A38C]" />
                <span>Connect Cloud Sync</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* SUMMARY METRICS & PRIMARY LOAD DUMMY DATA BAR */}
        <div className="px-5 py-4 bg-slate-50/70 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Blueprint Schema
              </p>
              <p className="text-lg font-extrabold text-slate-900 font-mono tabular-nums">
                {FIRESTORE_SCHEMA_CATALOG.length}{' '}
                <span className="text-xs font-sans font-semibold text-slate-500">collections</span>
              </p>
            </div>
            <div className="h-8 w-px bg-slate-200 hidden sm:block" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Live Firestore Docs
              </p>
              <p className="text-lg font-extrabold text-[#1E5BC6] font-mono tabular-nums">
                {firebaseUser || hasLiveOrSandboxData ? totalLiveFirestoreDocs : totalSeedDocsReady}{' '}
                <span className="text-xs font-sans font-semibold text-slate-500">
                  {firebaseUser || hasLiveOrSandboxData
                    ? `across ${populatedCollectionsCount}/${FIRESTORE_SCHEMA_CATALOG.length}`
                    : isAuthBypassed
                    ? 'workspace ready'
                    : 'sign in to read'}
                </span>
              </p>
            </div>
            <div className="h-8 w-px bg-slate-200 hidden sm:block" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Dummy Dataset Ready
              </p>
              <p className="text-lg font-extrabold text-slate-900 font-mono tabular-nums">
                {totalSeedDocsReady}{' '}
                <span className="text-xs font-sans font-semibold text-slate-500">
                  docs (4 Roles + 4 Profiles)
                </span>
              </p>
            </div>
            {seedMeta?.seeded && (
              <>
                <div className="h-8 w-px bg-slate-200 hidden sm:block" />
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                    Last Seeded
                  </p>
                  <p className="text-xs font-semibold text-slate-800 flex items-center gap-1 mt-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>
                      {seedMeta.seededAt ? seedMeta.seededAt.replace('T', ' ').slice(0, 19) : 'Verified'}
                    </span>
                  </p>
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDummyDataToCloud(false)}
              disabled={isSeeding}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#1E5BC6] hover:bg-[#1849a3] disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-colors"
            >
              {isSeeding ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <UploadCloud className="w-4 h-4" />
              )}
              <span>
                {isSeeding
                  ? 'Loading Dummy Data into Firestore...'
                  : 'Load Dummy Data into Firestore'}
              </span>
            </button>

            {firebaseUser && totalLiveFirestoreDocs > 0 && (
              <button
                type="button"
                onClick={() => void loadDummyDataToCloud(true)}
                disabled={isSeeding}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-white hover:bg-slate-100 border border-[#D8DDE6] disabled:opacity-50 text-slate-700 text-xs font-semibold transition-colors"
                title="Update existing dummy documents with latest seed values"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Re-Sync Existing Docs</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ERROR / QUOTA ALERT BANNER */}
      {parsedError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-lg p-4 flex flex-wrap items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-xs text-rose-900">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">
                {parsedError.quotaExceeded
                  ? 'Firestore Free-Tier Quota Exceeded'
                  : 'Firestore Request Notice'}
                {parsedError.operation ? ` (${parsedError.operation.toUpperCase()})` : ''}
                {parsedError.path ? ` · ${parsedError.path}` : ''}
              </p>
              <p className="text-rose-800">{parsedError.summary}</p>
            </div>
          </div>
          {parsedError.quotaExceeded && (
            <a
              href={FIREBASE_CONSOLE_UPGRADE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold shrink-0"
            >
              <span>Open Firebase Console</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      {/* LIVE DUMMY DATA LOADING PROGRESS PANEL */}
      {(isSeeding || seedProgress.length > 0) && (
        <div className="bg-white border border-[#D8DDE6] rounded-lg shadow-xs p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isSeeding ? (
                <Loader2 className="w-4 h-4 text-[#1E5BC6] animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              )}
              <h2 className="text-sm font-bold text-slate-900">
                {isSeeding
                  ? 'Writing Dummy Dataset to Cloud Firestore...'
                  : 'Firestore Dummy Data Load Complete'}
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-600">
              <span>
                {seedCompletedSteps}/{seedProgress.length} collections ({seedProgressPct}%)
              </span>
              <span className="font-bold text-[#1E5BC6]">
                {seedTotalWrittenSoFar} docs written
              </span>
              {lastSeedSummary && !isSeeding && lastSeedSummary.totalSkipped > 0 && (
                <span className="text-slate-500">
                  {lastSeedSummary.totalSkipped} existing preserved
                </span>
              )}
            </div>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                isSeeding ? 'bg-[#1E5BC6]' : 'bg-emerald-600'
              }`}
              style={{ width: `${seedProgressPct}%` }}
            />
          </div>

          {/* Per-Collection Live Progress Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {seedProgress.map(step => {
              const isSelected = step.collectionName === selectedCollection;
              return (
                <button
                  key={step.collectionName}
                  type="button"
                  onClick={() => {
                    setSelectedCollection(step.collectionName);
                    setDetailTab('data');
                  }}
                  className={`text-left p-2.5 rounded border text-xs transition-colors flex items-center justify-between gap-2 ${
                    step.status === 'writing'
                      ? 'bg-blue-50 border-[#1E5BC6]'
                      : step.status === 'error'
                      ? 'bg-rose-50 border-rose-300'
                      : step.status === 'done'
                      ? 'bg-emerald-50/60 border-emerald-200 hover:border-emerald-400'
                      : isSelected
                      ? 'bg-slate-50 border-[#1E5BC6]'
                      : 'bg-slate-50/60 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 truncate">{step.label}</p>
                    <p className="text-[11px] font-mono text-slate-500 truncate">
                      {step.collectionName}
                    </p>
                  </div>
                  <div className="shrink-0 text-right font-mono tabular-nums">
                    {step.status === 'writing' && (
                      <Loader2 className="w-3.5 h-3.5 text-[#1E5BC6] animate-spin ml-auto" />
                    )}
                    {step.status === 'done' && (
                      <div className="text-emerald-700 font-bold text-[11px]">
                        +{step.writtenCount}
                        {step.durationMs ? (
                          <span className="block text-[10px] font-normal text-slate-500">
                            {step.durationMs}ms
                          </span>
                        ) : null}
                      </div>
                    )}
                    {step.status === 'skipped' && (
                      <span className="text-[10px] font-semibold text-slate-500">
                        {step.skippedCount} kept
                      </span>
                    )}
                    {step.status === 'pending' && (
                      <span className="text-[10px] text-slate-400">{step.totalInBatch} queued</span>
                    )}
                    {step.status === 'error' && (
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 ml-auto" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* MASTER-DETAIL SCHEMA & LIVE DATA WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT COLLECTION DIRECTORY */}
        <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-[#D8DDE6] rounded-lg shadow-xs overflow-hidden">
          <div className="p-3 border-b border-slate-200 bg-slate-50 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#1E5BC6]" />
                <span>Collections ({FIRESTORE_SCHEMA_CATALOG.length})</span>
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {firebaseUser ? 'Live' : 'Blueprint'}
              </span>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={collectionSearch}
                onChange={e => setCollectionSearch(e.target.value)}
                placeholder="Filter collections..."
                aria-label="Filter Firestore collections"
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-[#1E5BC6]/30 focus:border-[#1E5BC6]"
              />
            </div>
          </div>

          <div className="max-h-[640px] overflow-y-auto divide-y divide-slate-100">
            {filteredCatalogByGroup.map(({ group, items }) => (
              <div key={group} className="py-2">
                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {group}
                </div>
                <div className="mt-0.5 space-y-0.5 px-1.5">
                  {items.map(item => {
                    const isSelected = item.collectionName === selectedCollection;
                    const liveCount = firestoreSnapshots[item.collectionName]?.count;
                    const seedCount = (dummyDatasetPreview[item.collectionName] || []).length;

                    return (
                      <button
                        key={item.collectionName}
                        type="button"
                        onClick={() => {
                          setSelectedCollection(item.collectionName);
                          setExpandedDocId(null);
                          setDocSearch('');
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded text-xs flex items-center justify-between gap-2 transition-colors ${
                          isSelected
                            ? 'bg-[#1E5BC6] text-white'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{item.label}</p>
                          <p
                            className={`text-[11px] font-mono truncate ${
                              isSelected ? 'text-blue-100' : 'text-slate-500'
                            }`}
                          >
                            {item.collectionName}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded shrink-0 ${
                            isSelected
                              ? 'bg-white/20 text-white'
                              : liveCount !== undefined && liveCount > 0
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                          title={
                            firebaseUser || hasLiveOrSandboxData
                              ? `${liveCount ?? 0} loaded doc(s)`
                              : `${seedCount} dummy doc(s) ready to load`
                          }
                        >
                          {firebaseUser || hasLiveOrSandboxData ? liveCount ?? 0 : seedCount}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* RIGHT DETAIL PANE: SCHEMA BLUEPRINT & LIVE DOCUMENTS */}
        <section className="lg:col-span-8 xl:col-span-9 bg-white border border-[#D8DDE6] rounded-lg shadow-xs overflow-hidden">
          {/* Selected Collection Header */}
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900">{selectedEntry.label}</h2>
                  <code className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-[#0B2545] border border-slate-200">
                    {selectedEntry.firestorePath}
                  </code>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-[#1E5BC6]">
                    {selectedEntry.group}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{selectedEntry.description}</p>
              </div>

              {/* Sub-tab Switcher */}
              <div
                role="tablist"
                aria-label="Collection Inspector Mode"
                className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'schema'}
                  onClick={() => setDetailTab('schema')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold transition-colors ${
                    detailTab === 'schema'
                      ? 'bg-[#1E5BC6] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Schema Blueprint ({selectedEntry.fields.length})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'data'}
                  onClick={() => setDetailTab('data')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold transition-colors ${
                    detailTab === 'data'
                      ? 'bg-[#1E5BC6] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>
                    Live Firestore Data ({firebaseUser || hasLiveOrSandboxData ? liveDocs.length : 0})
                  </span>
                </button>
              </div>
            </div>

            {/* Security Rule Summary Strip */}
            <div className="flex items-center gap-2 text-xs bg-slate-50 border border-slate-200 rounded px-3 py-2 text-slate-700">
              <ShieldCheck className="w-4 h-4 text-[#00A38C] shrink-0" />
              <span className="font-semibold text-slate-900">Firestore Rules:</span>
              <span>{selectedEntry.securitySummary}</span>
            </div>
          </div>

          {/* TAB 1: SCHEMA BLUEPRINT TABLE */}
          {detailTab === 'schema' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="px-4 py-2.5 font-bold">Field Name</th>
                    <th className="px-4 py-2.5 font-bold">Type</th>
                    <th className="px-4 py-2.5 font-bold">Required</th>
                    <th className="px-4 py-2.5 font-bold">Validation, Constraints &amp; Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedEntry.fields.map(field => {
                    const isAuditField =
                      field.name === 'firebaseOwnerUid' ||
                      field.name === 'createdAt' ||
                      field.name === 'updatedAt';
                    const constraints: string[] = [];
                    if (field.minLength !== undefined) constraints.push(`minLen: ${field.minLength}`);
                    if (field.maxLength !== undefined) constraints.push(`maxLen: ${field.maxLength}`);
                    if (field.format) constraints.push(`format: ${field.format}`);
                    if (field.pattern) constraints.push(`regex: ${field.pattern}`);
                    if (field.enumValues && field.enumValues.length > 0) {
                      constraints.push(`enum: ${field.enumValues.join(' | ')}`);
                    }
                    if (field.name === 'firebaseOwnerUid' || field.name === 'createdAt') {
                      constraints.push('immutable on update');
                    }

                    return (
                      <tr key={field.name} className="hover:bg-slate-50/80">
                        <td className="px-4 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            {isAuditField && <Lock className="w-3 h-3 text-slate-400" />}
                            <span>{field.name}</span>
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[#1E5BC6] whitespace-nowrap">
                          {field.type}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {field.required ? (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold text-[10px] uppercase">
                              Required
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">Optional</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 text-[11px] break-words">
                          {constraints.length > 0 && (
                            <span className="font-mono text-slate-700">
                              {constraints.join(' · ')}
                            </span>
                          )}
                          {field.description && (
                            <p className="text-slate-500 mt-0.5 font-sans">{field.description}</p>
                          )}
                          {constraints.length === 0 && !field.description && (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* TAB 2: LIVE FIRESTORE DATA VIEWER */
            <div className="p-4 space-y-3">
              {!firebaseUser && !hasLiveOrSandboxData ? (
                <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center space-y-4 bg-slate-50/50">
                  <div className="w-11 h-11 rounded-full bg-blue-50 border border-blue-200 text-[#1E5BC6] flex items-center justify-center mx-auto">
                    <Database className="w-5 h-5" />
                  </div>
                  <div className="max-w-md mx-auto space-y-1">
                    <h3 className="text-sm font-bold text-slate-900">
                      Sign In Required to Read Live Firestore Data
                    </h3>
                    <p className="text-xs text-slate-600">
                      Hardened <span className="font-mono">firestore.rules</span> require an active
                      staff session before reading or writing documents in{' '}
                      <span className="font-mono font-semibold">{selectedEntry.collectionName}</span>.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowSeedPreview(prev => !prev)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold"
                    >
                      {showSeedPreview ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                      <span>
                        Preview {(dummyDatasetPreview[selectedCollection] || []).length} Sample Docs Ready
                      </span>
                    </button>
                  </div>

                  {showSeedPreview && (
                    <div className="text-left mt-3 border border-slate-200 rounded bg-white overflow-hidden">
                      <div className="px-3 py-2 bg-slate-100 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                        Prepared Dummy Payload for {selectedCollection} (Not yet written)
                      </div>
                      <pre className="p-3 text-[11px] font-mono text-slate-800 whitespace-pre-wrap break-words overflow-x-auto max-h-72">
                        {JSON.stringify(
                          (dummyDatasetPreview[selectedCollection] || []).slice(0, 3),
                          null,
                          2
                        )}
                      </pre>
                    </div>
                  )}
                </div>
              ) : firestoreLoading && liveDocs.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
                  <Loader2 className="w-5 h-5 text-[#1E5BC6] animate-spin" />
                  <span>Fetching live documents from {selectedCollection}...</span>
                </div>
              ) : liveDocs.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-lg p-8 text-center space-y-3 bg-slate-50/50">
                  <Database className="w-8 h-8 text-slate-400 mx-auto" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-800">
                      No Documents Yet in {selectedCollection}
                    </h3>
                    <p className="text-xs text-slate-600">
                      Click below to load {(dummyDatasetPreview[selectedCollection] || []).length}{' '}
                      dummy record(s) into this collection (along with all 20 SV CRM collections).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadDummyDataToCloud(false)}
                    disabled={isSeeding}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded bg-[#1E5BC6] hover:bg-[#1849a3] text-white text-xs font-bold shadow-xs"
                  >
                    <UploadCloud className="w-4 h-4" />
                    <span>Load Dummy Data into Firestore</span>
                  </button>
                </div>
              ) : (
                <>
                  {/* Filter & Fetched Timestamp Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative w-full sm:w-72">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={docSearch}
                        onChange={e => setDocSearch(e.target.value)}
                        placeholder={`Search ${liveDocs.length} live documents...`}
                        aria-label="Search live Firestore documents"
                        className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-[#1E5BC6]/30 focus:border-[#1E5BC6]"
                      />
                    </div>
                    {selectedSnapshot?.fetchedAt && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-mono">
                        <Clock className="w-3 h-3" />
                        <span>
                          Synced {selectedSnapshot.fetchedAt.replace('T', ' ').slice(11, 19)} UTC
                        </span>
                      </span>
                    )}
                  </div>

                  {/* Live Documents Table + Expandable JSON Inspector */}
                  <div className="overflow-x-auto border border-slate-200 rounded-md">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <th className="px-3 py-2 font-bold w-10">JSON</th>
                          {previewCols.map(col => (
                            <th key={col} className="px-3 py-2 font-bold font-mono text-[11px]">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredLiveDocs.map(docItem => {
                          const docId = String(docItem.id || '');
                          const isExpanded = expandedDocId === docId;
                          return (
                            <React.Fragment key={docId}>
                              <tr className="hover:bg-blue-50/40">
                                <td className="px-3 py-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedDocId(isExpanded ? null : docId)
                                    }
                                    aria-label={
                                      isExpanded
                                        ? `Collapse JSON for ${docId}`
                                        : `Inspect JSON for ${docId}`
                                    }
                                    className="p-1 rounded hover:bg-slate-200/70 text-slate-600"
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="w-3.5 h-3.5" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </td>
                                {previewCols.map(col => (
                                  <td
                                    key={col}
                                    className={`px-3 py-2 ${
                                      col === 'id'
                                        ? 'font-mono font-bold text-[#1E5BC6] whitespace-nowrap'
                                        : 'text-slate-700'
                                    }`}
                                  >
                                    {formatCellValue(docItem[col])}
                                  </td>
                                ))}
                              </tr>
                              {isExpanded && (
                                <tr className="bg-slate-900 text-slate-100">
                                  <td colSpan={previewCols.length + 1} className="p-3">
                                    <pre className="text-[11px] font-mono overflow-x-auto max-h-72 leading-relaxed">
                                      {JSON.stringify(docItem, null, 2)}
                                    </pre>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
