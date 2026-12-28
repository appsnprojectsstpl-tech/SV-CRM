/**
 * SV CRM - Firebase Client SDK Initialization, Email/Password Auth Helpers & Structured Error Handler
 */

import { initializeApp, getApps, getApp, deleteApp } from 'firebase/app';
import {
  getAuth,
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
  User as FirebaseUser,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'suriraja@gmail.com';
export const FIREBASE_CONFIG = firebaseConfig;

export const FIREBASE_CONSOLE_DATA_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data`;
export const FIREBASE_CONSOLE_UPGRADE_URL = `${FIREBASE_CONSOLE_DATA_URL}?openUpgradeDialog=true`;
export const FIREBASE_CONSOLE_AUTH_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// CRITICAL: Always pass firebaseConfig.firestoreDatabaseId (never default to '(default)')
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isQuotaExceededError(message: string): boolean {
  return message.toLowerCase().includes('quota exceeded');
}

/**
 * In-app Email & Password Sign-In (no Google popup).
 */
export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<FirebaseUser> {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return credential.user;
}

/**
 * Anonymous Firebase Auth session for shared testing across browsers/devices
 * while keeping every Firestore read/write backed by a real request.auth.uid.
 */
export async function signInAnonymouslyForTesting(): Promise<FirebaseUser> {
  const credential = await signInAnonymously(auth);
  return credential.user;
}

/**
 * First-run Super Admin registration using Firebase Auth Email/Password.
 */
export async function registerFirstRunSuperAdmin(
  email: string,
  password: string,
  displayName: string
): Promise<FirebaseUser> {
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName.trim()) {
    try {
      await updateProfile(credential.user, { displayName: displayName.trim() });
    } catch {
      // Non-blocking profile displayName update
    }
  }
  return credential.user;
}

/**
 * Provision a new staff member's Firebase Auth Email/Password account using an isolated
 * secondary Firebase App instance so the currently signed-in Admin is NEVER signed out.
 */
export async function provisionStaffEmailPasswordAccount(
  email: string,
  temporaryPassword: string,
  displayName: string
): Promise<{ uid: string; email: string }> {
  const secondaryAppName = `sv-crm-staff-provision-${Date.now()}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryAppName);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const credential = await createUserWithEmailAndPassword(
      secondaryAuth,
      email.trim(),
      temporaryPassword
    );
    if (displayName.trim()) {
      try {
        await updateProfile(credential.user, { displayName: displayName.trim() });
      } catch {
        // Ignore non-critical display name error
      }
    }
    const uid = credential.user.uid;
    const normalizedEmail = credential.user.email || email.trim();
    await signOut(secondaryAuth);
    return { uid, email: normalizedEmail };
  } finally {
    try {
      await deleteApp(secondaryApp);
    } catch {
      // Best-effort cleanup
    }
  }
}

/**
 * Send a real Firebase Auth password reset link to the staff member's email.
 */
export async function sendStaffPasswordResetEmail(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

/**
 * Update the currently signed-in user's password (with optional current-password reauthentication).
 */
export async function updateCurrentUserPassword(
  newPassword: string,
  currentPassword?: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('No authenticated user session found.');
  }
  if (currentPassword && user.email) {
    const cred = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, cred);
  }
  await updatePassword(user, newPassword);
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (!auth.currentUser) return;
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
