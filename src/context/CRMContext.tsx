/**
 * SV CRM - React Context & State Provider
 * Manages Firebase Email/Password Authentication, Cloud Firestore Hydration & Write-Through Sync,
 * Real Staff Provisioning, Active App Mode, Toasts, and Excel Exports.
 */

import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { User, CRMAppMode, Notification } from '../types/crm';
import { repository } from '../data/dataLayer';
import {
  computeSalesforceUserFields,
  generateTemporaryPassword,
} from '../metadata/userManagement';
import { getUserCapabilities, UserCapabilities } from '../metadata/accessControl';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  FIREBASE_CONFIG,
  provisionStaffEmailPasswordAccount,
  registerFirstRunSuperAdmin,
  sendStaffPasswordResetEmail,
  signInAnonymouslyForTesting,
  signInWithEmailPassword,
  signOutFirebase,
  testConnection,
} from '../firebase/firebase';
import {
  bootstrapCleanSuperAdminWorkspace,
  buildDummyDatasetByCollection,
  deleteDocumentFromFirestore,
  fetchAllFirestoreCollections,
  fetchMyAuthDirectoryEntry,
  fetchSeedStatusMeta,
  FirestoreCollectionSnapshot,
  loadDummyDataToFirestore,
  SeedRunSummary,
  SeedStatusMeta,
  SeedStepProgress,
  subscribeToLiveClaimPoolLeads,
  updateOwnUserLoginMetadata,
  upsertAuthDirectoryEntry,
  upsertDocumentToFirestore,
} from '../firebase/crmFirestore';
import {
  FIRESTORE_COLLECTIONS_ORDER,
  FIRESTORE_SCHEMA_CATALOG,
  FirestoreCollectionName,
} from '../firebase/crmSerializers';
import {
  acknowledgeWhatsAppEvents,
  fetchPendingWhatsAppEvents,
} from '../services/whatsappApiClient';
import {
  sendStaffWelcomeEmailWorkflow,
  StaffWelcomeEmailResult,
} from '../services/staffEmailWorkflow';
import { StaffOnboardingMode } from '../utils/staffWelcomeEmail';
import {
  mapFirebaseAuthError,
  normalizeEmail,
  resolveAuthenticatedCrmUser,
} from '../utils/authPolicy';
import { exportFullCrmToExcel } from '../utils/excelExport';
import {
  ACTIVE_TEST_USER_STORAGE_KEY,
  AUTH_BYPASS_FOR_TESTING,
  getSelectableRoleUsers,
  resolveInitialRoleUser,
  resolveRoleUserSwitch,
} from '../utils/roleSwitcherPolicy';

export { AUTH_BYPASS_FOR_TESTING };

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message?: string;
}

export type AuthStatus = 'checking' | 'unauthenticated' | 'hydrating' | 'authenticated';

export interface FirstRunAdminSetupPayload {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  instituteName: string;
}

interface CRMContextType {
  authStatus: AuthStatus;
  isAuthBypassed: boolean;
  authErrorMessage: string | null;
  clearAuthError: () => void;
  currentUser: User;
  availableRoleUsers: User[];
  switchActiveRoleUser: (userId: string) => void;
  capabilities: UserCapabilities;
  setCurrentUser: (user: User) => void;
  currentAppMode: CRMAppMode;
  setCurrentAppMode: (mode: CRMAppMode) => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  toasts: ToastMessage[];
  showToast: (title: string, message?: string, type?: ToastMessage['type']) => void;
  removeToast: (id: string) => void;
  dataTick: number;
  refreshData: () => void;
  resetDemoData: () => void;
  unreadNotifications: Notification[];
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  // Firebase Email/Password Auth & Cloud Firestore Sync
  firebaseUser: FirebaseUser | null;
  firebaseAuthReady: boolean;
  firestoreSnapshots: Partial<Record<FirestoreCollectionName, FirestoreCollectionSnapshot>>;
  firestoreLoading: boolean;
  firestoreError: string | null;
  seedMeta: SeedStatusMeta | null;
  seedProgress: SeedStepProgress[];
  lastSeedSummary: SeedRunSummary | null;
  isSeeding: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  setupFirstRunSuperAdmin: (payload: FirstRunAdminSetupPayload) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  signOutFirebaseUser: () => Promise<void>;
  provisionAndCreateStaffUser: (
    userData: Partial<User> & Record<string, any>,
    options?:
      | string
      | {
          temporaryPassword?: string;
          onboardingMode?: StaffOnboardingMode;
        }
  ) => Promise<{
    user: User;
    firebaseUid: string;
    onboardingMode: StaffOnboardingMode;
    passwordSetupEmailSent: boolean;
    passwordSetupError?: string;
    welcomeEmail: StaffWelcomeEmailResult;
  }>;
  syncStaffUserDirectoryEntry: (user: User) => Promise<void>;
  deleteStaffUser: (user: User) => Promise<void>;
  removePendingVerificationUsers: () => Promise<number>;
  exportFullCrmWorkbook: () => void;
  refreshFirestoreData: (targetUser?: FirebaseUser | null) => Promise<void>;
  loadDummyDataToCloud: (overwriteExisting?: boolean) => Promise<SeedRunSummary | null>;
  connectAnonymousSync: () => Promise<boolean>;
  syncWhatsAppServerEvents: (manual?: boolean) => Promise<{ processed: number; lastLeadId?: string }>;
}

const CRMContext = createContext<CRMContextType | undefined>(undefined);

const ANONYMOUS_PLACEHOLDER_USER: User = computeSalesforceUserFields({
  id: 'unauthenticated',
  FirstName: 'Guest',
  LastName: 'User',
  Email: '',
  Phone: '',
  UserRoleName: 'Counsellor',
  ProfileName: 'Standard Counsellor',
  IsActive: false,
  avatar: '',
  LastLoginDate: 'Never',
});

function buildDefaultAvatar(name: string): string {
  const encoded = encodeURIComponent(name.trim() || 'SV');
  return `https://ui-avatars.com/api/?name=${encoded}&background=0B2545&color=FFFFFF&bold=true`;
}

function buildSuperAdminRecord(params: {
  uid: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
}): User {
  const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
  const fullName = `${params.firstName.trim()} ${params.lastName.trim()}`.trim();
  return computeSalesforceUserFields(
    {
      id: `usr-admin-${params.uid.slice(0, 8)}`,
      firebaseUid: params.uid,
      FirstName: params.firstName.trim(),
      LastName: params.lastName.trim(),
      Email: normalizeEmail(params.email),
      Username: normalizeEmail(params.email),
      Phone: params.phone?.trim() || '',
      Title: 'Managing Director & Super Admin',
      Department: 'Management',
      UserRoleName: 'Super Admin',
      ProfileName: 'System Administrator',
      IsActive: true,
      IsFrozen: false,
      PasswordResetRequired: false,
      avatar: buildDefaultAvatar(fullName),
      LastLoginDate: nowStr,
      createdDate: nowStr,
      lastModifiedDate: nowStr,
    },
    [],
    repository.getRoles(),
    repository.getProfiles()
  );
}

function resolveInitialTestUser(): User {
  const storedId =
    typeof localStorage !== 'undefined' ? localStorage.getItem(ACTIVE_TEST_USER_STORAGE_KEY) : null;
  return resolveInitialRoleUser(repository.getUsers(), storedId, ANONYMOUS_PLACEHOLDER_USER);
}

export const CRMProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authStatus, setAuthStatus] = useState<AuthStatus>(() =>
    AUTH_BYPASS_FOR_TESTING ? 'authenticated' : 'checking'
  );
  const [authErrorMessage, setAuthErrorMessage] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<User>(() =>
    AUTH_BYPASS_FOR_TESTING ? resolveInitialTestUser() : ANONYMOUS_PLACEHOLDER_USER
  );
  const [currentAppMode, setCurrentAppMode] = useState<CRMAppMode>('Sales');
  const [activeTab, setActiveTab] = useState<string>('Home');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [dataTick, setDataTick] = useState<number>(0);
  const [unreadNotifications, setUnreadNotifications] = useState<Notification[]>([]);

  // Firebase Auth & Firestore Live State
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState<boolean>(false);
  const [firestoreSnapshots, setFirestoreSnapshots] = useState<
    Partial<Record<FirestoreCollectionName, FirestoreCollectionSnapshot>>
  >({});
  const [firestoreLoading, setFirestoreLoading] = useState<boolean>(false);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [seedMeta, setSeedMeta] = useState<SeedStatusMeta | null>(null);
  const [seedProgress, setSeedProgress] = useState<SeedStepProgress[]>([]);
  const [lastSeedSummary, setLastSeedSummary] = useState<SeedRunSummary | null>(null);
  const [isSeeding, setIsSeeding] = useState<boolean>(false);

  const currentUserIdRef = useRef<string>(currentUser.id);
  currentUserIdRef.current = currentUser.id;
  const currentUserRef = useRef<User>(currentUser);
  currentUserRef.current = currentUser;
  const waSyncInFlightRef = useRef<boolean>(false);
  const setupInFlightRef = useRef<boolean>(false);

  const capabilities = useMemo(
    () => getUserCapabilities(currentUser, repository.getProfiles(), repository.getPermissionSets()),
    [currentUser, dataTick]
  );

  const clearAuthError = useCallback(() => {
    setAuthErrorMessage(null);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const showToast = useCallback(
    (title: string, message?: string, type: ToastMessage['type'] = 'success') => {
      const newToast: ToastMessage = {
        id: 'toast-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        type,
        title,
        message,
      };
      setToasts(prev => [...prev, newToast]);

      setTimeout(() => {
        removeToast(newToast.id);
      }, 4500);
    },
    [removeToast]
  );

  const refreshData = useCallback(() => {
    const latestCurrent = repository.getUserById(currentUserIdRef.current);
    if (latestCurrent) {
      setCurrentUser(latestCurrent);
    }
    setDataTick(prev => prev + 1);
  }, []);

  const attachWriteThroughSink = useCallback((fbUser: FirebaseUser) => {
    repository.setFirestoreSyncSink((colName, record) => {
      void upsertDocumentToFirestore(colName as FirestoreCollectionName, record, fbUser).catch(err => {
        const msg = err instanceof Error ? err.message : String(err);
        setFirestoreError(msg);
      });
    });
  }, []);

  const refreshFirestoreData = useCallback(
    async (targetUser?: FirebaseUser | null, replaceMissingWithEmpty = false) => {
      const activeFirebaseUser = targetUser !== undefined ? targetUser : firebaseUser;
      if (!activeFirebaseUser) return;

      setFirestoreLoading(true);
      setFirestoreError(null);
      try {
        const [meta, allSnaps] = await Promise.all([
          fetchSeedStatusMeta(activeFirebaseUser),
          fetchAllFirestoreCollections(activeFirebaseUser, snap => {
            setFirestoreSnapshots(prev => ({ ...prev, [snap.collectionName]: snap }));
          }),
        ]);
        setSeedMeta(meta);
        setFirestoreSnapshots(allSnaps);

        const hydratedPayload: Partial<Record<string, Record<string, any>[]>> = {};
        for (const [colName, snap] of Object.entries(allSnaps)) {
          if (snap) {
            hydratedPayload[colName] = snap.docs;
          }
        }
        repository.hydrateFromFirestore(hydratedPayload, { replaceMissingWithEmpty });
        refreshData();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setFirestoreError(msg);
        throw err;
      } finally {
        setFirestoreLoading(false);
      }
    },
    [firebaseUser, refreshData]
  );

  // Single source of truth: Firebase Auth state listener gates all workspace access & Firestore reads.
  // When AUTH_BYPASS_FOR_TESTING is true, unauthenticated browsers automatically acquire a real
  // Firebase Anonymous Auth UID so testers share live Cloud Firestore data while keeping rules authenticated.
  useEffect(() => {
    let activeSessionToken = 0;

    const unsubscribeAuth = onAuthStateChanged(auth, async fbUser => {
      const sessionToken = ++activeSessionToken;
      setFirebaseUser(fbUser);
      setFirebaseAuthReady(true);

      if (!fbUser) {
        repository.setFirestoreSyncSink(undefined);
        if (AUTH_BYPASS_FOR_TESTING) {
          setCurrentUser(prev =>
            prev.id !== 'unauthenticated' ? prev : resolveInitialTestUser()
          );
          setFirestoreError(null);
          setAuthStatus('authenticated');
          return;
        }
        repository.clearWorkspaceForSignOut();
        setCurrentUser(ANONYMOUS_PLACEHOLDER_USER);
        setFirestoreSnapshots({});
        setSeedMeta(null);
        setFirestoreError(null);
        setAuthStatus('unauthenticated');
        return;
      }

      // First-run Super Admin setup writes workspace docs and transitions authStatus itself
      if (setupInFlightRef.current) {
        return;
      }

      // Authenticated connectivity check once a valid Firebase Auth UID is active
      void testConnection();

      // Anonymous testing session: hydrate shared Cloud Firestore records cleanly while keeping Role Switcher active
      if (fbUser.isAnonymous && AUTH_BYPASS_FOR_TESTING) {
        setFirestoreLoading(true);
        setFirestoreError(null);
        try {
          const [meta, allSnaps] = await Promise.all([
            fetchSeedStatusMeta(fbUser),
            fetchAllFirestoreCollections(fbUser, snap => {
              if (sessionToken === activeSessionToken) {
                setFirestoreSnapshots(prev => ({ ...prev, [snap.collectionName]: snap }));
              }
            }),
          ]);
          if (sessionToken !== activeSessionToken) return;
          setSeedMeta(meta);
          setFirestoreSnapshots(allSnaps);

          const hydratedPayload: Partial<Record<string, Record<string, any>[]>> = {};
          for (const [colName, snap] of Object.entries(allSnaps)) {
            if (snap && snap.docs.length > 0) {
              hydratedPayload[colName] = snap.docs;
            }
          }
          if (Object.keys(hydratedPayload).length > 0) {
            repository.hydrateFromFirestore(hydratedPayload, { replaceMissingWithEmpty: false });
          }
          attachWriteThroughSink(fbUser);
          setCurrentUser(prev =>
            prev.id !== 'unauthenticated' ? prev : resolveInitialTestUser()
          );
          setAuthErrorMessage(null);
          setAuthStatus('authenticated');
          setDataTick(prev => prev + 1);
        } catch (err) {
          if (sessionToken !== activeSessionToken) return;
          const msg = err instanceof Error ? err.message : String(err);
          setFirestoreError(msg);
          setCurrentUser(prev =>
            prev.id !== 'unauthenticated' ? prev : resolveInitialTestUser()
          );
          setAuthStatus('authenticated');
        } finally {
          if (sessionToken === activeSessionToken) {
            setFirestoreLoading(false);
          }
        }
        return;
      }

      if (AUTH_BYPASS_FOR_TESTING && !fbUser.isAnonymous) {
        repository.setFirestoreSyncSink(undefined);
        setFirebaseUser(null);
        setCurrentUser(prev =>
          prev.id !== 'unauthenticated' ? prev : resolveInitialTestUser()
        );
        setFirestoreError(null);
        setAuthErrorMessage(null);
        setAuthStatus('authenticated');
        return;
      }

      setAuthStatus('hydrating');
      setFirestoreLoading(true);
      setFirestoreError(null);

      try {
        const directoryEntry = await fetchMyAuthDirectoryEntry(fbUser);

        // Quick pre-check: if directory entry exists and is frozen or inactive, block immediately
        if (directoryEntry && (!directoryEntry.isActive || directoryEntry.isFrozen)) {
          const reason = !directoryEntry.isActive
            ? 'Your staff account has been deactivated by an Administrator.'
            : 'Your staff account is currently frozen by an Administrator.';
          if (sessionToken !== activeSessionToken) return;
          setAuthErrorMessage(reason);
          repository.setFirestoreSyncSink(undefined);
          await signOutFirebase();
          return;
        }

        // Fetch Firestore collections for this signed-in staff user
        let allSnaps: Record<FirestoreCollectionName, FirestoreCollectionSnapshot> | null = null;
        let meta: SeedStatusMeta | null = null;

        try {
          const [loadedMeta, loadedSnaps] = await Promise.all([
            fetchSeedStatusMeta(fbUser),
            fetchAllFirestoreCollections(fbUser, snap => {
              if (sessionToken === activeSessionToken) {
                setFirestoreSnapshots(prev => ({ ...prev, [snap.collectionName]: snap }));
              }
            }),
          ]);
          meta = loadedMeta;
          allSnaps = loadedSnaps;
        } catch (readErr) {
          // If the root admin signed in before the workspace was bootstrapped, allow auto-bootstrap below
          const isRootAdmin = normalizeEmail(fbUser.email || '') === normalizeEmail(BOOTSTRAPPED_ADMIN_EMAIL);
          if (!isRootAdmin) {
            throw readErr;
          }
        }

        if (sessionToken !== activeSessionToken) return;

        const crmUsersList: User[] = (allSnaps?.crm_users?.docs || []).map(raw =>
          computeSalesforceUserFields(raw as any, (allSnaps?.crm_users?.docs || []) as any)
        );

        const resolution = resolveAuthenticatedCrmUser(
          { uid: fbUser.uid, email: fbUser.email },
          crmUsersList,
          directoryEntry,
          BOOTSTRAPPED_ADMIN_EMAIL
        );

        if (resolution.status === 'needs_admin_bootstrap') {
          const displayParts = (fbUser.displayName || 'Workspace Admin').trim().split(/\s+/);
          const firstName = displayParts[0] || 'Workspace';
          const lastName = displayParts.slice(1).join(' ') || 'Admin';
          const adminUser = buildSuperAdminRecord({
            uid: fbUser.uid,
            firstName,
            lastName,
            email: fbUser.email || BOOTSTRAPPED_ADMIN_EMAIL,
          });
          await bootstrapCleanSuperAdminWorkspace(adminUser, fbUser);
          if (sessionToken !== activeSessionToken) return;

          repository.initializeCleanWorkspace(adminUser);
          attachWriteThroughSink(fbUser);
          setCurrentUser(adminUser);
          setActiveTab('Home');
          setCurrentAppMode('Sales');
          setAuthErrorMessage(null);
          setAuthStatus('authenticated');
          void refreshFirestoreData(fbUser, true).catch(() => {});
          return;
        }

        if (resolution.status !== 'ok') {
          setAuthErrorMessage(
            resolution.reason || 'Your account does not have active access to this CRM workspace.'
          );
          repository.setFirestoreSyncSink(undefined);
          await signOutFirebase();
          return;
        }

        const hydratedPayload: Partial<Record<string, Record<string, any>[]>> = {};
        if (allSnaps) {
          for (const [colName, snap] of Object.entries(allSnaps)) {
            if (snap) hydratedPayload[colName] = snap.docs;
          }
          setFirestoreSnapshots(allSnaps);
        }
        setSeedMeta(meta);

        repository.hydrateFromFirestore(hydratedPayload, { replaceMissingWithEmpty: true });
        attachWriteThroughSink(fbUser);

        // If the matched user wasn't linked to firebaseUid yet (or still had legacy PasswordResetRequired), normalize it cleanly
        let resolvedUser = repository.getUserById(resolution.user.id) || resolution.user;
        if (!resolvedUser.firebaseUid) {
          resolvedUser = {
            ...resolvedUser,
            firebaseUid: fbUser.uid,
            PasswordResetRequired: false,
          };
          await upsertDocumentToFirestore('crm_users', resolvedUser, fbUser).catch(() => {});
          repository.completeOwnPasswordReset(resolvedUser.id);
        } else if (resolvedUser.PasswordResetRequired) {
          resolvedUser = {
            ...resolvedUser,
            PasswordResetRequired: false,
          };
          repository.completeOwnPasswordReset(resolvedUser.id);
        }

        if (!directoryEntry) {
          await upsertAuthDirectoryEntry(
            {
              id: fbUser.uid,
              crmUserId: resolvedUser.id,
              email: normalizeEmail(resolvedUser.Email || fbUser.email || ''),
              role: resolvedUser.UserRoleName || resolvedUser.role || 'Counsellor',
              isActive: resolvedUser.IsActive !== false,
              isFrozen: Boolean(resolvedUser.IsFrozen),
            },
            fbUser
          ).catch(() => {
            // Non-admin users cannot self-create directory entries if missing; rules already checked
          });
        }

        const finalUser =
          repository.recordUserLogin(resolvedUser.id, { skipFirestoreSync: true }) || resolvedUser;
        void updateOwnUserLoginMetadata(
          finalUser.id,
          finalUser.LastLoginDate || new Date().toISOString().replace('T', ' ').substring(0, 19)
        ).catch(() => {});

        // Automatically clean up any legacy users stuck in pending verification / reset-pending status
        const actorCaps = getUserCapabilities(
          finalUser,
          repository.getProfiles(),
          repository.getPermissionSets()
        );
        if (actorCaps.canManageUsers) {
          const removedPending = repository.purgePendingVerificationUsers(finalUser);
          if (removedPending.length > 0) {
            await Promise.all(
              removedPending.flatMap(pendingUser => {
                const ops: Promise<void>[] = [
                  deleteDocumentFromFirestore('crm_users', pendingUser.id).catch(() => {}),
                ];
                if (pendingUser.firebaseUid) {
                  ops.push(
                    deleteDocumentFromFirestore('crm_auth_directory', pendingUser.firebaseUid).catch(
                      () => {}
                    )
                  );
                }
                return ops;
              })
            );
            showToast(
              'Pending Users Removed',
              `Removed ${removedPending.length} pending verification user(s) from the directory.`,
              'info'
            );
          }
        }

        if (sessionToken !== activeSessionToken) return;
        setCurrentUser(finalUser);
        setAuthErrorMessage(null);
        setAuthStatus('authenticated');
        setDataTick(prev => prev + 1);
      } catch (err) {
        if (sessionToken !== activeSessionToken) return;
        const mapped = mapFirebaseAuthError(err, FIREBASE_CONFIG.projectId);
        setAuthErrorMessage(mapped.message);
        repository.setFirestoreSyncSink(undefined);
        await signOutFirebase().catch(() => {});
      } finally {
        if (sessionToken === activeSessionToken) {
          setFirestoreLoading(false);
        }
      }
    });

    return () => {
      activeSessionToken += 1;
      unsubscribeAuth();
    };
  }, [attachWriteThroughSink, refreshFirestoreData]);

  // Live bounded Claim Pool listener — active for both real staff sessions and Anonymous Auth testers
  useEffect(() => {
    if (authStatus !== 'authenticated' || !firebaseUser) {
      return;
    }

    let cancelled = false;

    const unsubscribeLeads = subscribeToLiveClaimPoolLeads(
      firebaseUser,
      leads => {
        if (cancelled) return;
        setFirestoreSnapshots(prev => ({
          ...prev,
          crm_leads: {
            collectionName: 'crm_leads',
            count: leads.length,
            docs: leads,
            fetchedAt: new Date().toISOString(),
          },
        }));
        repository.applyLiveLeadsFromFirestore(leads);
        setDataTick(prev => prev + 1);
      },
      err => {
        if (!cancelled) {
          setFirestoreError(err.message);
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribeLeads();
    };
  }, [authStatus, firebaseUser]);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<void> => {
    setAuthErrorMessage(null);
    setFirestoreError(null);
    await signInWithEmailPassword(email, password);
  }, []);

  const setupFirstRunSuperAdmin = useCallback(
    async (payload: FirstRunAdminSetupPayload): Promise<void> => {
      setAuthErrorMessage(null);
      setFirestoreError(null);
      setupInFlightRef.current = true;
      let createdFbUser: FirebaseUser | null = null;
      try {
        const fullName = `${payload.firstName.trim()} ${payload.lastName.trim()}`.trim();
        const fbUser = await registerFirstRunSuperAdmin(
          payload.email,
          payload.password,
          fullName
        );
        createdFbUser = fbUser;

        const adminUser = buildSuperAdminRecord({
          uid: fbUser.uid,
          firstName: payload.firstName,
          lastName: payload.lastName,
          email: payload.email,
          phone: payload.phone,
        });

        await bootstrapCleanSuperAdminWorkspace(adminUser, fbUser, payload.instituteName);

        repository.initializeCleanWorkspace(adminUser, payload.instituteName);
        attachWriteThroughSink(fbUser);
        setFirebaseUser(fbUser);
        setCurrentUser(adminUser);
        setActiveTab('Home');
        setCurrentAppMode('Sales');
        setAuthStatus('authenticated');
        setDataTick(prev => prev + 1);

        showToast(
          'Super Admin Workspace Ready',
          `Signed in as ${adminUser.Name} (${adminUser.Email}). Add your team in User Management.`,
          'success'
        );

        void refreshFirestoreData(fbUser, true).catch(() => {});
      } catch (err) {
        // If Firebase Auth account creation succeeded but Firestore bootstrap was rejected (e.g. workspace already initialized),
        // clean up the orphan Auth account so it does not remain stuck in Firebase Auth.
        if (createdFbUser) {
          await createdFbUser.delete().catch(() => {});
        }
        if (auth.currentUser) {
          await signOutFirebase().catch(() => {});
        }
        throw err;
      } finally {
        setupInFlightRef.current = false;
      }
    },
    [attachWriteThroughSink, refreshFirestoreData, showToast]
  );

  const sendPasswordReset = useCallback(async (email: string): Promise<void> => {
    if (AUTH_BYPASS_FOR_TESTING && (!firebaseUser || firebaseUser.isAnonymous)) {
      return;
    }
    await sendStaffPasswordResetEmail(email);
  }, [firebaseUser]);

  const signOutUser = useCallback(async () => {
    try {
      if (AUTH_BYPASS_FOR_TESTING) {
        const superAdmin =
          repository.getUsers().find(u => (u.UserRoleName || u.role) === 'Super Admin' && u.IsActive !== false) ||
          resolveInitialTestUser();
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(ACTIVE_TEST_USER_STORAGE_KEY, superAdmin.id);
        }
        setCurrentUser(superAdmin);
        setActiveTab('Home');
        setCurrentAppMode('Sales');
        setDataTick(prev => prev + 1);
        showToast(
          'Session Switched to Super Admin',
          `Authentication is bypassed for testing. Active user set to ${superAdmin.Name}.`,
          'info'
        );
        return;
      }
      repository.setFirestoreSyncSink(undefined);
      await signOutFirebase();
      repository.clearWorkspaceForSignOut();
      setCurrentUser(ANONYMOUS_PLACEHOLDER_USER);
      setActiveTab('Home');
      setCurrentAppMode('Sales');
      setSeedProgress([]);
      setLastSeedSummary(null);
      setAuthErrorMessage(null);
      setAuthStatus('unauthenticated');
      showToast('Signed Out', 'You have securely signed out of SV CRM.', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast('Sign-Out Error', msg, 'error');
    }
  }, [showToast]);

  const availableRoleUsers = useMemo(() => {
    void dataTick;
    return getSelectableRoleUsers(repository.getUsers());
  }, [dataTick]);

  const switchActiveRoleUser = useCallback(
    (userId: string) => {
      const target = resolveRoleUserSwitch(repository.getUsers(), userId);
      if (!target) return;
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ACTIVE_TEST_USER_STORAGE_KEY, target.id);
      }
      setCurrentUser(target);
      const nextCaps = getUserCapabilities(
        target,
        repository.getProfiles(),
        repository.getPermissionSets()
      );
      if (!nextCaps.allowedAppModes.includes(currentAppMode)) {
        setCurrentAppMode(nextCaps.allowedAppModes[0] || 'Sales');
      }
      setDataTick(prev => prev + 1);
      showToast(
        `Active Role: ${target.UserRoleName || target.role}`,
        `Operating as ${target.Name || target.name} (${target.UserRoleName || target.role}).`,
        'info'
      );
    },
    [currentAppMode, showToast]
  );

  const syncStaffUserDirectoryEntry = useCallback(
    async (user: User) => {
      if (!firebaseUser || firebaseUser.isAnonymous || !user.firebaseUid) return;
      await upsertAuthDirectoryEntry(
        {
          id: user.firebaseUid,
          crmUserId: user.id,
          email: normalizeEmail(user.Email || user.email || ''),
          role: user.UserRoleName || user.role || 'Counsellor',
          isActive: user.IsActive !== false,
          isFrozen: Boolean(user.IsFrozen),
        },
        firebaseUser
      );
    },
    [firebaseUser]
  );

  const provisionAndCreateStaffUser = useCallback(
    async (
      userData: Partial<User> & Record<string, any>,
      options?:
        | string
        | {
            temporaryPassword?: string;
            onboardingMode?: StaffOnboardingMode;
          }
    ): Promise<{
      user: User;
      firebaseUid: string;
      onboardingMode: StaffOnboardingMode;
      passwordSetupEmailSent: boolean;
      passwordSetupError?: string;
      welcomeEmail: StaffWelcomeEmailResult;
    }> => {
      const normalizedOpts =
        typeof options === 'string'
          ? { temporaryPassword: options, onboardingMode: 'manual_handover' as StaffOnboardingMode }
          : {
              temporaryPassword: options?.temporaryPassword,
              onboardingMode: (options?.onboardingMode || 'email_setup_link') as StaffOnboardingMode,
            };

      const onboardingMode = normalizedOpts.onboardingMode;
      const cleanEmail = normalizeEmail(String(userData.Email || userData.email || ''));
      const fullName = `${String(userData.FirstName || '').trim()} ${String(
        userData.LastName || ''
      ).trim()}`.trim();

      if ((!firebaseUser || firebaseUser.isAnonymous) && AUTH_BYPASS_FOR_TESTING) {
        const created = repository.createUser(
          {
            ...userData,
            Email: cleanEmail,
            Username: cleanEmail,
            PasswordResetRequired: false,
            avatar: userData.avatar || buildDefaultAvatar(fullName),
          },
          currentUserRef.current
        );
        const welcomeEmail = await sendStaffWelcomeEmailWorkflow(
          created,
          currentUserRef.current,
          { onboardingMode }
        );
        refreshData();
        return {
          user: created,
          firebaseUid: created.firebaseUid || '',
          onboardingMode,
          passwordSetupEmailSent: false,
          welcomeEmail,
        };
      }

      if (!firebaseUser) {
        throw new Error('You must be signed in as an Administrator to provision staff accounts.');
      }

      const authBootstrapPassword =
        onboardingMode === 'manual_handover' && normalizedOpts.temporaryPassword
          ? normalizedOpts.temporaryPassword
          : generateTemporaryPassword(16);

      // Capture admin user reference before secondary auth provisioning to prevent auth state shift interference
      const adminFirebaseUser = auth.currentUser;
      const targetAdminUser = adminFirebaseUser || firebaseUser;
      if (!targetAdminUser) {
        throw new Error('Admin authentication session required to provision staff users.');
      }

      // Step 1: Provision real Firebase Auth Email/Password login via isolated secondary Firebase App
      const provisioned = await provisionStaffEmailPasswordAccount(
        cleanEmail,
        authBootstrapPassword,
        fullName
      );

      // Step 2: Create CRM User record (active immediately, zero pending verification)
      const created = repository.createUser(
        {
          ...userData,
          Email: cleanEmail,
          Username: cleanEmail,
          firebaseUid: provisioned.uid,
          PasswordResetRequired: false,
          avatar: userData.avatar || buildDefaultAvatar(fullName),
        },
        currentUserRef.current
      );

      // Step 3: Synchronously persist BOTH crm_users and crm_auth_directory in Firestore
      // so the new user can sign in immediately without any race condition.
      try {
        await Promise.all([
          upsertDocumentToFirestore('crm_users', created, targetAdminUser),
          upsertAuthDirectoryEntry(
            {
              id: provisioned.uid,
              crmUserId: created.id,
              email: cleanEmail,
              role: created.UserRoleName || created.role || 'Counsellor',
              isActive: created.IsActive !== false,
              isFrozen: Boolean(created.IsFrozen),
            },
            targetAdminUser
          ),
        ]);
      } catch (firestoreErr) {
        repository.deleteUser(created.id, currentUserRef.current);
        throw firestoreErr;
      }

      // Step 4: Eliminate manual password sharing — email a self-service Set Password link when using email setup mode
      let passwordSetupEmailSent = false;
      let passwordSetupError: string | undefined;
      if (onboardingMode === 'email_setup_link') {
        try {
          await sendStaffPasswordResetEmail(cleanEmail);
          passwordSetupEmailSent = true;
        } catch (resetErr: any) {
          passwordSetupError =
            resetErr?.message || 'Unable to dispatch Firebase password-setup link.';
        }
      }

      // Step 5: Automatically send live Gmail SMTP welcome & sign-in confirmation (zero passwords in email)
      const welcomeEmail = await sendStaffWelcomeEmailWorkflow(
        created,
        currentUserRef.current,
        { onboardingMode }
      );

      refreshData();
      return {
        user: created,
        firebaseUid: provisioned.uid,
        onboardingMode,
        passwordSetupEmailSent,
        passwordSetupError,
        welcomeEmail,
      };
    },
    [firebaseUser, refreshData]
  );

  const deleteStaffUser = useCallback(
    async (targetUser: User): Promise<void> => {
      const res = repository.deleteUser(targetUser.id, currentUserRef.current);
      if (res.deleted && firebaseUser) {
        await deleteDocumentFromFirestore('crm_users', targetUser.id);
        if (targetUser.firebaseUid && !firebaseUser.isAnonymous) {
          await deleteDocumentFromFirestore('crm_auth_directory', targetUser.firebaseUid).catch(() => {});
        }
      }
      refreshData();
    },
    [firebaseUser, refreshData]
  );

  const removePendingVerificationUsers = useCallback(async (): Promise<number> => {
    const removed = repository.purgePendingVerificationUsers(currentUserRef.current);
    if (removed.length > 0 && firebaseUser) {
      await Promise.all(
        removed.flatMap(pendingUser => {
          const ops: Promise<void>[] = [
            deleteDocumentFromFirestore('crm_users', pendingUser.id).catch(() => {}),
          ];
          if (pendingUser.firebaseUid && !firebaseUser.isAnonymous) {
            ops.push(
              deleteDocumentFromFirestore('crm_auth_directory', pendingUser.firebaseUid).catch(() => {})
            );
          }
          return ops;
        })
      );
    }
    refreshData();
    return removed.length;
  }, [firebaseUser, refreshData]);

  const exportFullCrmWorkbook = useCallback(() => {
    try {
      const datasets = {
        leads: repository.getLeads(),
        opportunities: repository.getOpportunities(),
        accounts: repository.getAccounts(),
        contacts: repository.getContacts(),
        campaigns: repository.getCampaigns(),
        courses: repository.getCourses(),
        tasks: repository.getTasks(),
        discountApprovals: repository.getDiscountApprovals(),
        referrals: repository.getReferrals(),
        users: repository.getUsers(),
      };
      const filename = exportFullCrmToExcel(datasets);
      const totalRows = Object.values(datasets).reduce((sum, list) => sum + list.length, 0);
      showToast(
        'Excel Backup Downloaded',
        `Saved ${filename} (${totalRows} rows across 10 CRM sheets).`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast('Excel Export Failed', msg, 'error');
    }
  }, [showToast]);

  const loadDummyDataToCloud = useCallback(
    async (overwriteExisting = false): Promise<SeedRunSummary | null> => {
      if (!firebaseUser && AUTH_BYPASS_FOR_TESTING) {
        setIsSeeding(true);
        setFirestoreError(null);
        try {
          repository.resetToSeedData();
          const pseudoUser = {
            uid: currentUserRef.current.id || 'sandbox-admin',
            email: currentUserRef.current.Email || BOOTSTRAPPED_ADMIN_EMAIL,
            displayName: currentUserRef.current.Name || 'Super Admin',
          } as FirebaseUser;
          const dataset = buildDummyDatasetByCollection(pseudoUser);
          const nowIso = new Date().toISOString();
          const nextSnapshots: Partial<Record<FirestoreCollectionName, FirestoreCollectionSnapshot>> = {};
          const steps: SeedStepProgress[] = FIRESTORE_COLLECTIONS_ORDER.map(colName => {
            const catalog = FIRESTORE_SCHEMA_CATALOG.find(c => c.collectionName === colName);
            const docs = dataset[colName] || [];
            nextSnapshots[colName] = {
              collectionName: colName,
              count: docs.length,
              docs,
              fetchedAt: nowIso,
            };
            return {
              collectionName: colName,
              label: catalog?.label || colName,
              status: 'done',
              writtenCount: docs.length,
              skippedCount: 0,
              totalInBatch: docs.length,
              durationMs: 12,
            };
          });
          const totalWritten = steps.reduce((sum, s) => sum + s.writtenCount, 0);
          const summary: SeedRunSummary = {
            totalWritten,
            totalSkipped: 0,
            collectionsProcessed: steps.length,
            seededAt: nowIso,
            steps,
          };
          setFirestoreSnapshots(nextSnapshots);
          setSeedProgress(steps);
          setLastSeedSummary(summary);
          setSeedMeta({
            seeded: true,
            seededAt: nowIso,
            seededByEmail: currentUserRef.current.Email || BOOTSTRAPPED_ADMIN_EMAIL,
            totalSeededDocs: totalWritten,
            rolesBootstrapped: true,
          });
          const syncedUser = resolveInitialTestUser();
          setCurrentUser(syncedUser);
          refreshData();
          showToast(
            'Sample CRM Data Loaded',
            `Loaded ${totalWritten} dummy records across ${steps.length} SV CRM collections (4 roles, 2 queues, courses, leads & pipeline).`,
            'success'
          );
          return summary;
        } finally {
          setIsSeeding(false);
        }
      }

      if (!firebaseUser) {
        showToast('Sign-In Required', 'Sign in with your Super Admin account to load sample data.', 'warning');
        return null;
      }

      setIsSeeding(true);
      setFirestoreError(null);
      try {
        const summary = await loadDummyDataToFirestore(firebaseUser, {
          overwriteExisting,
          onProgress: steps => {
            setSeedProgress(steps);
          },
        });
        setLastSeedSummary(summary);
        await refreshFirestoreData(firebaseUser, false);
        showToast(
          'Sample CRM Data Loaded into Firestore',
          `${summary.totalWritten} document(s) written across ${summary.collectionsProcessed} collections${
            summary.totalSkipped > 0 ? ` (${summary.totalSkipped} existing preserved)` : ''
          }.`,
          'success'
        );
        return summary;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setFirestoreError(msg);
        showToast(
          'Firestore Seed Failed',
          'Check Firestore permissions or details in the Firestore DB tab.',
          'error'
        );
        return null;
      } finally {
        setIsSeeding(false);
      }
    },
    [firebaseUser, refreshFirestoreData, showToast]
  );

  const connectAnonymousSync = useCallback(async (): Promise<boolean> => {
    setFirestoreError(null);
    try {
      await signInAnonymouslyForTesting();
      showToast(
        'Cloud Sync Connected',
        'Connected to Cloud Firestore via Firebase Anonymous Auth.',
        'success'
      );
      return true;
    } catch (anonErr) {
      const msg = anonErr instanceof Error ? anonErr.message : String(anonErr);
      const isProviderDisabled =
        msg.includes('admin-restricted-operation') || msg.includes('operation-not-allowed');
      setFirestoreError(
        isProviderDisabled
          ? `Anonymous Sign-In is disabled in Firebase project "${FIREBASE_CONFIG.projectId}". Open Firebase Console -> Authentication -> Sign-in method -> Anonymous -> Enable & Save to use shared Cloud Sync.`
          : `Unable to connect Anonymous Auth (${msg}). Continuing in local browser mode.`
      );
      return false;
    }
  }, [showToast]);

  useEffect(() => {
    if (authStatus === 'authenticated' && currentUser && currentUser.id !== 'unauthenticated') {
      setUnreadNotifications(repository.getNotifications(currentUser.id).filter(n => !n.read));
    } else {
      setUnreadNotifications([]);
    }
  }, [authStatus, currentUser, dataTick]);

  // Background SLA Escalation & Auto-Reassignment Scheduler (authenticated sessions only)
  useEffect(() => {
    if (authStatus !== 'authenticated') return;
    const policy = repository.getSLAPolicy();
    if (!policy.schedulerEnabled) return;

    const intervalMs = Math.max(10, Number(policy.schedulerIntervalSeconds || 30)) * 1000;
    const timer = setInterval(() => {
      const latestPolicy = repository.getSLAPolicy();
      if (!latestPolicy.schedulerEnabled) return;
      const sweep = repository.runBackgroundSLAScheduler();
      if (sweep.reassignedCount > 0 || sweep.escalatedCount > 0 || sweep.overdueTasksFlaggedCount > 0) {
        const assignedToMe = sweep.slaEvents.some(ev => ev.newOwnerId === currentUser.id);
        if (capabilities.canManageQueuesSLA || assignedToMe) {
          const parts: string[] = [];
          if (sweep.reassignedCount > 0) parts.push(`${sweep.reassignedCount} auto-reassigned`);
          if (sweep.escalatedCount > 0) parts.push(`${sweep.escalatedCount} escalated to Admin`);
          if (sweep.overdueTasksFlaggedCount > 0)
            parts.push(`${sweep.overdueTasksFlaggedCount} overdue task(s) flagged`);
          showToast('Background SLA Scheduler', parts.join(' · '), 'warning');
        }
        setDataTick(prev => prev + 1);
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [authStatus, currentUser.id, capabilities.canManageQueuesSLA, dataTick, showToast]);

  // Sync queued Meta WhatsApp Cloud API webhook events & logs from Express backend into CRM + Firestore
  const syncWhatsAppServerEvents = useCallback(
    async (manual = false): Promise<{ processed: number; lastLeadId?: string }> => {
      if (authStatus !== 'authenticated') return { processed: 0 };
      if (waSyncInFlightRef.current) return { processed: 0 };
      waSyncInFlightRef.current = true;
      try {
        const activeActor = currentUserRef.current;
        const res = await fetchPendingWhatsAppEvents(activeActor.UserRoleName);
        if (!res || !res.ok) return { processed: 0 };

        let logChanged = false;
        const existingLogMap = new Map(
          repository.getWhatsAppWebhookLogs().map(l => [l.id, l])
        );
        for (const srvLog of res.logs || []) {
          const prev = existingLogMap.get(srvLog.id);
          if (
            !prev ||
            prev.status !== srvLog.status ||
            prev.retryCount !== srvLog.retryCount
          ) {
            repository.recordWhatsAppWebhookLog({
              id: srvLog.id,
              eventId: srvLog.eventId,
              receivedAt: srvLog.receivedAt,
              eventType: srvLog.eventType,
              status: srvLog.status,
              retryCount: srvLog.retryCount,
              errorMessage: srvLog.errorMessage,
              phoneNumberId: srvLog.phoneNumberId,
              fromPhone: srvLog.fromPhone,
              summary: srvLog.summary,
            });
            logChanged = true;
          }
        }

        const ackedIds: string[] = [];
        let processed = 0;
        let lastLeadId: string | undefined;
        let lastSummary = '';

        for (const ev of res.events || []) {
          if (ev.acked) continue;
          if (ev.kind === 'message' && ev.message) {
            const m = ev.message;
            const ingestRes = repository.ingestMetaWhatsAppWebhookMessage(
              {
                waMessageId: m.waMessageId,
                fromPhone: m.fromPhone,
                waContactId: m.waContactId,
                profileName: m.profileName,
                messageType: m.messageType,
                text: m.text,
                timestamp: m.timestamp,
                phoneNumberId: m.phoneNumberId,
                referral: m.referral,
              },
              activeActor
            );
            ackedIds.push(ev.id);
            if (ingestRes.outcome !== 'duplicate_wamid') {
              processed += 1;
              lastSummary = ingestRes.summary;
              if (ingestRes.lead?.id) lastLeadId = ingestRes.lead.id;
            }
          } else if (ev.kind === 'status' && ev.statusUpdate) {
            const s = ev.statusUpdate;
            repository.applyWhatsAppStatusUpdate({
              waMessageId: s.waMessageId,
              status: s.status,
              timestamp: s.timestamp,
              errorReason: s.errorReason,
            });
            ackedIds.push(ev.id);
            processed += 1;
          }
        }

        if (ackedIds.length > 0) {
          await acknowledgeWhatsAppEvents(ackedIds, activeActor.UserRoleName);
        }

        if (processed > 0 || logChanged) {
          refreshData();
        }
        if (processed > 0 && lastSummary) {
          showToast('WhatsApp Webhook Processed', lastSummary, 'success');
        } else if (manual && processed === 0 && !logChanged) {
          showToast('Webhook Sync Up to Date', 'No new pending Meta WhatsApp events on server.', 'info');
        }

        return { processed, lastLeadId };
      } finally {
        waSyncInFlightRef.current = false;
      }
    },
    [authStatus, refreshData, showToast]
  );

  useEffect(() => {
    if (authStatus !== 'authenticated') return;
    void syncWhatsAppServerEvents(false);
    const poll = setInterval(() => {
      void syncWhatsAppServerEvents(false);
    }, 8000);
    return () => clearInterval(poll);
  }, [authStatus, syncWhatsAppServerEvents]);

  const resetDemoData = () => {
    if (!currentUser || currentUser.id === 'unauthenticated') return;
    if (AUTH_BYPASS_FOR_TESTING && !firebaseUser) {
      repository.resetToSeedData();
      setCurrentUser(resolveInitialTestUser());
      setCurrentAppMode('Sales');
      setActiveTab('Home');
      refreshData();
      showToast('Demo Dataset Restored', 'All SV CRM dummy data, 4 roles, and queues restored cleanly.', 'success');
      return;
    }
    if (AUTH_BYPASS_FOR_TESTING && firebaseUser?.isAnonymous) {
      repository.resetToSeedData();
      setCurrentAppMode('Sales');
      setActiveTab('Home');
      showToast('Cache Reset', 'Reloading shared records from Cloud Firestore.', 'info');
      void refreshFirestoreData(firebaseUser, false);
      return;
    }
    repository.initializeCleanWorkspace(currentUser);
    setCurrentAppMode('Sales');
    setActiveTab('Home');
    showToast('Local Cache Cleared', 'Reloading live records from Cloud Firestore.', 'info');
    void refreshFirestoreData(firebaseUser, true);
  };

  const markNotificationRead = (id: string) => {
    repository.markNotificationRead(id);
    refreshData();
  };

  const markAllNotificationsRead = () => {
    repository.markAllNotificationsRead(currentUser.id);
    refreshData();
  };

  return (
    <CRMContext.Provider
      value={{
        authStatus,
        isAuthBypassed: AUTH_BYPASS_FOR_TESTING,
        authErrorMessage,
        clearAuthError,
        currentUser,
        availableRoleUsers,
        switchActiveRoleUser,
        capabilities,
        setCurrentUser,
        currentAppMode,
        setCurrentAppMode,
        activeTab,
        setActiveTab,
        toasts,
        showToast,
        removeToast,
        dataTick,
        refreshData,
        resetDemoData,
        unreadNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        firebaseUser,
        firebaseAuthReady,
        firestoreSnapshots,
        firestoreLoading,
        firestoreError,
        seedMeta,
        seedProgress,
        lastSeedSummary,
        isSeeding,
        signInWithEmail,
        setupFirstRunSuperAdmin,
        sendPasswordReset,
        signOutUser,
        signOutFirebaseUser: signOutUser,
        provisionAndCreateStaffUser,
        syncStaffUserDirectoryEntry,
        deleteStaffUser,
        removePendingVerificationUsers,
        exportFullCrmWorkbook,
        refreshFirestoreData,
        loadDummyDataToCloud,
        connectAnonymousSync,
        syncWhatsAppServerEvents,
      }}
    >
      {children}
    </CRMContext.Provider>
  );
};

export const useCRM = () => {
  const ctx = useContext(CRMContext);
  if (!ctx) {
    throw new Error('useCRM must be used within a CRMProvider');
  }
  return ctx;
};
