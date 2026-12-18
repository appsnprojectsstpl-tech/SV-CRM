/**
 * SV CRM - Self-Service Change Password Modal (Firebase Auth Email/Password)
 * Used for both forced first-login password updates and voluntary password changes from the user menu.
 */

import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, Loader2, X } from 'lucide-react';
import { User } from '../../types/crm';
import { FIREBASE_CONFIG, updateCurrentUserPassword } from '../../firebase/firebase';
import { mapFirebaseAuthError, validatePasswordStrength } from '../../utils/authPolicy';

interface ChangePasswordModalProps {
  user: User;
  forced?: boolean;
  onClose?: () => void;
  onSuccess: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  user,
  forced = false,
  onClose,
  onSuccess,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (forced || !onClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [forced, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!currentPassword) {
      setError('Enter your current (or temporary) password.');
      return;
    }
    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      setError(strength.message || 'Choose a stronger password.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('New password must be different from your current password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSaving(true);
    try {
      await updateCurrentUserPassword(newPassword, currentPassword);
      onSuccess();
    } catch (err) {
      const mapped = mapFirebaseAuthError(err, FIREBASE_CONFIG.projectId);
      setError(mapped.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-password-modal-title"
        className="bg-white text-slate-900 rounded-xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200"
      >
        <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#00A38C]" />
            <h3 id="change-password-modal-title" className="font-bold text-sm">
              {forced ? 'Set Your Personal Password' : 'Change Password'}
            </h3>
          </div>
          {!forced && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Change Password Modal"
              className="text-slate-300 hover:text-white p-1 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <p className="text-slate-600 leading-relaxed">
            {forced ? (
              <>
                Welcome, <span className="font-semibold text-slate-900">{user.Name}</span>. Replace your temporary password with a personal password to continue.
              </>
            ) : (
              <>
                Update the login password for <span className="font-semibold text-slate-900">{user.Email}</span>.
              </>
            )}
          </p>

          {error && (
            <div
              role="alert"
              className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="cp-current" className="block font-semibold text-slate-700 mb-1">
              {forced ? 'Temporary Password *' : 'Current Password *'}
            </label>
            <input
              id="cp-current"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              placeholder={forced ? 'Enter temporary password' : 'Enter current password'}
              className="w-full p-2.5 bg-white border border-slate-300 rounded-lg text-sm"
              required
            />
          </div>

          <div>
            <label htmlFor="cp-new" className="block font-semibold text-slate-700 mb-1">
              New Personal Password *
            </label>
            <input
              id="cp-new"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              placeholder="Min 8 chars (Upper, lower, digit)"
              className="w-full p-2.5 bg-white border border-slate-300 rounded-lg text-sm"
              required
            />
          </div>

          <div>
            <label htmlFor="cp-confirm" className="block font-semibold text-slate-700 mb-1">
              Confirm New Password *
            </label>
            <input
              id="cp-confirm"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="w-full p-2.5 bg-white border border-slate-300 rounded-lg text-sm"
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            {!forced && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-slate-300 text-slate-700 font-semibold rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-[#1E5BC6] hover:bg-[#1849A3] disabled:opacity-60 text-white font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Updating...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Save New Password</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
