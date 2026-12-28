/**
 * SV CRM - Floating Role-Aware AI Copilot Slide-Over Drawer
 * Accessible from every CRM page via the bottom utility bar without obscuring workspace context.
 */

import React, { useEffect } from 'react';
import { Bot, X, Maximize2 } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { AssistantChatThread } from './AssistantChatThread';

interface AssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenFullWorkspace: () => void;
  onOpenRecord: (objectType: 'Lead' | 'Contact' | 'Opportunity', recordId: string) => void;
}

export const AssistantDrawer: React.FC<AssistantDrawerProps> = ({
  isOpen,
  onClose,
  onOpenFullWorkspace,
  onOpenRecord,
}) => {
  const { currentUser } = useCRM();

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <aside
      role="dialog"
      aria-label="SV CRM Work Assistant Drawer"
      data-testid="assistant-floating-drawer"
      className="fixed right-0 top-14 bottom-9 w-full sm:w-[430px] bg-white border-l border-slate-200 shadow-2xl z-40 flex flex-col overflow-hidden"
    >
      {/* DRAWER HEADER */}
      <div className="px-4 py-3 bg-[#0B2545] text-white border-b border-[#1E3A5F] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded bg-[#1E5BC6] flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs font-bold text-white truncate">SV CRM Assistant</h2>
            <p className="text-[11px] text-slate-300 truncate">
              {currentUser.UserRoleName || currentUser.role}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullWorkspace();
            }}
            className="px-2.5 py-1.5 bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold rounded inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Open Monitor</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Assistant Drawer"
            className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* EMBEDDED CHAT THREAD */}
      <div className="flex-1 min-h-0 flex flex-col">
        <AssistantChatThread compact onOpenRecord={onOpenRecord} />
      </div>
    </aside>
  );
};
