/**
 * SV CRM - Pure Role Switcher & Auth-Bypass Testing Policy Helpers
 * Decoupled from React & Firebase SDK for deterministic unit testing.
 */

import { User } from '../types/crm';

export const AUTH_BYPASS_FOR_TESTING = true;
export const ACTIVE_TEST_USER_STORAGE_KEY = 'sv_crm_test_active_user_id';

const ROLE_SORT_RANK: Record<string, number> = {
  'Super Admin': 0,
  Admin: 1,
  Counsellor: 2,
  'Sales Executive': 3,
};

export function getSelectableRoleUsers(users: User[]): User[] {
  return users
    .filter(u => u.IsActive !== false && !u.IsFrozen)
    .sort((a, b) => {
      const rA = ROLE_SORT_RANK[a.UserRoleName || a.role || ''] ?? 9;
      const rB = ROLE_SORT_RANK[b.UserRoleName || b.role || ''] ?? 9;
      if (rA !== rB) return rA - rB;
      return (a.Name || a.name).localeCompare(b.Name || b.name);
    });
}

export function resolveInitialRoleUser(
  users: User[],
  storedUserId?: string | null,
  fallbackUser?: User
): User {
  const selectable = getSelectableRoleUsers(users);
  if (storedUserId) {
    const matched = selectable.find(u => u.id === storedUserId);
    if (matched) return matched;
  }
  return (
    selectable.find(u => (u.UserRoleName || u.role) === 'Super Admin') ||
    selectable[0] ||
    users[0] ||
    (fallbackUser as User)
  );
}

export function resolveRoleUserSwitch(users: User[], targetUserId: string): User | null {
  const selectable = getSelectableRoleUsers(users);
  return selectable.find(u => u.id === targetUserId) || null;
}
