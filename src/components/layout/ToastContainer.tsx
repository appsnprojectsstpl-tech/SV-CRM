/**
 * SV CRM - Floating Toast Notifications Container
 */

import React from 'react';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useCRM();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-16 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => {
        let icon = <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />;
        let borderClass = 'border-emerald-500';

        if (t.type === 'error') {
          icon = <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />;
          borderClass = 'border-rose-500';
        } else if (t.type === 'warning') {
          icon = <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />;
          borderClass = 'border-amber-500';
        } else if (t.type === 'info') {
          icon = <Info className="w-5 h-5 text-[#1E5BC6] shrink-0" />;
          borderClass = 'border-[#1E5BC6]';
        }

        return (
          <div
            key={t.id}
            className={`bg-white text-slate-800 rounded-lg shadow-xl border-l-4 ${borderClass} border border-slate-200 p-3.5 flex items-start justify-between gap-3 pointer-events-auto transition-all animate-in fade-in slide-in-from-top-2`}
          >
            <div className="flex items-start gap-3">
              {icon}
              <div>
                <p className="text-xs font-bold text-slate-900 leading-tight">{t.title}</p>
                {t.message && <p className="text-xs text-slate-600 mt-1 leading-relaxed">{t.message}</p>}
              </div>
            </div>
            <button
              onClick={() => removeToast(t.id)}
              className="text-slate-400 hover:text-slate-600 p-0.5 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
