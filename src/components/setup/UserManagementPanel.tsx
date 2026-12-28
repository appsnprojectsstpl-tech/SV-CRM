/**
 * SV CRM - Salesforce-Style User Management Panel (No License Required)
 * Features: Users List, Filter Views, New/Edit User Modal, User Detail View,
 * Freeze/Unfreeze, Activate/Deactivate, Permission Set Assignments & Effective Permissions Matrix.
 */

import React, { useState } from 'react';
import {
  UserPlus,
  Search,
  Edit2,
  Snowflake,
  Power,
  KeyRound,
  ArrowLeft,
  ShieldCheck,
  Shield,
  Lock,
  History,
  Settings,
  Check,
  X,
  AlertCircle,
  Users as UsersIcon,
  FileSpreadsheet,
  RefreshCw,
  Copy,
  Loader2,
  CheckCircle2,
  Trash2,
  Mail,
  ExternalLink,
} from 'lucide-react';
import { User } from '../../types/crm';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import {
  ROLE_ACCESS_SUMMARY,
  SALESFORCE_USER_LANGUAGES,
  SALESFORCE_USER_LOCALES,
  SALESFORCE_USER_TIMEZONES,
  USER_MANAGED_OBJECTS,
  deriveUserAlias,
  formatPasswordOnboardingMessage,
  generateTemporaryPassword,
  getDefaultProfileForRole,
  getEffectiveUserPermissions,
  isPendingVerificationUser,
  validateUserInput,
} from '../../metadata/userManagement';
import {
  canManageTargetUser,
  getAssignableProfiles,
  getAssignableRoles,
} from '../../metadata/accessControl';
import { formatDateTime } from '../../utils/formatters';
import { mapFirebaseAuthError, validatePasswordStrength } from '../../utils/authPolicy';
import { FIREBASE_CONFIG } from '../../firebase/firebase';
import { exportObjectRecordsToExcel } from '../../utils/excelExport';
import {
  sendStaffWelcomeEmailWorkflow,
  StaffWelcomeEmailResult,
} from '../../services/staffEmailWorkflow';
import { StaffOnboardingMode } from '../../utils/staffWelcomeEmail';
import { ResetPasswordModal } from './ResetPasswordModal';

type UserFilterView = 'all' | 'active' | 'inactive' | 'frozen' | 'admins';
type UserWorkspaceTab = 'directory' | 'audit';
type AuditEventFilter = 'ALL' | 'PASSWORD_RESET' | 'CREATE' | 'UPDATE' | 'DELETE';

interface UserManagementPanelProps {
  standalone?: boolean;
  onOpenSetup?: () => void;
}

interface UserFormState {
  FirstName: string;
  LastName: string;
  Alias: string;
  Email: string;
  Username: string;
  Phone: string;
  Title: string;
  Department: string;
  UserRoleName: string;
  ProfileName: string;
  ManagerId: string;
  TimeZoneSidKey: string;
  LocaleSidKey: string;
  LanguageLocaleKey: string;
  IsActive: boolean;
}

const EMPTY_FORM: UserFormState = {
  FirstName: '',
  LastName: '',
  Alias: '',
  Email: '',
  Username: '',
  Phone: '',
  Title: '',
  Department: 'Admissions & Sales',
  UserRoleName: 'Counsellor',
  ProfileName: 'Admissions Counsellor',
  ManagerId: 'usr-2',
  TimeZoneSidKey: 'Asia/Kolkata',
  LocaleSidKey: 'en_IN',
  LanguageLocaleKey: 'en_US',
  IsActive: true,
};

export const UserManagementPanel: React.FC<UserManagementPanelProps> = ({
  standalone = false,
  onOpenSetup,
}) => {
  const {
    currentUser,
    isAuthBypassed,
    firebaseUser,
    capabilities,
    provisionAndCreateStaffUser,
    sendPasswordReset,
    syncStaffUserDirectoryEntry,
    deleteStaffUser,
    removePendingVerificationUsers,
    showToast,
    refreshData,
  } = useCRM();

  const users = repository.getUsers();
  const roles = repository.getRoles();
  const profiles = repository.getProfiles();
  const permissionSets = repository.getPermissionSets();

  const assignableRoles = getAssignableRoles(currentUser, roles, profiles, permissionSets);
  const assignableProfiles = getAssignableProfiles(currentUser, profiles, permissionSets);
  const isSuperAdminActor =
    capabilities.roleCategory === 'Super Admin' || capabilities.canAccessSetup;

  const [workspaceTab, setWorkspaceTab] = useState<UserWorkspaceTab>('directory');
  const [viewFilter, setViewFilter] = useState<UserFilterView>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  // Audit log filters
  const [auditEventFilter, setAuditEventFilter] = useState<AuditEventFilter>('ALL');
  const [auditSearchQuery, setAuditSearchQuery] = useState('');

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [aliasManuallyEdited, setAliasManuallyEdited] = useState(false);
  const [usernameManuallyEdited, setUsernameManuallyEdited] = useState(false);
  const [form, setForm] = useState<UserFormState>(EMPTY_FORM);
  const [onboardingMode, setOnboardingMode] = useState<StaffOnboardingMode>('email_setup_link');
  const [initialPassword, setInitialPassword] = useState<string>(() => generateTemporaryPassword(12));
  const [submittingUser, setSubmittingUser] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [formConsoleUsersUrl, setFormConsoleUsersUrl] = useState<string | null>(null);
  const [resetModalUser, setResetModalUser] = useState<User | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<User | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [removingPending, setRemovingPending] = useState(false);
  const [resendingWelcomeEmail, setResendingWelcomeEmail] = useState(false);
  const [resendingSetupLink, setResendingSetupLink] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{
    user: User;
    onboardingMode: StaffOnboardingMode;
    temporaryPassword?: string;
    passwordSetupEmailSent: boolean;
    passwordSetupError?: string;
    welcomeEmail: StaffWelcomeEmailResult;
  } | null>(null);
  const [copiedCredentialField, setCopiedCredentialField] = useState<'password' | 'message' | null>(null);

  // Permission Set draft on detail view
  const [draftPermissionSets, setDraftPermissionSets] = useState<string[]>([]);

  const selectedUser = selectedUserId ? repository.getUserById(selectedUserId) || null : null;

  const filteredUsers = users.filter(u => {
    if (viewFilter === 'active' && (!u.IsActive || u.IsFrozen)) return false;
    if (viewFilter === 'inactive' && u.IsActive) return false;
    if (viewFilter === 'frozen' && !u.IsFrozen) return false;
    if (viewFilter === 'admins' && u.UserRoleName !== 'Super Admin' && u.UserRoleName !== 'Admin') {
      return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        u.Name.toLowerCase().includes(q) ||
        u.Username.toLowerCase().includes(q) ||
        u.Email.toLowerCase().includes(q) ||
        (u.UserRoleName || '').toLowerCase().includes(q) ||
        (u.ProfileName || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const userAuditLogs = repository
    .getAuditLogs()
    .filter(log => log.objectType === 'User');

  const filteredAuditLogs = userAuditLogs.filter(log => {
    if (auditEventFilter !== 'ALL' && log.action !== auditEventFilter) return false;
    if (auditSearchQuery.trim()) {
      const q = auditSearchQuery.toLowerCase();
      return (
        log.userName.toLowerCase().includes(q) ||
        (log.fieldChanged || '').toLowerCase().includes(q) ||
        (log.newValue || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const activeCount = users.filter(u => u.IsActive && !u.IsFrozen).length;
  const frozenCount = users.filter(u => u.IsFrozen).length;
  const inactiveCount = users.filter(u => !u.IsActive).length;
  const pendingVerificationUsers = users.filter(
    u =>
      u.id !== currentUser.id &&
      isPendingVerificationUser(u) &&
      canManageTargetUser(currentUser, u, profiles, permissionSets)
  );

  const openCreateModal = () => {
    setEditingUserId(null);
    setAliasManuallyEdited(false);
    setUsernameManuallyEdited(false);
    setFormErrors([]);
    setFormConsoleUsersUrl(null);
    setOnboardingMode('email_setup_link');
    setInitialPassword(generateTemporaryPassword(12));
    const defaultRole =
      assignableRoles.find(r => r.Name === 'Counsellor')?.Name ||
      assignableRoles[0]?.Name ||
      'Counsellor';
    const defaultProfile =
      getDefaultProfileForRole(defaultRole) ||
      assignableProfiles[0]?.Name ||
      'Admissions Counsellor';
    const defaultManager = users.find(u => u.IsActive && !u.IsFrozen)?.id || '';
    setForm({
      ...EMPTY_FORM,
      ManagerId: defaultManager,
      UserRoleName: defaultRole,
      ProfileName: defaultProfile,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (u: User) => {
    if (!canManageTargetUser(currentUser, u, profiles, permissionSets)) {
      showToast(
        'Access Restricted',
        'Only Super Admins can edit Super Admin user accounts.',
        'warning'
      );
      return;
    }
    setEditingUserId(u.id);
    setAliasManuallyEdited(true);
    setUsernameManuallyEdited(true);
    setFormErrors([]);
    setFormConsoleUsersUrl(null);
    setForm({
      FirstName: u.FirstName,
      LastName: u.LastName,
      Alias: u.Alias,
      Email: u.Email,
      Username: u.Username,
      Phone: u.Phone || '',
      Title: u.Title || '',
      Department: u.Department || 'Admissions & Sales',
      UserRoleName: u.UserRoleName || u.role,
      ProfileName: u.ProfileName || u.profile,
      ManagerId: u.ManagerId || '',
      TimeZoneSidKey: u.TimeZoneSidKey || 'Asia/Kolkata',
      LocaleSidKey: u.LocaleSidKey || 'en_IN',
      LanguageLocaleKey: u.LanguageLocaleKey || 'en_US',
      IsActive: u.IsActive,
    });
    setIsModalOpen(true);
  };

  const openUserDetail = (u: User) => {
    setSelectedUserId(u.id);
    setDraftPermissionSets(u.PermissionSetIds || []);
  };

  const handleFirstOrLastChange = (field: 'FirstName' | 'LastName', value: string) => {
    const nextFirst = field === 'FirstName' ? value : form.FirstName;
    const nextLast = field === 'LastName' ? value : form.LastName;
    setForm(prev => ({
      ...prev,
      [field]: value,
      Alias: aliasManuallyEdited ? prev.Alias : deriveUserAlias(nextFirst, nextLast),
    }));
  };

  const handleEmailChange = (value: string) => {
    setForm(prev => ({
      ...prev,
      Email: value,
      Username: usernameManuallyEdited ? prev.Username : value,
    }));
  };

  const handleRoleChange = (nextRoleName: string) => {
    const pairedProfile = getDefaultProfileForRole(nextRoleName);
    const assignableProfileMatch = assignableProfiles.find(p => p.Name === pairedProfile);
    setForm(prev => ({
      ...prev,
      UserRoleName: nextRoleName,
      ProfileName: assignableProfileMatch ? assignableProfileMatch.Name : prev.ProfileName,
    }));
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateUserInput(form, users, editingUserId || undefined);
    const errors = [...validation.errors];

    if (!editingUserId && onboardingMode === 'manual_handover') {
      const pwdCheck = validatePasswordStrength(initialPassword);
      if (!pwdCheck.valid) {
        errors.push(pwdCheck.message || 'Initial password does not meet security requirements.');
      }
    }

    if (errors.length > 0) {
      setFormErrors(errors);
      return;
    }

    if (
      !canManageTargetUser(
        currentUser,
        { roleName: form.UserRoleName, profileName: form.ProfileName },
        profiles,
        permissionSets
      )
    ) {
      setFormErrors([
        'Only Super Admins can assign the Super Admin role or System Administrator profile.',
      ]);
      return;
    }

    const selectedRole = roles.find(r => r.Name === form.UserRoleName);
    const selectedProfile = profiles.find(p => p.Name === form.ProfileName);

    const payload = {
      ...form,
      UserRoleId: selectedRole?.id,
      ProfileId: selectedProfile?.id,
      ManagerId: form.ManagerId || undefined,
    };

    setSubmittingUser(true);
    setFormErrors([]);
    setFormConsoleUsersUrl(null);
    try {
      if (editingUserId) {
        const updated = repository.updateUser(editingUserId, payload, currentUser);
        if (updated) {
          await syncStaffUserDirectoryEntry(updated);
        }
        showToast('User Updated', `Updated ${updated?.Name || form.FirstName} and synced Firestore access.`, 'success');
        setIsModalOpen(false);
      } else {
        const createdRes = await provisionAndCreateStaffUser(payload, {
          onboardingMode,
          temporaryPassword: onboardingMode === 'manual_handover' ? initialPassword : undefined,
        });
        setIsModalOpen(false);
        setCreatedCredentials({
          user: createdRes.user,
          onboardingMode: createdRes.onboardingMode,
          temporaryPassword:
            createdRes.onboardingMode === 'manual_handover' ? initialPassword : undefined,
          passwordSetupEmailSent: createdRes.passwordSetupEmailSent,
          passwordSetupError: createdRes.passwordSetupError,
          welcomeEmail: createdRes.welcomeEmail,
        });
        const sandboxNotice = isAuthBypassed && (!firebaseUser || firebaseUser.isAnonymous);
        const setupSummary = sandboxNotice
          ? ' Available immediately in the top Role Switcher for testing.'
          : createdRes.onboardingMode === 'email_setup_link'
          ? createdRes.passwordSetupEmailSent
            ? ` Password setup link & welcome email sent to ${createdRes.user.Email}.`
            : ' Account active; retry password setup link from banner if needed.'
          : createdRes.welcomeEmail.status === 'Sent'
          ? ` Welcome email sent to ${createdRes.user.Email}.`
          : '';
        showToast(
          sandboxNotice ? 'Staff User Created' : 'Staff Login Provisioned',
          `Created ${createdRes.user.Name} (${createdRes.user.UserRoleName}).${setupSummary}`,
          !sandboxNotice &&
            (createdRes.welcomeEmail.status === 'Failed' ||
              (createdRes.onboardingMode === 'email_setup_link' && !createdRes.passwordSetupEmailSent))
            ? 'warning'
            : 'success'
        );
      }
      refreshData();
    } catch (err: any) {
      const mapped = mapFirebaseAuthError(err, FIREBASE_CONFIG.projectId, 'admin_provision');
      setFormErrors([mapped.message || err?.message || 'Unable to save user record.']);
      setFormConsoleUsersUrl(mapped.consoleUsersUrl || null);
    } finally {
      setSubmittingUser(false);
    }
  };

  const handleResendWelcomeEmail = async () => {
    if (!createdCredentials) return;
    setResendingWelcomeEmail(true);
    try {
      const res = await sendStaffWelcomeEmailWorkflow(createdCredentials.user, currentUser, {
        onboardingMode: createdCredentials.onboardingMode,
      });
      setCreatedCredentials(prev => (prev ? { ...prev, welcomeEmail: res } : null));
      showToast(
        res.status === 'Sent'
          ? 'Welcome Email Sent'
          : res.status === 'Sandbox Logged'
          ? 'Welcome Email Logged'
          : 'Welcome Email Failed',
        res.message,
        res.status === 'Failed' ? 'error' : 'success'
      );
      refreshData();
    } finally {
      setResendingWelcomeEmail(false);
    }
  };

  const handleResendPasswordSetupLink = async () => {
    if (!createdCredentials) return;
    const email = createdCredentials.user.Email || createdCredentials.user.email;
    if (!email) return;
    setResendingSetupLink(true);
    try {
      await sendPasswordReset(email);
      setCreatedCredentials(prev =>
        prev ? { ...prev, passwordSetupEmailSent: true, passwordSetupError: undefined } : null
      );
      showToast(
        'Password Setup Link Sent',
        `Sent a fresh password-setup link to ${email}.`,
        'success'
      );
    } catch (err: any) {
      const mapped = mapFirebaseAuthError(err, FIREBASE_CONFIG.projectId);
      setCreatedCredentials(prev =>
        prev ? { ...prev, passwordSetupEmailSent: false, passwordSetupError: mapped.message } : null
      );
      showToast('Send Link Failed', mapped.message, 'error');
    } finally {
      setResendingSetupLink(false);
    }
  };

  const handleExportUsersExcel = () => {
    const filename = exportObjectRecordsToExcel(
      'Staff Users',
      filteredUsers,
      [
        { key: 'Name', label: 'Full Name' },
        { key: 'Email', label: 'Email' },
        { key: 'Username', label: 'Username' },
        { key: 'UserRoleName', label: 'Role' },
        { key: 'ProfileName', label: 'Profile' },
        { key: 'Department', label: 'Department' },
        { key: 'Phone', label: 'Phone' },
        { key: 'IsActive', label: 'Active' },
        { key: 'IsFrozen', label: 'Frozen' },
        { key: 'LastLoginDate', label: 'Last Login' },
      ],
      'SV_CRM_Staff_Users'
    );
    showToast(
      'Staff Directory Exported',
      `Downloaded ${filename} (${filteredUsers.length} staff record${filteredUsers.length === 1 ? '' : 's'}).`,
      'success'
    );
  };

  const copyOnboardingText = async (text: string, field: 'password' | 'message') => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
    } catch {
      // ignore clipboard restrictions
    }
    setCopiedCredentialField(field);
    setTimeout(() => {
      setCopiedCredentialField(prev => (prev === field ? null : prev));
    }, 2200);
  };

  const handleToggleFreeze = async (u: User) => {
    if (!canManageTargetUser(currentUser, u, profiles, permissionSets)) {
      showToast(
        'Access Restricted',
        'Only Super Admins can freeze or unfreeze Super Admin accounts.',
        'warning'
      );
      return;
    }
    if (u.id === currentUser.id && !u.IsFrozen) {
      showToast('Action Blocked', 'You cannot freeze your own active session.', 'error');
      return;
    }
    const updated = repository.toggleUserFreeze(u.id, currentUser);
    if (updated) {
      try {
        await syncStaffUserDirectoryEntry(updated);
        showToast(
          updated.IsFrozen ? 'User Frozen' : 'User Unfrozen',
          `${updated.Name} login & Firestore access is now ${updated.IsFrozen ? 'frozen' : 'restored'}.`,
          updated.IsFrozen ? 'warning' : 'success'
        );
      } catch (err: any) {
        showToast(
          'Directory Sync Warning',
          err?.message || `Updated ${updated.Name} locally, but Firestore directory sync failed.`,
          'error'
        );
      }
      refreshData();
    }
  };

  const handleToggleActive = async (u: User) => {
    if (!canManageTargetUser(currentUser, u, profiles, permissionSets)) {
      showToast(
        'Access Restricted',
        'Only Super Admins can activate or deactivate Super Admin accounts.',
        'warning'
      );
      return;
    }
    if (u.id === currentUser.id && u.IsActive) {
      showToast('Action Blocked', 'You cannot deactivate your own active session.', 'error');
      return;
    }
    const updated = repository.toggleUserActive(u.id, currentUser);
    if (updated) {
      try {
        await syncStaffUserDirectoryEntry(updated);
        showToast(
          updated.IsActive ? 'User Activated' : 'User Deactivated',
          `${updated.Name} is now ${updated.IsActive ? 'Active' : 'Inactive'}.`,
          updated.IsActive ? 'success' : 'info'
        );
      } catch (err: any) {
        showToast(
          'Directory Sync Warning',
          err?.message || `Updated ${updated.Name} locally, but Firestore directory sync failed.`,
          'error'
        );
      }
      refreshData();
    }
  };

  const handleOpenResetPassword = (u: User) => {
    if (!canManageTargetUser(currentUser, u, profiles, permissionSets)) {
      showToast(
        'Access Restricted',
        'Only Super Admins can reset passwords for Super Admin accounts.',
        'warning'
      );
      return;
    }
    setResetModalUser(u);
  };

  const handleConfirmResetPassword = async () => {
    if (!resetModalUser) return;
    const targetEmail = resetModalUser.Email || resetModalUser.email || resetModalUser.Username;
    await sendPasswordReset(targetEmail);
    const result = repository.resetUserPassword(resetModalUser.id, currentUser, {
      requireChangeOnNextLogin: false,
      methodLabel: 'Firebase password setup/reset link sent',
    });
    if (result.success) {
      showToast(
        'Password Link Sent',
        `Emailed a self-service password reset link to ${targetEmail}. No manual password handover needed.`,
        'success'
      );
    }
    setResetModalUser(null);
    refreshData();
  };

  const handleOpenRemoveUser = (u: User) => {
    if (!canManageTargetUser(currentUser, u, profiles, permissionSets)) {
      showToast(
        'Access Restricted',
        'Only Super Admins can remove Super Admin accounts.',
        'warning'
      );
      return;
    }
    if (u.id === currentUser.id) {
      showToast('Action Blocked', 'You cannot remove your own active account.', 'warning');
      return;
    }
    setConfirmDeleteUser(u);
  };

  const handleConfirmRemoveUser = async () => {
    if (!confirmDeleteUser) return;
    setDeletingUser(true);
    try {
      await deleteStaffUser(confirmDeleteUser);
      showToast(
        'User Removed',
        `${confirmDeleteUser.Name} has been removed from the staff directory.`,
        'success'
      );
      if (selectedUserId === confirmDeleteUser.id) {
        setSelectedUserId(null);
      }
      setConfirmDeleteUser(null);
    } catch (err: any) {
      showToast('Remove Failed', err?.message || 'Unable to remove user.', 'error');
    } finally {
      setDeletingUser(false);
    }
  };

  const handlePurgePendingUsers = async () => {
    setRemovingPending(true);
    try {
      const count = await removePendingVerificationUsers();
      showToast(
        'Pending Users Removed',
        count > 0
          ? `Removed ${count} pending verification user(s) from the directory.`
          : 'No pending verification users remain.',
        'success'
      );
    } catch (err: any) {
      showToast('Cleanup Failed', err?.message || 'Unable to remove pending users.', 'error');
    } finally {
      setRemovingPending(false);
    }
  };

  const handleTogglePermissionSetDraft = (psId: string) => {
    setDraftPermissionSets(prev =>
      prev.includes(psId) ? prev.filter(id => id !== psId) : [...prev, psId]
    );
  };

  const handleSavePermissionSets = () => {
    if (!selectedUser) return;
    if (!canManageTargetUser(currentUser, selectedUser, profiles, permissionSets)) {
      showToast(
        'Access Restricted',
        'Only Super Admins can update permission sets on Super Admin accounts.',
        'warning'
      );
      return;
    }
    repository.assignPermissionSetsToUser(selectedUser.id, draftPermissionSets, currentUser);
    showToast(
      'Permission Sets Updated',
      `Saved ${draftPermissionSets.length} permission set(s) for ${selectedUser.Name}.`,
      'success'
    );
    refreshData();
  };

  const wrapShell = (content: React.ReactNode) => {
    if (!standalone) return <>{content}</>;
    return (
      <div className="max-w-7xl mx-auto p-6 space-y-4">
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Administration / User Management
            </p>
            <h1 className="text-lg font-bold text-slate-900 mt-0.5 flex items-center gap-2">
              <UsersIcon className="w-5 h-5 text-[#1E5BC6]" />
              <span>Team &amp; User Access Governance</span>
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportUsersExcel}
              className="px-3 py-1.5 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-xs rounded flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Export Excel (.xlsx)</span>
            </button>
            {isSuperAdminActor && onOpenSetup && (
              <button
                type="button"
                onClick={onOpenSetup}
                className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs rounded flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Settings className="w-3.5 h-3.5 text-slate-500" />
                <span>Open Setup Console</span>
              </button>
            )}
            <button
              type="button"
              onClick={openCreateModal}
              className="px-3.5 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold text-xs rounded shadow-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>New User</span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">{content}</div>
      </div>
    );
  };

  // USER DETAIL VIEW
  if (selectedUser) {
    const effective = getEffectiveUserPermissions(selectedUser, profiles, permissionSets);
    const canManageSelected = canManageTargetUser(
      currentUser,
      selectedUser,
      profiles,
      permissionSets
    );

    return wrapShell(
      <div className="space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedUserId(null)}
              className="px-2.5 py-1.5 border border-slate-300 rounded hover:bg-slate-50 text-slate-700 font-semibold flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Users</span>
            </button>
            <img
              src={selectedUser.avatar}
              alt={selectedUser.Name}
              className="w-10 h-10 rounded-full object-cover border border-slate-200"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">{selectedUser.Name}</h3>
                {selectedUser.IsActive ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Active
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-300">
                    Inactive
                  </span>
                )}
                {selectedUser.IsFrozen && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                    Frozen
                  </span>
                )}
              </div>
              <p className="text-slate-500">
                {selectedUser.Username} · {selectedUser.UserRoleName} · {selectedUser.ProfileName}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!canManageSelected ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-semibold">
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                <span>Protected Super Admin Account</span>
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => openEditModal(selectedUser)}
                  className="px-3 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-semibold rounded flex items-center gap-1.5"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit User</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenResetPassword(selectedUser)}
                  className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded flex items-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#1E5BC6]" />
                  <span>Reset Password</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleFreeze(selectedUser)}
                  disabled={selectedUser.id === currentUser.id && !selectedUser.IsFrozen}
                  className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Snowflake className="w-3.5 h-3.5 text-sky-600" />
                  <span>{selectedUser.IsFrozen ? 'Unfreeze' : 'Freeze'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleActive(selectedUser)}
                  disabled={selectedUser.id === currentUser.id && selectedUser.IsActive}
                  className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Power className="w-3.5 h-3.5 text-amber-600" />
                  <span>{selectedUser.IsActive ? 'Deactivate' : 'Activate'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenRemoveUser(selectedUser)}
                  disabled={selectedUser.id === currentUser.id}
                  className="px-3 py-1.5 border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold rounded flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* SALESFORCE USER DETAIL GRID */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/50">
            <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px] border-b border-slate-200 pb-1.5">
              General Information
            </h4>
            <dl className="grid grid-cols-2 gap-y-2.5 gap-x-4">
              <div><dt className="text-slate-400">First Name</dt><dd className="font-semibold text-slate-900">{selectedUser.FirstName}</dd></div>
              <div><dt className="text-slate-400">Last Name</dt><dd className="font-semibold text-slate-900">{selectedUser.LastName}</dd></div>
              <div><dt className="text-slate-400">Alias</dt><dd className="font-mono font-semibold text-slate-900">{selectedUser.Alias}</dd></div>
              <div><dt className="text-slate-400">Username</dt><dd className="font-mono text-slate-800 break-words">{selectedUser.Username}</dd></div>
              <div><dt className="text-slate-400">Email</dt><dd className="text-slate-800 break-words">{selectedUser.Email}</dd></div>
              <div><dt className="text-slate-400">Phone</dt><dd className="font-mono text-slate-800">{selectedUser.Phone || '-'}</dd></div>
              <div><dt className="text-slate-400">Title</dt><dd className="text-slate-800">{selectedUser.Title || '-'}</dd></div>
              <div><dt className="text-slate-400">Department</dt><dd className="text-slate-800">{selectedUser.Department || '-'}</dd></div>
            </dl>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/50">
            <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px] border-b border-slate-200 pb-1.5">
              Role, Profile, Hierarchy & Locale (No License Required)
            </h4>
            <dl className="grid grid-cols-2 gap-y-2.5 gap-x-4">
              <div><dt className="text-slate-400">Role</dt><dd className="font-semibold text-[#1E5BC6]">{selectedUser.UserRoleName}</dd></div>
              <div><dt className="text-slate-400">Profile</dt><dd className="font-semibold text-slate-900">{selectedUser.ProfileName}</dd></div>
              <div><dt className="text-slate-400">Manager</dt><dd className="text-slate-800">{selectedUser.ManagerName || 'None (Top Level)'}</dd></div>
              <div><dt className="text-slate-400">Login Eligibility</dt><dd className="font-semibold text-slate-800">{effective.canLogin ? 'Allowed' : 'Blocked'}</dd></div>
              <div><dt className="text-slate-400">Time Zone</dt><dd className="text-slate-800">{selectedUser.TimeZoneSidKey}</dd></div>
              <div><dt className="text-slate-400">Locale</dt><dd className="text-slate-800">{selectedUser.LocaleSidKey}</dd></div>
              <div><dt className="text-slate-400">Language</dt><dd className="text-slate-800">{selectedUser.LanguageLocaleKey || 'en_US'}</dd></div>
              <div><dt className="text-slate-400">Last Login</dt><dd className="font-mono text-slate-700 tabular-nums">{selectedUser.LastLoginDate}</dd></div>
              <div>
                <dt className="text-slate-400">Password Status</dt>
                <dd className="font-semibold text-slate-800">
                  Active
                  {selectedUser.LastPasswordResetDate
                    ? ` (Last handover ${selectedUser.LastPasswordResetDate.slice(0, 16)})`
                    : ''}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* PERMISSION SET ASSIGNMENTS */}
        <div className="border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <div>
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#1E5BC6]" />
                <span>Permission Set Assignments ({draftPermissionSets.length})</span>
              </h4>
              <p className="text-[11px] text-slate-500">Grant additional object or system permissions without changing the user&apos;s base Profile.</p>
            </div>
            {canManageSelected && (
              <button
                type="button"
                onClick={handleSavePermissionSets}
                className="px-3 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save Assignments</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {permissionSets.map(ps => {
              const checked = draftPermissionSets.includes(ps.id);
              return (
                <label
                  key={ps.id}
                  className={`p-3 rounded border flex items-start gap-2.5 transition-colors ${
                    canManageSelected ? 'cursor-pointer' : 'opacity-75 cursor-not-allowed'
                  } ${
                    checked ? 'bg-blue-50/60 border-[#1E5BC6]' : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!canManageSelected}
                    onChange={() => handleTogglePermissionSetDraft(ps.id)}
                    className="mt-0.5 rounded border-slate-300 text-[#1E5BC6]"
                  />
                  <div>
                    <p className="font-bold text-slate-900">{ps.Label}</p>
                    <p className="text-[11px] text-slate-500">{ps.Description}</p>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* EFFECTIVE PERMISSIONS MATRIX */}
        <div className="border border-slate-200 rounded-lg p-4 space-y-3">
          <h4 className="font-bold text-slate-900 border-b border-slate-200 pb-2">
            Effective Object & System Permissions (Profile + Permission Sets)
          </h4>
          <div className="flex flex-wrap gap-2 pb-2">
            {Object.entries(effective.systemPermissions).map(([permKey, enabled]) => (
              <span
                key={permKey}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold border ${
                  enabled
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-50 text-slate-400 border-slate-200'
                }`}
              >
                {permKey}: {enabled ? 'Enabled' : 'No'}
              </span>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="p-2 font-bold">Object</th>
                  <th className="p-2 font-bold text-center">Read</th>
                  <th className="p-2 font-bold text-center">Create</th>
                  <th className="p-2 font-bold text-center">Edit</th>
                  <th className="p-2 font-bold text-center">Delete</th>
                  <th className="p-2 font-bold text-center">View All</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {USER_MANAGED_OBJECTS.map(objKey => {
                  const p = effective.objectPermissions[objKey];
                  return (
                    <tr key={objKey} className="hover:bg-slate-50">
                      <td className="p-2 font-semibold text-slate-800">{objKey}</td>
                      <td className="p-2 text-center">{p?.read ? 'Yes' : '-'}</td>
                      <td className="p-2 text-center">{p?.create ? 'Yes' : '-'}</td>
                      <td className="p-2 text-center">{p?.edit ? 'Yes' : '-'}</td>
                      <td className="p-2 text-center">{p?.delete ? 'Yes' : '-'}</td>
                      <td className="p-2 text-center">{p?.viewAll ? 'Yes' : '-'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* EDIT MODAL */}
        {isModalOpen && (
          <UserFormModal
            isEdit={Boolean(editingUserId)}
            editingUserHasAuth={Boolean(
              editingUserId && users.find(u => u.id === editingUserId)?.firebaseUid
            )}
            form={form}
            onboardingMode={onboardingMode}
            initialPassword={initialPassword}
            submitting={submittingUser}
            errors={formErrors}
            consoleUsersUrl={formConsoleUsersUrl}
            roles={assignableRoles}
            profiles={assignableProfiles}
            users={users}
            editingUserId={editingUserId}
            isSuperAdminActor={isSuperAdminActor}
            onClose={() => !submittingUser && setIsModalOpen(false)}
            onSubmit={handleSubmitForm}
            onFirstOrLastChange={handleFirstOrLastChange}
            onEmailChange={handleEmailChange}
            onRoleChange={handleRoleChange}
            onChangeField={(field, val) => setForm(prev => ({ ...prev, [field]: val }))}
            onChangeOnboardingMode={setOnboardingMode}
            onChangeInitialPassword={setInitialPassword}
            onRegeneratePassword={() => setInitialPassword(generateTemporaryPassword(12))}
            onAliasManualEdit={val => {
              setAliasManuallyEdited(true);
              setForm(prev => ({ ...prev, Alias: val }));
            }}
            onUsernameManualEdit={val => {
              setUsernameManuallyEdited(true);
              setForm(prev => ({ ...prev, Username: val }));
            }}
          />
        )}

        {/* RESET PASSWORD MODAL */}
        {resetModalUser && (
          <ResetPasswordModal
            user={resetModalUser}
            onClose={() => setResetModalUser(null)}
            onConfirm={handleConfirmResetPassword}
          />
        )}

        {/* REMOVE USER CONFIRMATION MODAL */}
        {confirmDeleteUser && (
          <RemoveUserConfirmModal
            user={confirmDeleteUser}
            deleting={deletingUser}
            onClose={() => !deletingUser && setConfirmDeleteUser(null)}
            onConfirm={handleConfirmRemoveUser}
          />
        )}
      </div>
    );
  }

  // USERS LIST & AUDIT WORKSPACE VIEW
  return wrapShell(
    <div className="space-y-4 text-xs">
      {/* KPI STAT STRIP (TABULAR NUMBERS, SINGLE ELEVATION) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="border border-slate-200 rounded-lg px-3.5 py-2.5 bg-slate-50/70">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total Users</p>
          <p className="text-lg font-bold text-slate-900 tabular-nums font-mono mt-0.5">{users.length}</p>
        </div>
        <div className="border border-slate-200 rounded-lg px-3.5 py-2.5 bg-white">
          <p className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider">Active</p>
          <p className="text-lg font-bold text-emerald-700 tabular-nums font-mono mt-0.5">{activeCount}</p>
        </div>
        <div className="border border-slate-200 rounded-lg px-3.5 py-2.5 bg-white">
          <p className="text-[11px] font-semibold text-sky-700 uppercase tracking-wider">Frozen</p>
          <p className="text-lg font-bold text-sky-700 tabular-nums font-mono mt-0.5">{frozenCount}</p>
        </div>
        <div className="border border-slate-200 rounded-lg px-3.5 py-2.5 bg-white">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Inactive</p>
          <p className="text-lg font-bold text-slate-700 tabular-nums font-mono mt-0.5">{inactiveCount}</p>
        </div>
      </div>

      {/* CONDITIONAL CLEANUP BANNER FOR ANY LEGACY PENDING VERIFICATION USERS */}
      {pendingVerificationUsers.length > 0 && (
        <div
          role="status"
          className="px-3.5 py-2.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-950 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>{pendingVerificationUsers.length} user(s)</strong> are in pending verification
              status and can be removed from the directory.
            </span>
          </div>
          <button
            type="button"
            disabled={removingPending}
            onClick={handlePurgePendingUsers}
            className="px-3 py-1 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold rounded text-[11px] flex items-center gap-1.5 whitespace-nowrap"
          >
            {removingPending ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Removing...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-3 h-3" />
                <span>Remove Pending Users ({pendingVerificationUsers.length})</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* GOVERNANCE SCOPE NOTICE FOR ADMIN */}
      {!isSuperAdminActor && (
        <div className="px-3.5 py-2.5 rounded-lg border border-blue-200 bg-blue-50/70 text-slate-700 flex items-center gap-2 text-[11px]">
          <Shield className="w-4 h-4 text-[#1E5BC6] shrink-0" />
          <span>
            <strong className="text-slate-900">Admin Governance Active:</strong> You can create, edit, freeze, activate, remove, and issue password handovers for{' '}
            <strong>Admin</strong>, <strong>Counsellor</strong>, and <strong>Sales Executive</strong> users.{' '}
            <strong>Super Admin</strong> accounts and full platform Setup remain protected.
          </span>
        </div>
      )}

      {/* SUB-TAB HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2" role="tablist" aria-label="User Management Views">
          <button
            type="button"
            role="tab"
            aria-selected={workspaceTab === 'directory'}
            onClick={() => setWorkspaceTab('directory')}
            className={`px-3 py-1.5 rounded font-bold text-xs flex items-center gap-1.5 transition-colors ${
              workspaceTab === 'directory'
                ? 'bg-[#1E5BC6] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <UsersIcon className="w-3.5 h-3.5" />
            <span>Users Directory ({users.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspaceTab === 'audit'}
            onClick={() => setWorkspaceTab('audit')}
            className={`px-3 py-1.5 rounded font-bold text-xs flex items-center gap-1.5 transition-colors ${
              workspaceTab === 'audit'
                ? 'bg-[#1E5BC6] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>User &amp; Password Audit Log ({userAuditLogs.length})</span>
          </button>
        </div>

        {!standalone && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportUsersExcel}
              className="px-3 py-2 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-xs rounded flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="px-3.5 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold text-xs rounded shadow-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>New User</span>
            </button>
          </div>
        )}
      </div>

      {/* NEW STAFF ONBOARDING CONFIRMATION BANNER */}
      {createdCredentials && (
        <div
          role="status"
          className="p-4 rounded-lg border border-emerald-300 bg-emerald-50/80 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-emerald-950 text-xs">
                  Staff Login Created for {createdCredentials.user.Name} ({createdCredentials.user.UserRoleName})
                </p>
                <p className="text-[11px] text-emerald-900 mt-0.5">
                  {createdCredentials.onboardingMode === 'email_setup_link'
                    ? 'Self-service password setup enabled—your team member sets their own password directly from their inbox link with zero manual password sharing.'
                    : 'Manual password mode used. Share the initial password below personally; passwords are never included in welcome emails.'}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                  {createdCredentials.onboardingMode === 'email_setup_link' && (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold border ${
                        createdCredentials.passwordSetupEmailSent || (isAuthBypassed && !firebaseUser)
                          ? 'bg-white text-emerald-800 border-emerald-300'
                          : 'bg-amber-50 text-amber-900 border-amber-300'
                      }`}
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>
                        {isAuthBypassed && !firebaseUser
                          ? 'Auth Bypassed — Ready in Top Role Switcher'
                          : createdCredentials.passwordSetupEmailSent
                          ? `Set Password Link Sent to ${createdCredentials.user.Email}`
                          : `Password link failed: ${createdCredentials.passwordSetupError || 'Retry below'}`}
                      </span>
                    </span>
                  )}
                  {createdCredentials.onboardingMode === 'email_setup_link' &&
                    !createdCredentials.passwordSetupEmailSent &&
                    !(isAuthBypassed && !firebaseUser) && (
                      <button
                        type="button"
                        disabled={resendingSetupLink}
                        onClick={() => void handleResendPasswordSetupLink()}
                        className="px-2 py-0.5 rounded border border-amber-400 bg-white hover:bg-amber-50 text-amber-950 font-semibold text-[11px] inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${resendingSetupLink ? 'animate-spin' : ''}`}
                        />
                        <span>
                          {resendingSetupLink ? 'Sending...' : 'Retry Password Link'}
                        </span>
                      </button>
                    )}
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold border ${
                      createdCredentials.welcomeEmail.status === 'Sent'
                        ? 'bg-white text-emerald-800 border-emerald-300'
                        : createdCredentials.welcomeEmail.status === 'Failed'
                        ? 'bg-rose-50 text-rose-800 border-rose-300'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    <Mail className="w-3 h-3" />
                    <span>{createdCredentials.welcomeEmail.message}</span>
                  </span>
                  {(createdCredentials.welcomeEmail.status === 'Failed' ||
                    createdCredentials.welcomeEmail.status === 'Skipped') && (
                    <button
                      type="button"
                      disabled={resendingWelcomeEmail}
                      onClick={() => void handleResendWelcomeEmail()}
                      className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-[11px] inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${resendingWelcomeEmail ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {resendingWelcomeEmail ? 'Sending...' : 'Send Welcome Email'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCreatedCredentials(null)}
              aria-label="Dismiss credentials banner"
              className="text-emerald-700 hover:text-emerald-900 p-1 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {createdCredentials.onboardingMode === 'manual_handover' &&
            createdCredentials.temporaryPassword && (
              <div className="flex flex-wrap items-center gap-2 bg-white border border-emerald-200 rounded p-2.5">
                <div className="text-[11px]">
                  <span className="text-slate-500">Login Email: </span>
                  <span className="font-mono font-bold text-slate-900">{createdCredentials.user.Email}</span>
                </div>
                <span className="text-slate-300">|</span>
                <div className="text-[11px]">
                  <span className="text-slate-500">Password: </span>
                  <span className="font-mono font-bold text-slate-900 select-all">
                    {createdCredentials.temporaryPassword}
                  </span>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      copyOnboardingText(createdCredentials.temporaryPassword || '', 'password')
                    }
                    className="px-2.5 py-1 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold rounded text-[11px] flex items-center gap-1"
                  >
                    {copiedCredentialField === 'password' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span className="text-emerald-700">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Password</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copyOnboardingText(
                        formatPasswordOnboardingMessage(
                          createdCredentials.user,
                          createdCredentials.temporaryPassword || '',
                          false
                        ),
                        'message'
                      )
                    }
                    className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded text-[11px] flex items-center gap-1"
                  >
                    {copiedCredentialField === 'message' ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Message Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Handover Message</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
        </div>
      )}

      {workspaceTab === 'directory' ? (
        <>
          {/* FILTER BAR */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="user-view-select" className="font-semibold text-slate-600">
                View:
              </label>
              <select
                id="user-view-select"
                value={viewFilter}
                onChange={e => setViewFilter(e.target.value as UserFilterView)}
                className="p-1.5 bg-slate-50 border border-slate-300 rounded font-semibold text-slate-800"
              >
                <option value="all">All Users ({users.length})</option>
                <option value="active">Active Users ({activeCount})</option>
                <option value="frozen">Frozen Users ({frozenCount})</option>
                <option value="inactive">Inactive Users ({inactiveCount})</option>
                <option value="admins">Admins &amp; Super Admins</option>
              </select>
            </div>

            <div className="relative min-w-[240px] flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
              <input
                type="text"
                aria-label="Search users"
                placeholder="Search name, username, role..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs focus:bg-white focus:ring-2 focus:ring-[#1E5BC6]"
              />
            </div>
          </div>

          {/* USERS DATA TABLE */}
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <th className="px-2.5 py-2.5">Full Name &amp; Username</th>
                  <th className="px-2 py-2.5">Alias</th>
                  <th className="px-2 py-2.5">Role &amp; Profile</th>
                  <th className="px-2 py-2.5">Manager</th>
                  <th className="px-2 py-2.5">Status</th>
                  <th className="px-2 py-2.5 whitespace-nowrap">Last Login</th>
                  <th className="px-2.5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-500 space-y-2">
                      <p className="font-semibold text-slate-700">No users match the selected filter criteria.</p>
                      <button
                        type="button"
                        onClick={() => {
                          setViewFilter('all');
                          setSearchQuery('');
                        }}
                        className="px-3 py-1 border border-slate-300 rounded bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                      >
                        Reset Filters
                      </button>
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map(u => {
                    const canManageRow = canManageTargetUser(
                      currentUser,
                      u,
                      profiles,
                      permissionSets
                    );
                    return (
                      <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-2.5 py-2">
                          <div className="flex items-center gap-2">
                            <img
                              src={u.avatar}
                              alt={u.Name}
                              className="w-7 h-7 rounded-full object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => openUserDetail(u)}
                                className="font-bold text-[#1E5BC6] hover:underline text-left"
                              >
                                {u.Name}
                              </button>
                              <p
                                className="text-[11px] font-mono text-slate-500 truncate max-w-[220px]"
                                title={u.Username}
                              >
                                {u.Username}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-2 font-mono text-slate-700 whitespace-nowrap tabular-nums">
                          {u.Alias}
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-0.5">
                            <span className="font-semibold text-[#1E5BC6] bg-blue-50 px-1.5 py-0.5 rounded text-[11px]">
                              {u.UserRoleName}
                            </span>
                            <span className="text-[11px] text-slate-500">{u.ProfileName}</span>
                          </div>
                        </td>
                        <td className="px-2 py-2 text-slate-600 whitespace-nowrap">
                          {u.ManagerName || '-'}
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                u.IsActive
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-300'
                              }`}
                            >
                              {u.IsActive ? 'Active' : 'Inactive'}
                            </span>
                            {u.IsFrozen && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                                Frozen
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-2 py-2 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                          {u.LastLoginDate === 'Never' ? 'Never' : u.LastLoginDate.slice(0, 16)}
                        </td>
                        <td className="px-2.5 py-2 text-right whitespace-nowrap">
                          {!canManageRow ? (
                            <span
                              title="Super Admin accounts can only be modified by a Super Admin"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-500 text-[11px] font-semibold"
                            >
                              <Lock className="w-3 h-3" />
                              <span>Protected</span>
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(u)}
                                aria-label={`Edit ${u.Name}`}
                                title="Edit User"
                                className="px-1.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200/70 rounded"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenResetPassword(u)}
                                aria-label={`Password Handover for ${u.Name}`}
                                title="Issue Password Handover"
                                className="px-1.5 py-1 text-[11px] font-semibold text-[#1E5BC6] hover:bg-blue-50 rounded"
                              >
                                Password Handover
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleFreeze(u)}
                                disabled={u.id === currentUser.id && !u.IsFrozen}
                                aria-label={`${u.IsFrozen ? 'Unfreeze' : 'Freeze'} ${u.Name}`}
                                className="px-1.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-50 rounded disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                {u.IsFrozen ? 'Unfreeze' : 'Freeze'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleActive(u)}
                                disabled={u.id === currentUser.id && u.IsActive}
                                aria-label={`${u.IsActive ? 'Deactivate' : 'Activate'} ${u.Name}`}
                                className="px-1.5 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-50 rounded disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                {u.IsActive ? 'Deactivate' : 'Activate'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenRemoveUser(u)}
                                disabled={u.id === currentUser.id}
                                aria-label={`Remove ${u.Name}`}
                                title="Remove User"
                                className="px-1.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 rounded disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                Remove
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        /* USER & PASSWORD AUDIT LOG SUB-VIEW */
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: 'All Events' },
                  { id: 'PASSWORD_RESET', label: 'Password Handovers' },
                  { id: 'CREATE', label: 'User Created' },
                  { id: 'DELETE', label: 'Removed Users' },
                  { id: 'UPDATE', label: 'Updates & Status' },
                ] as { id: AuditEventFilter; label: string }[]
              ).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAuditEventFilter(opt.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors ${
                    auditEventFilter === opt.id
                      ? 'bg-[#0B2545] text-white border-[#0B2545]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[240px] flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
              <input
                type="text"
                aria-label="Search user audit logs"
                placeholder="Search actor or audit summary..."
                value={auditSearchQuery}
                onChange={e => setAuditSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs focus:bg-white focus:ring-2 focus:ring-[#1E5BC6]"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <th className="px-3 py-2.5">Timestamp (IST)</th>
                  <th className="px-3 py-2.5">Actor</th>
                  <th className="px-3 py-2.5">Event</th>
                  <th className="px-3 py-2.5">Field</th>
                  <th className="px-3 py-2.5">Masked Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400">
                      No user administration or password reset events recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredAuditLogs.map(log => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">
                        {log.userName}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                            log.action === 'PASSWORD_RESET'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : log.action === 'DELETE'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : log.action === 'CREATE'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-blue-50 text-[#1E5BC6] border-blue-200'
                          }`}
                        >
                          {log.action}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {log.fieldChanged || '-'}
                      </td>
                      <td className="px-3 py-2 text-slate-700">
                        {log.newValue || log.oldValue || '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CREATE / EDIT USER MODAL */}
      {isModalOpen && (
        <UserFormModal
          isEdit={Boolean(editingUserId)}
          editingUserHasAuth={Boolean(
            editingUserId && users.find(u => u.id === editingUserId)?.firebaseUid
          )}
          form={form}
          onboardingMode={onboardingMode}
          initialPassword={initialPassword}
          submitting={submittingUser}
          errors={formErrors}
          consoleUsersUrl={formConsoleUsersUrl}
          roles={assignableRoles}
          profiles={assignableProfiles}
          users={users}
          editingUserId={editingUserId}
          isSuperAdminActor={isSuperAdminActor}
          onClose={() => !submittingUser && setIsModalOpen(false)}
          onSubmit={handleSubmitForm}
          onFirstOrLastChange={handleFirstOrLastChange}
          onEmailChange={handleEmailChange}
          onRoleChange={handleRoleChange}
          onChangeField={(field, val) => setForm(prev => ({ ...prev, [field]: val }))}
          onChangeOnboardingMode={setOnboardingMode}
          onChangeInitialPassword={setInitialPassword}
          onRegeneratePassword={() => setInitialPassword(generateTemporaryPassword(12))}
          onAliasManualEdit={val => {
            setAliasManuallyEdited(true);
            setForm(prev => ({ ...prev, Alias: val }));
          }}
          onUsernameManualEdit={val => {
            setUsernameManuallyEdited(true);
            setForm(prev => ({ ...prev, Username: val }));
          }}
        />
      )}

      {/* RESET PASSWORD MODAL */}
      {resetModalUser && (
        <ResetPasswordModal
          user={resetModalUser}
          onClose={() => setResetModalUser(null)}
          onConfirm={handleConfirmResetPassword}
        />
      )}

      {/* REMOVE USER CONFIRMATION MODAL */}
      {confirmDeleteUser && (
        <RemoveUserConfirmModal
          user={confirmDeleteUser}
          deleting={deletingUser}
          onClose={() => !deletingUser && setConfirmDeleteUser(null)}
          onConfirm={handleConfirmRemoveUser}
        />
      )}
    </div>
  );
};

interface UserFormModalProps {
  isEdit: boolean;
  editingUserHasAuth: boolean;
  form: UserFormState;
  onboardingMode: StaffOnboardingMode;
  initialPassword: string;
  submitting: boolean;
  errors: string[];
  consoleUsersUrl?: string | null;
  roles: ReturnType<typeof repository.getRoles>;
  profiles: ReturnType<typeof repository.getProfiles>;
  users: User[];
  editingUserId: string | null;
  isSuperAdminActor: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onFirstOrLastChange: (field: 'FirstName' | 'LastName', value: string) => void;
  onEmailChange: (value: string) => void;
  onRoleChange: (roleName: string) => void;
  onChangeField: (field: keyof UserFormState, value: any) => void;
  onChangeOnboardingMode: (mode: StaffOnboardingMode) => void;
  onChangeInitialPassword: (value: string) => void;
  onRegeneratePassword: () => void;
  onAliasManualEdit: (val: string) => void;
  onUsernameManualEdit: (val: string) => void;
}

const UserFormModal: React.FC<UserFormModalProps> = ({
  isEdit,
  editingUserHasAuth,
  form,
  onboardingMode,
  initialPassword,
  submitting,
  errors,
  consoleUsersUrl,
  roles,
  profiles,
  users,
  editingUserId,
  isSuperAdminActor,
  onClose,
  onSubmit,
  onFirstOrLastChange,
  onEmailChange,
  onRoleChange,
  onChangeField,
  onChangeOnboardingMode,
  onChangeInitialPassword,
  onRegeneratePassword,
  onAliasManualEdit,
  onUsernameManualEdit,
}) => {
  const roleSummary = ROLE_ACCESS_SUMMARY[form.UserRoleName];
  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-modal-title"
        className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-200 max-h-[90vh] flex flex-col"
      >
        <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between">
          <div>
            <h3 id="user-modal-title" className="font-bold text-base">
              {isEdit ? `Edit User: ${form.FirstName} ${form.LastName}` : 'New User (No License Required)'}
            </h3>
            <p className="text-[11px] text-slate-300">
              Standard Salesforce User record — Role & Profile assigned without license limits.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close User Modal" className="text-slate-300 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-5 space-y-4 overflow-y-auto text-xs">
          {errors.length > 0 && (
            <div role="alert" className="p-3 bg-rose-50 border border-rose-200 rounded text-rose-800 space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-rose-600" />
                <span>Please resolve the following validation errors:</span>
              </div>
              <ul className="list-disc pl-5">
                {errors.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
              {consoleUsersUrl && (
                <a
                  href={consoleUsersUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#1E5BC6] hover:underline pl-5"
                >
                  <span>Open Firebase Console Authentication Users</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {/* GENERAL INFORMATION */}
          <div className="border border-slate-200 rounded p-3.5 space-y-3 bg-slate-50/50">
            <h4 className="font-bold text-[11px] uppercase tracking-wider text-slate-600">General Information</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="uf-first-name" className="block font-semibold text-slate-700 mb-1">First Name *</label>
                <input
                  id="uf-first-name"
                  type="text"
                  value={form.FirstName}
                  onChange={e => onFirstOrLastChange('FirstName', e.target.value)}
                  className="w-full p-2 bg-white border border-slate-300 rounded"
                  required
                />
              </div>
              <div>
                <label htmlFor="uf-last-name" className="block font-semibold text-slate-700 mb-1">Last Name *</label>
                <input
                  id="uf-last-name"
                  type="text"
                  value={form.LastName}
                  onChange={e => onFirstOrLastChange('LastName', e.target.value)}
                  className="w-full p-2 bg-white border border-slate-300 rounded"
                  required
                />
              </div>
              <div>
                <label htmlFor="uf-email" className="block font-semibold text-slate-700 mb-1">Email *</label>
                <input
                  id="uf-email"
                  type="email"
                  value={form.Email}
                  disabled={isEdit && editingUserHasAuth}
                  onChange={e => onEmailChange(e.target.value)}
                  placeholder="name@svprofessionals.in"
                  className="w-full p-2 bg-white border border-slate-300 rounded disabled:bg-slate-100 disabled:text-slate-600"
                  required
                />
                {isEdit && editingUserHasAuth && (
                  <p className="text-[10px] text-slate-500 mt-1">
                    Email is bound to this user&apos;s Firebase sign-in login.
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="uf-username" className="block font-semibold text-slate-700 mb-1">Username *</label>
                <input
                  id="uf-username"
                  type="text"
                  value={form.Username}
                  onChange={e => onUsernameManualEdit(e.target.value)}
                  placeholder="name@svprofessionals.in"
                  className="w-full p-2 bg-white border border-slate-300 rounded font-mono"
                  required
                />
              </div>
              <div>
                <label htmlFor="uf-alias" className="block font-semibold text-slate-700 mb-1">Alias (max 8 chars)</label>
                <input
                  id="uf-alias"
                  type="text"
                  maxLength={8}
                  value={form.Alias}
                  onChange={e => onAliasManualEdit(e.target.value)}
                  className="w-full p-2 bg-white border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label htmlFor="uf-phone" className="block font-semibold text-slate-700 mb-1">Phone (+91)</label>
                <input
                  id="uf-phone"
                  type="tel"
                  value={form.Phone}
                  onChange={e => onChangeField('Phone', e.target.value)}
                  placeholder="+91 98201 55112"
                  className="w-full p-2 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label htmlFor="uf-title" className="block font-semibold text-slate-700 mb-1">Title</label>
                <input
                  id="uf-title"
                  type="text"
                  value={form.Title}
                  onChange={e => onChangeField('Title', e.target.value)}
                  placeholder="e.g. Senior Admissions Counsellor"
                  className="w-full p-2 bg-white border border-slate-300 rounded"
                />
              </div>
              <div>
                <label htmlFor="uf-dept" className="block font-semibold text-slate-700 mb-1">Department</label>
                <input
                  id="uf-dept"
                  type="text"
                  value={form.Department}
                  onChange={e => onChangeField('Department', e.target.value)}
                  className="w-full p-2 bg-white border border-slate-300 rounded"
                />
              </div>
            </div>
          </div>

          {/* ROLE, PROFILE & MANAGER (NO LICENSE FIELD) */}
          <div className="border border-slate-200 rounded p-3.5 space-y-3 bg-slate-50/50">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-[11px] uppercase tracking-wider text-slate-600">
                Role, Profile &amp; Hierarchy
              </h4>
              {!isSuperAdminActor && (
                <span className="text-[10px] font-semibold text-slate-500">
                  Super Admin role restricted to Super Admins
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="uf-role" className="block font-semibold text-slate-700 mb-1">Role</label>
                <select
                  id="uf-role"
                  value={form.UserRoleName}
                  onChange={e => onRoleChange(e.target.value)}
                  className="w-full p-2 bg-white border border-slate-300 rounded"
                >
                  {roles.map(r => (
                    <option key={r.id} value={r.Name}>{r.Name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="uf-profile" className="block font-semibold text-slate-700 mb-1">Profile</label>
                <select
                  id="uf-profile"
                  value={form.ProfileName}
                  onChange={e => onChangeField('ProfileName', e.target.value)}
                  className="w-full p-2 bg-white border border-slate-300 rounded"
                >
                  {profiles.map(p => (
                    <option key={p.id} value={p.Name}>{p.Name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="uf-manager" className="block font-semibold text-slate-700 mb-1">Manager</label>
                <select
                  id="uf-manager"
                  value={form.ManagerId}
                  onChange={e => onChangeField('ManagerId', e.target.value)}
                  className="w-full p-2 bg-white border border-slate-300 rounded"
                >
                  <option value="">-- None --</option>
                  {users
                    .filter(u => u.id !== editingUserId)
                    .map(u => (
                      <option key={u.id} value={u.id}>{u.Name} ({u.UserRoleName})</option>
                    ))}
                </select>
              </div>
            </div>
            {roleSummary && (
              <div className="p-2.5 rounded bg-blue-50/70 border border-blue-200 text-[11px] text-slate-700">
                <span className="font-bold text-[#1E5BC6]">{form.UserRoleName} Scope: </span>
                <span>{roleSummary}</span>
              </div>
            )}
          </div>

          {/* LOCALE & STATUS */}
          <div className="border border-slate-200 rounded p-3.5 space-y-3 bg-slate-50/50">
            <h4 className="font-bold text-[11px] uppercase tracking-wider text-slate-600">Locale & Access</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <div>
                <label htmlFor="uf-tz" className="block font-semibold text-slate-700 mb-1">Time Zone</label>
                <select
                  id="uf-tz"
                  value={form.TimeZoneSidKey}
                  onChange={e => onChangeField('TimeZoneSidKey', e.target.value)}
                  className="w-full p-2 bg-white border border-slate-300 rounded"
                >
                  {SALESFORCE_USER_TIMEZONES.map(tz => (
                    <option key={tz} value={tz}>{tz}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="uf-locale" className="block font-semibold text-slate-700 mb-1">Locale</label>
                <select
                  id="uf-locale"
                  value={form.LocaleSidKey}
                  onChange={e => onChangeField('LocaleSidKey', e.target.value)}
                  className="w-full p-2 bg-white border border-slate-300 rounded"
                >
                  {SALESFORCE_USER_LOCALES.map(loc => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="uf-lang" className="block font-semibold text-slate-700 mb-1">Language</label>
                <select
                  id="uf-lang"
                  value={form.LanguageLocaleKey}
                  onChange={e => onChangeField('LanguageLocaleKey', e.target.value)}
                  className="w-full p-2 bg-white border border-slate-300 rounded"
                >
                  {SALESFORCE_USER_LANGUAGES.map(lang => (
                    <option key={lang} value={lang}>{lang}</option>
                  ))}
                </select>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={form.IsActive}
                onChange={e => onChangeField('IsActive', e.target.checked)}
                className="rounded border-slate-300 text-[#1E5BC6]"
              />
              <span>Active User (Allow login & record assignment)</span>
            </label>
          </div>

          {/* PASSWORD ONBOARDING METHOD (NEW STAFF ONLY — DEFAULT ZERO MANUAL SHARING) */}
          {!isEdit && (
            <div className="border border-blue-200 rounded p-3.5 space-y-3 bg-blue-50/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-bold text-[11px] uppercase tracking-wider text-[#0B2545]">
                  Password Setup Method
                </h4>
                <span className="text-[10px] font-semibold text-[#1E5BC6]">
                  Active immediately (zero pending lockout)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label
                  className={`p-2.5 rounded border cursor-pointer flex items-start gap-2 transition-colors ${
                    onboardingMode === 'email_setup_link'
                      ? 'bg-white border-[#1E5BC6] ring-1 ring-[#1E5BC6]'
                      : 'bg-white/70 border-slate-200 hover:bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="onboarding-mode"
                    checked={onboardingMode === 'email_setup_link'}
                    onChange={() => onChangeOnboardingMode('email_setup_link')}
                    className="mt-0.5 text-[#1E5BC6]"
                  />
                  <div>
                    <p className="font-bold text-slate-900 text-xs">
                      Email Password Setup Link (Recommended)
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Emails a 1-click Set Password link + welcome email so you never have to share passwords manually.
                    </p>
                  </div>
                </label>

                <label
                  className={`p-2.5 rounded border cursor-pointer flex items-start gap-2 transition-colors ${
                    onboardingMode === 'manual_handover'
                      ? 'bg-white border-[#1E5BC6] ring-1 ring-[#1E5BC6]'
                      : 'bg-white/70 border-slate-200 hover:bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="onboarding-mode"
                    checked={onboardingMode === 'manual_handover'}
                    onChange={() => onChangeOnboardingMode('manual_handover')}
                    className="mt-0.5 text-[#1E5BC6]"
                  />
                  <div>
                    <p className="font-bold text-slate-900 text-xs">
                      Set Initial Password Manually
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Generate or type an initial password to hand over in person alongside the welcome email.
                    </p>
                  </div>
                </label>
              </div>

              {onboardingMode === 'manual_handover' && (
                <div className="space-y-2 pt-1 border-t border-blue-200/70">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="uf-initial-password"
                      className="font-bold text-[11px] text-slate-800"
                    >
                      Initial Sign-In Password
                    </label>
                    <button
                      type="button"
                      onClick={onRegeneratePassword}
                      className="text-[11px] font-semibold text-[#1E5BC6] hover:underline flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Generate Strong Password</span>
                    </button>
                  </div>
                  <input
                    id="uf-initial-password"
                    type="text"
                    value={initialPassword}
                    onChange={e => onChangeInitialPassword(e.target.value)}
                    required
                    className="w-full p-2 bg-white border border-slate-300 rounded font-mono font-bold text-slate-900"
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-1.5 border border-slate-300 text-slate-700 font-semibold rounded hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] disabled:opacity-60 text-white font-bold rounded shadow-xs inline-flex items-center gap-1.5"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{isEdit ? 'Saving...' : 'Provisioning Login...'}</span>
                </>
              ) : (
                <span>{isEdit ? 'Save User' : 'Create Staff Login'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface RemoveUserConfirmModalProps {
  user: User;
  deleting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

const RemoveUserConfirmModal: React.FC<RemoveUserConfirmModalProps> = ({
  user,
  deleting,
  onClose,
  onConfirm,
}) => (
  <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="remove-user-modal-title"
      className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-md w-full overflow-hidden border border-slate-200 flex flex-col"
    >
      <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Trash2 className="w-4 h-4 text-rose-400" />
          <h3 id="remove-user-modal-title" className="font-bold text-sm">
            Remove User from Directory
          </h3>
        </div>
        <button
          type="button"
          disabled={deleting}
          onClick={onClose}
          aria-label="Close Remove User Dialog"
          className="text-slate-300 hover:text-white p-1 rounded disabled:opacity-40"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 space-y-3 text-xs">
        <p className="text-slate-700 leading-relaxed">
          Remove <strong className="text-slate-900">{user.Name}</strong> (
          <span className="font-mono text-slate-800">{user.Email || user.Username}</span>) from the
          SV CRM staff directory and revoke their Cloud Firestore access?
        </p>
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-[11px]">
          This removes their user profile and active role directory entry immediately and logs the
          removal in Audit Logs.
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="px-4 py-1.5 border border-slate-300 text-slate-700 font-semibold rounded hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold rounded flex items-center gap-1.5"
          >
            {deleting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Removing...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirm Remove</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  </div>
);
