/**
 * SV CRM - Self-Service Password Setup / Reset Link Modal
 * Dispatches Firebase Authentication's password reset link directly to the staff member's inbox
 * so admins never need to invent or share passwords manually, with zero pending-verification lockout.
 */

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  KeyRound,
  Loader2,
  Mail,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { User } from '../../types/crm';
import { FIREBASE_CONFIG } from '../../firebase/firebase';
import { mapFirebaseAuthError } from '../../utils/authPolicy';

interface ResetPasswordModalProps {
  user: User;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const ResetPasswordModal: React.FC<ResetPasswordModalProps> = ({
  user,
  onClose,
  onConfirm,
}) => {
  const [sending, setSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, sending]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSending(true);
    try {
      await onConfirm();
    } catch (err) {
      const mapped = mapFirebaseAuthError(err, FIREBASE_CONFIG.projectId);
      setErrorMessage(mapped.message || 'Unable to send password reset link.');
    } finally {
      setSending(false);
    }
  };

  const loginEmail = user.Email || user.email || user.Username;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-password-modal-title"
        className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 flex flex-col"
      >
        <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-[#1E5BC6] flex items-center justify-center">
              <KeyRound className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 id="reset-password-modal-title" className="font-bold text-sm">
                Send Password Setup / Reset Link
              </h3>
              <p className="text-[11px] text-slate-300">
                Let {user.Name} choose a new password directly via inbox link
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            aria-label="Close Password Reset Modal"
            className="text-slate-300 hover:text-white p-1 rounded disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {errorMessage && (
            <div
              role="alert"
              className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-rose-800"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* TARGET USER SUMMARY */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-bold text-slate-900 truncate">{user.Name}</p>
              <p className="font-mono text-[11px] text-slate-600 truncate mt-0.5">
                {loginEmail}
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="inline-block px-2 py-0.5 rounded bg-blue-50 text-[#1E5BC6] font-semibold border border-blue-200">
                {user.UserRoleName || user.role}
              </span>
              {user.LastPasswordResetDate && (
                <p className="text-[10px] font-mono text-slate-400 mt-1">
                  Last reset: {user.LastPasswordResetDate.slice(0, 16)}
                </p>
              )}
            </div>
          </div>

          <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-lg flex items-start gap-2.5 text-[11px] text-slate-700 leading-relaxed">
            <Mail className="w-4 h-4 text-[#1E5BC6] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-slate-900">No Manual Password Sharing Required</p>
              <p>
                Clicking <strong>Send Password Link</strong> emails a secure one-click Firebase
                Authentication password-reset link straight to{' '}
                <span className="font-mono font-semibold text-slate-900">{loginEmail}</span>. The
                staff member sets their own password directly and can sign in right away.
              </p>
            </div>
          </div>

          <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg flex items-start gap-2 text-[11px] text-emerald-900">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <p>
              Account status remains <strong>Active</strong> immediately (zero pending-verification
              lockouts), and the reset dispatch is logged in User &amp; Password Audit Logs.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={sending}
              onClick={onClose}
              className="px-4 py-1.5 border border-slate-300 text-slate-700 font-semibold rounded hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending}
              className="px-4 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] disabled:opacity-60 text-white font-bold rounded shadow-xs flex items-center gap-1.5 whitespace-nowrap"
            >
              {sending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Sending Link...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Send Password Link</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
