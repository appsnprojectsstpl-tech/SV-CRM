/**
 * SV CRM - Pure Authentication Policy, Validation & Directory Resolution Utilities
 * Decoupled from React & Firebase SDK for deterministic unit testing.
 */

import { User } from '../types/crm';

export interface PasswordStrengthResult {
  valid: boolean;
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasDigit: boolean;
  };
  message: string | null;
}

export interface FirstRunAdminInput {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
  confirmPassword: string;
}

export interface AuthErrorDisplay {
  code: string;
  title: string;
  message: string;
  needsEmailPasswordProviderEnable?: boolean;
  consoleProvidersUrl?: string;
  consoleUsersUrl?: string;
}

export interface AuthDirectoryRecord {
  id: string; // Firebase Auth UID
  crmUserId: string;
  email: string;
  role: string;
  isActive: boolean;
  isFrozen: boolean;
}

export type StaffResolutionResult =
  | { status: 'ok'; user: User }
  | { status: 'needs_admin_bootstrap' }
  | { status: 'inactive'; reason: string }
  | { status: 'frozen'; reason: string }
  | { status: 'unregistered'; reason: string };

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  return EMAIL_REGEX.test(normalizeEmail(email));
}

export function validatePasswordStrength(password: string): PasswordStrengthResult {
  const pwd = String(password || '');
  const checks = {
    minLength: pwd.length >= 8,
    hasUpper: /[A-Z]/.test(pwd),
    hasLower: /[a-z]/.test(pwd),
    hasDigit: /[0-9]/.test(pwd),
  };

  if (!checks.minLength) {
    return { valid: false, checks, message: 'Password must be at least 8 characters long.' };
  }
  if (!checks.hasUpper || !checks.hasLower || !checks.hasDigit) {
    return {
      valid: false,
      checks,
      message: 'Include at least one uppercase letter, one lowercase letter, and one number.',
    };
  }
  return { valid: true, checks, message: null };
}

export function validateFirstRunAdminInput(input: FirstRunAdminInput): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.firstName.trim()) {
    errors.push('First name is required.');
  }
  if (!input.lastName.trim()) {
    errors.push('Last name is required.');
  }
  if (!isValidEmailFormat(input.email)) {
    errors.push('Enter a valid work email address.');
  }
  const pwdCheck = validatePasswordStrength(input.password);
  if (!pwdCheck.valid && pwdCheck.message) {
    errors.push(pwdCheck.message);
  }
  if (input.password !== input.confirmPassword) {
    errors.push('Password and confirmation do not match.');
  }
  return { valid: errors.length === 0, errors };
}

export function extractFirebaseErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof (error as any).code === 'string') {
    return (error as any).code;
  }
  const msg = error instanceof Error ? error.message : String(error || '');
  const match = msg.match(/\((auth\/[a-z0-9-]+)\)/i);
  return match ? match[1].toLowerCase() : 'auth/unknown';
}

export function getFirebaseProvidersConsoleUrl(projectId: string): string {
  return `https://console.firebase.google.com/project/${projectId}/authentication/providers`;
}

export function getFirebaseUsersConsoleUrl(projectId: string): string {
  return `https://console.firebase.google.com/project/${projectId}/authentication/users`;
}

export function mapFirebaseAuthError(
  error: unknown,
  projectId: string,
  context: 'portal' | 'admin_provision' = 'portal'
): AuthErrorDisplay {
  const code = extractFirebaseErrorCode(error);
  const consoleProvidersUrl = getFirebaseProvidersConsoleUrl(projectId);
  const consoleUsersUrl = getFirebaseUsersConsoleUrl(projectId);

  switch (code) {
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return {
        code,
        title: 'Enable Email/Password Sign-In in Firebase Console',
        message:
          'Firebase Email/Password authentication is not turned on yet for this project. Open Firebase Console -> Authentication -> Sign-in method -> Email/Password -> Enable and Save, then retry.',
        needsEmailPasswordProviderEnable: true,
        consoleProvidersUrl,
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code,
        title: 'Invalid Credentials',
        message: 'Incorrect email address or password. Check your credentials or use Forgot Password.',
      };
    case 'auth/invalid-email':
      return {
        code,
        title: 'Invalid Email',
        message: 'Please enter a valid work email address.',
      };
    case 'auth/email-already-in-use':
      if (context === 'admin_provision') {
        return {
          code,
          title: 'Firebase Login Already Exists for This Email',
          message:
            'A Firebase Authentication login already exists for this email address (for example, from an earlier account or removed staff member). Remove the old login in Firebase Console -> Authentication -> Users, then create the staff user again.',
          consoleUsersUrl,
        };
      }
      return {
        code,
        title: 'Account Already Exists',
        message: 'An account with this email already exists. Switch to Staff Sign In or reset your password.',
      };
    case 'auth/weak-password':
      return {
        code,
        title: 'Weak Password',
        message: 'Password is too weak. Use at least 8 characters with uppercase, lowercase, and a number.',
      };
    case 'auth/too-many-requests':
      return {
        code,
        title: 'Too Many Attempts',
        message: 'Access temporarily paused after repeated failed attempts. Wait a few minutes or reset your password.',
      };
    case 'auth/requires-recent-login':
      return {
        code,
        title: 'Re-Authentication Required',
        message: 'Please enter your current password to confirm this security change.',
      };
    case 'workspace/already-initialized':
      return {
        code,
        title: 'Super Admin Already Configured',
        message:
          'A Super Admin account has already been initialized for this workspace. Switch to Staff Sign In, or ask your Super Admin to create your staff login in User Management.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        title: 'Network Error',
        message: 'Unable to reach Firebase Authentication. Check your internet connection and retry.',
      };
    default: {
      const fallback = error instanceof Error ? error.message : String(error || 'Authentication failed.');
      return {
        code,
        title: 'Authentication Error',
        message: fallback,
      };
    }
  }
}

export function resolveAuthenticatedCrmUser(
  firebaseIdentity: { uid: string; email?: string | null },
  crmUsers: User[],
  authDirectoryEntry: AuthDirectoryRecord | null,
  bootstrappedAdminEmail: string
): StaffResolutionResult {
  const normalizedEmail = normalizeEmail(firebaseIdentity.email || '');
  const isRootAdmin =
    normalizedEmail.length > 0 && normalizedEmail === normalizeEmail(bootstrappedAdminEmail);

  // 1. Check directory freeze/deactivation immediately
  if (authDirectoryEntry) {
    if (!authDirectoryEntry.isActive && !isRootAdmin) {
      return {
        status: 'inactive',
        reason: 'Your SV CRM account has been deactivated by an Administrator.',
      };
    }
    if (authDirectoryEntry.isFrozen && !isRootAdmin) {
      return {
        status: 'frozen',
        reason: 'Your SV CRM login access is currently frozen by an Administrator.',
      };
    }
  }

  // 2. Match corresponding CRM staff profile
  let matched: User | undefined;
  if (authDirectoryEntry?.crmUserId) {
    matched = crmUsers.find(u => u.id === authDirectoryEntry.crmUserId);
  }
  if (!matched) {
    matched = crmUsers.find(u => u.firebaseUid && u.firebaseUid === firebaseIdentity.uid);
  }
  if (!matched && normalizedEmail) {
    matched = crmUsers.find(
      u => normalizeEmail(u.Email || u.email) === normalizedEmail || normalizeEmail(u.Username) === normalizedEmail
    );
  }

  if (!matched) {
    if (isRootAdmin) {
      return { status: 'needs_admin_bootstrap' };
    }
    return {
      status: 'unregistered',
      reason:
        'Your email is not registered in the SV CRM Staff Directory. Ask your Super Admin to create your staff profile in User Management.',
    };
  }

  if (!matched.IsActive && !isRootAdmin) {
    return {
      status: 'inactive',
      reason: 'Your SV CRM account is inactive and cannot sign in.',
    };
  }
  if (matched.IsFrozen && !isRootAdmin) {
    return {
      status: 'frozen',
      reason: 'Your SV CRM login access is currently frozen by an Administrator.',
    };
  }

  return { status: 'ok', user: matched };
}
