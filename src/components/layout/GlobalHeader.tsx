/**
 * SV CRM - Global Header Component
 * Contains Logo, Global Type-Ahead Search, Quick Create (+), Notifications, Help, Setup Gear & User Profile/Role Switcher.
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Plus,
  Bell,
  HelpCircle,
  Settings,
  ChevronDown,
  X,
  UserPlus,
  Users,
  Building2,
  Briefcase,
  Megaphone,
  Share2,
  CheckSquare,
  UserCog,
  KeyRound,
  LogOut,
  FileSpreadsheet,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { GlobalSearchModal } from './GlobalSearchModal';
import { GlobalSearchResultItem } from '../../utils/globalSearch';

interface GlobalHeaderProps {
  onOpenQuickCreate: (objectType: string) => void;
  onNavigate: (tab: string, recordId?: string) => void;
  onOpenChangePassword: () => void;
}

export const GlobalHeader: React.FC<GlobalHeaderProps> = ({
  onOpenQuickCreate,
  onNavigate,
  onOpenChangePassword,
}) => {
  const {
    currentUser,
    availableRoleUsers,
    switchActiveRoleUser,
    isAuthBypassed,
    capabilities,
    signOutUser,
    exportFullCrmWorkbook,
    unreadNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    showToast
  } = useCRM();

  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [isQuickCreateOpen, setIsQuickCreateOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  const quickCreateRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  // Global keyboard shortcuts: Ctrl/Cmd+K, Alt+N, Alt+H, Alt+L
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsGlobalSearchOpen(prev => !prev);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditingText =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (isEditingText || !e.altKey || e.ctrlKey || e.metaKey) return;

      const key = e.key.toLowerCase();
      if (key === 'n') {
        if (capabilities.quickCreateObjects.length > 0) {
          e.preventDefault();
          onOpenQuickCreate(
            capabilities.canCreateObject('Lead') ? 'Lead' : capabilities.quickCreateObjects[0]
          );
        }
      } else if (key === 'h') {
        e.preventDefault();
        onNavigate('Home');
      } else if (key === 'l') {
        if (capabilities.canViewModule('Leads')) {
          e.preventDefault();
          onNavigate('Leads');
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [onNavigate, onOpenQuickCreate, capabilities]);

  // Click outside handlers
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (quickCreateRef.current && !quickCreateRef.current.contains(e.target as Node)) {
        setIsQuickCreateOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setIsNotifOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectGlobalSearchResult = (item: GlobalSearchResultItem) => {
    setIsGlobalSearchOpen(false);
    onNavigate(item.tabKey, item.id);
  };

  return (
    <header className="bg-[#0B2545] text-white min-h-14 py-2 md:py-0 md:h-14 px-3 md:px-4 flex flex-wrap md:flex-nowrap items-center justify-between gap-2 shadow-md relative z-40 border-b border-[#1E3A5F]">
      {/* LEFT ZONE: Brand Logo */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Brand Logo & Title */}
        <button
          type="button"
          onClick={() => onNavigate('Home')}
          className="flex items-center gap-2 cursor-pointer group select-none text-left focus:outline-none focus:ring-2 focus:ring-[#00A38C] rounded"
        >
          <div className="w-8 h-8 rounded bg-gradient-to-tr from-[#1E5BC6] to-[#00A38C] flex items-center justify-center font-bold text-white text-base shadow-inner border border-white/20 shrink-0">
            SV
          </div>
          <div className="whitespace-nowrap">
            <div className="flex items-center gap-1.5">
              <span className="font-bold tracking-tight text-white text-sm sm:text-base group-hover:text-[#00A38C] transition-colors">
                SV CRM
              </span>
              <span className="text-[10px] font-semibold bg-[#1E5BC6] text-white px-1.5 py-0.5 rounded uppercase tracking-wider">
                PRO
              </span>
            </div>
            <p className="hidden sm:block text-[10px] text-slate-400 leading-tight">SV Professionals India</p>
          </div>
        </button>
      </div>

      {/* CENTER ZONE: Global Search Overlay Trigger */}
      <div className="order-3 w-full md:order-none md:w-auto md:flex-1 md:max-w-xl md:mx-4">
        <button
          type="button"
          onClick={() => setIsGlobalSearchOpen(true)}
          aria-label="Open Global Search"
          className="w-full bg-[#163359] hover:bg-[#1C3E6C] text-xs sm:text-sm text-slate-300 pl-3 pr-2.5 py-1.5 rounded border border-[#274773] flex items-center justify-between gap-2 transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A38C]"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="truncate">
              {capabilities.canReadObject('Contact') || capabilities.canReadObject('Opportunity')
                ? 'Search Leads, Contacts, Opportunities...'
                : 'Search Leads...'}
            </span>
          </span>
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono bg-[#0B2545] text-slate-300 border border-[#274773] rounded shrink-0">
            Ctrl + K
          </kbd>
        </button>
      </div>

      {/* RIGHT ZONE: Role Switcher (Testing Mode), Quick Create, Notifications, Help, Setup, User Avatar */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {isAuthBypassed && availableRoleUsers.length > 0 && (
          <div className="flex items-center gap-1.5 bg-[#163359] border border-[#274773] rounded px-1.5 sm:px-2 py-1">
            <label
              htmlFor="header-role-switcher"
              className="hidden xl:inline text-[10px] font-bold uppercase tracking-wider text-[#00A38C]"
            >
              Role
            </label>
            <select
              id="header-role-switcher"
              data-testid="role-switcher-select"
              aria-label="Switch Active Role"
              value={currentUser.id}
              onChange={e => switchActiveRoleUser(e.target.value)}
              className="bg-transparent text-white text-[11px] sm:text-xs font-semibold focus:outline-none cursor-pointer pr-0.5 max-w-[96px] sm:max-w-[230px] truncate"
            >
              {availableRoleUsers.map(u => (
                <option key={u.id} value={u.id} className="bg-[#0B2545] text-white">
                  {u.UserRoleName || u.role} — {u.Name || u.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Quick Create (+) Dropdown */}
        {capabilities.quickCreateObjects.length > 0 && (
          <div className="relative" ref={quickCreateRef}>
            <button
              onClick={() => setIsQuickCreateOpen(!isQuickCreateOpen)}
              title="Quick Create New Record"
              aria-label="Quick Create New Record"
              className="w-8 h-8 rounded-full bg-[#1E5BC6] hover:bg-[#1849a3] text-white flex items-center justify-center shadow-sm transition-transform active:scale-95 focus:outline-none focus:ring-2 focus:ring-[#00A38C]"
            >
              <Plus className="w-5 h-5" />
            </button>

            {isQuickCreateOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-white text-slate-800 rounded-md shadow-xl border border-slate-200 py-1 z-50">
                <div className="px-3 py-1.5 text-xs font-semibold text-slate-400 uppercase border-b border-slate-100">
                  Quick Create
                </div>
                {capabilities.canCreateObject('Lead') && (
                  <button
                    onClick={() => { onOpenQuickCreate('Lead'); setIsQuickCreateOpen(false); }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 flex items-center gap-2.5 text-slate-700 font-medium"
                  >
                    <UserPlus className="w-4 h-4 text-[#1E5BC6]" />
                    <span>New Lead</span>
                  </button>
                )}
                {capabilities.canCreateObject('Contact') && (
                  <button
                    onClick={() => { onOpenQuickCreate('Contact'); setIsQuickCreateOpen(false); }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 flex items-center gap-2.5 text-slate-700 font-medium"
                  >
                    <Users className="w-4 h-4 text-[#00A38C]" />
                    <span>New Contact</span>
                  </button>
                )}
                {capabilities.canCreateObject('Account') && (
                  <button
                    onClick={() => { onOpenQuickCreate('Account'); setIsQuickCreateOpen(false); }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 flex items-center gap-2.5 text-slate-700 font-medium"
                  >
                    <Building2 className="w-4 h-4 text-purple-600" />
                    <span>New Account</span>
                  </button>
                )}
                {capabilities.canCreateObject('Opportunity') && (
                  <button
                    onClick={() => { onOpenQuickCreate('Opportunity'); setIsQuickCreateOpen(false); }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 flex items-center gap-2.5 text-slate-700 font-medium"
                  >
                    <Briefcase className="w-4 h-4 text-amber-600" />
                    <span>New Opportunity</span>
                  </button>
                )}
                {capabilities.canCreateObject('Task') && (
                  <button
                    onClick={() => { onOpenQuickCreate('Task'); setIsQuickCreateOpen(false); }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 flex items-center gap-2.5 text-slate-700 font-medium"
                  >
                    <CheckSquare className="w-4 h-4 text-emerald-600" />
                    <span>New Task</span>
                  </button>
                )}
                {capabilities.canCreateObject('Campaign') && (
                  <button
                    onClick={() => { onOpenQuickCreate('Campaign'); setIsQuickCreateOpen(false); }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 flex items-center gap-2.5 text-slate-700 font-medium"
                  >
                    <Megaphone className="w-4 h-4 text-pink-600" />
                    <span>New Campaign</span>
                  </button>
                )}
                {capabilities.canCreateObject('Referrer') && (
                  <button
                    onClick={() => { onOpenQuickCreate('Referrer'); setIsQuickCreateOpen(false); }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 flex items-center gap-2.5 text-slate-700 font-medium"
                  >
                    <Share2 className="w-4 h-4 text-indigo-600" />
                    <span>New Referrer</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Notifications Bell */}
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => setIsNotifOpen(!isNotifOpen)}
            title="Notifications"
            aria-label="Notifications"
            className="p-1.5 sm:p-2 rounded hover:bg-white/10 text-slate-300 hover:text-white transition-colors relative"
          >
            <Bell className="w-5 h-5" />
            {unreadNotifications.length > 0 && (
              <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-[#0B2545]">
                {unreadNotifications.length}
              </span>
            )}
          </button>

          {isNotifOpen && (
            <div className="absolute right-0 mt-2 w-80 bg-white text-slate-800 rounded-md shadow-2xl border border-slate-200 overflow-hidden z-50">
              <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Notifications ({unreadNotifications.length})
                </span>
                {unreadNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      markAllNotificationsRead();
                      showToast('Notifications Cleared', 'All notifications marked as read.', 'info');
                    }}
                    className="text-[11px] text-[#1E5BC6] font-semibold cursor-pointer hover:underline"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {unreadNotifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No unread notifications right now.
                  </div>
                ) : (
                  unreadNotifications.map(n => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        markNotificationRead(n.id);
                        if (n.link) {
                          const parts = n.link.split('/');
                          const targetTab = parts[1] || 'Home';
                          if (targetTab === 'Home' || capabilities.canViewModule(targetTab)) {
                            onNavigate(targetTab, parts[2]);
                          } else {
                            onNavigate('Home');
                          }
                        }
                        setIsNotifOpen(false);
                      }}
                      className="w-full text-left p-3 hover:bg-slate-50 cursor-pointer transition-colors block"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-slate-800">{n.title}</p>
                        <span className="text-[10px] text-slate-400">{n.createdDate.substring(11, 16)}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Help Menu */}
        <button
          onClick={() => setIsHelpOpen(true)}
          title="Help & Shortcuts"
          aria-label="Help & Shortcuts"
          className="hidden sm:inline-flex p-2 rounded hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
        >
          <HelpCircle className="w-5 h-5" />
        </button>

        {/* Setup Gear — Super Admin only */}
        {capabilities.canAccessSetup && (
          <button
            onClick={() => onNavigate('Setup')}
            title="Setup & CRM Administration"
            aria-label="Setup & CRM Administration"
            className="p-1.5 sm:p-2 rounded hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
          >
            <Settings className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        )}

        {/* Signed-in User Account Menu */}
        <div className="relative ml-0.5 pl-1.5 sm:ml-1 sm:pl-3 border-l border-white/10" ref={userMenuRef}>
          <button
            type="button"
            onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
            aria-label="Open account menu"
            className="flex items-center gap-2 p-1 rounded hover:bg-white/10 transition-colors focus:outline-none"
          >
            {currentUser.avatar ? (
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                className="w-7 h-7 rounded-full object-cover ring-2 ring-[#00A38C]"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-[#1E5BC6] text-white text-xs font-bold flex items-center justify-center ring-2 ring-[#00A38C]">
                {(currentUser.FirstName?.[0] || currentUser.name?.[0] || 'U').toUpperCase()}
              </div>
            )}
            <div className="hidden md:block text-left">
              <p className="text-xs font-semibold text-white leading-tight">{currentUser.name}</p>
              <p className="text-[10px] text-[#00A38C] font-medium leading-tight">{currentUser.role}</p>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {isUserMenuOpen && (
            <div className="absolute right-0 mt-2 w-72 bg-white text-slate-800 rounded-md shadow-2xl border border-slate-200 overflow-hidden z-50">
              {/* Current User Header */}
              <div className="p-3.5 bg-[#0B2545] text-white border-b border-[#1E3A5F]">
                <div className="flex items-center gap-3">
                  {currentUser.avatar ? (
                    <img
                      src={currentUser.avatar}
                      alt={currentUser.name}
                      className="w-10 h-10 rounded-full object-cover border-2 border-[#00A38C] shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-[#1E5BC6] text-white text-sm font-bold flex items-center justify-center border-2 border-[#00A38C] shrink-0">
                      {(currentUser.FirstName?.[0] || currentUser.name?.[0] || 'U').toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{currentUser.name}</p>
                    <p className="text-xs text-slate-300 truncate">{currentUser.email}</p>
                    <p className="text-[10px] text-[#00A38C] font-semibold uppercase mt-0.5 truncate">
                      {currentUser.role} · {currentUser.profile}
                    </p>
                  </div>
                </div>
              </div>

              {/* Account & Workspace Actions */}
              <div className="py-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    exportFullCrmWorkbook();
                  }}
                  className="w-full text-left px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 font-medium"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Export Full CRM Backup (.xlsx)</span>
                </button>
                {!isAuthBypassed && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      onOpenChangePassword();
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 font-medium"
                  >
                    <KeyRound className="w-4 h-4 text-[#1E5BC6] shrink-0" />
                    <span>Change Password</span>
                  </button>
                )}
                {capabilities.canManageUsers && (
                  <button
                    type="button"
                    onClick={() => { onNavigate('Users'); setIsUserMenuOpen(false); }}
                    className="w-full text-left px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 font-medium"
                  >
                    <UserCog className="w-4 h-4 text-[#1E5BC6] shrink-0" />
                    <span>User Management</span>
                  </button>
                )}
                {capabilities.canAccessSetup && (
                  <button
                    type="button"
                    onClick={() => { onNavigate('Setup'); setIsUserMenuOpen(false); }}
                    className="w-full text-left px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 font-medium"
                  >
                    <Settings className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Setup &amp; Permissions</span>
                  </button>
                )}
              </div>

              <div className="py-1.5 border-t border-slate-100 bg-slate-50/70">
                <button
                  type="button"
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    void signOutUser();
                  }}
                  className="w-full text-left px-3.5 py-2 text-xs text-rose-700 hover:bg-rose-50 flex items-center gap-2.5 font-semibold"
                >
                  <LogOut className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{isAuthBypassed ? 'Switch Back to Super Admin' : 'Sign Out'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Help & Keyboard Shortcuts Modal */}
      {isHelpOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
            <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-base">
                <HelpCircle className="w-5 h-5 text-[#00A38C]" />
                <span>SV CRM Help & Shortcuts</span>
              </div>
              <button onClick={() => setIsHelpOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm">
              <div>
                <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider mb-2">Enterprise Features</h4>
                <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                  <li>Metadata-driven objects: Leads, Contacts, Accounts, Opportunities, Campaigns, Referrers.</li>
                  <li>Indian localization: INR Lakh formatting, IST dates, +91 phone validation.</li>
                  <li>WhatsApp Business Inbox & Automated Lead Automation.</li>
                  <li>Pipeline Kanban with stage probability & closed won/lost tracking.</li>
                  <li>Role-Based Access Control (RBAC) with verified Email &amp; Password login and Firestore governance.</li>
                  <li>One-click Excel (.xlsx) exports on CRM lists and full multi-sheet workspace backups.</li>
                </ul>
              </div>

              <div className="border-t border-slate-100 pt-3">
                <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider mb-2">Keyboard Shortcuts</h4>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="flex justify-between bg-slate-50 p-2 rounded">
                    <span className="text-slate-600">Global Search</span>
                    <kbd className="bg-white border px-1.5 rounded text-[10px] font-mono shadow-sm">Ctrl + K</kbd>
                  </div>
                  <div className="flex justify-between bg-slate-50 p-2 rounded">
                    <span className="text-slate-600">Quick Create</span>
                    <kbd className="bg-white border px-1.5 rounded text-[10px] font-mono shadow-sm">Alt + N</kbd>
                  </div>
                  <div className="flex justify-between bg-slate-50 p-2 rounded">
                    <span className="text-slate-600">Home Tab</span>
                    <kbd className="bg-white border px-1.5 rounded text-[10px] font-mono shadow-sm">Alt + H</kbd>
                  </div>
                  <div className="flex justify-between bg-slate-50 p-2 rounded">
                    <span className="text-slate-600">Leads List</span>
                    <kbd className="bg-white border px-1.5 rounded text-[10px] font-mono shadow-sm">Alt + L</kbd>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 text-right">
              <button
                onClick={() => setIsHelpOpen(false)}
                className="px-4 py-1.5 bg-[#1E5BC6] text-white text-xs font-semibold rounded hover:bg-[#1849a3]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Search Overlay Modal */}
      <GlobalSearchModal
        isOpen={isGlobalSearchOpen}
        onClose={() => setIsGlobalSearchOpen(false)}
        onSelectResult={handleSelectGlobalSearchResult}
      />
    </header>
  );
};
