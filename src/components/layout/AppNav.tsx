/**
 * SV CRM - Grouped Application Navigation Bar
 * Organizes CRM modules into logical business groups (Home, Sales, Marketing, Tasks & Calendar,
 * Analytics, Operations) so navigation fits cleanly on one row with zero horizontal scrollbars.
 */

import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Home,
  UserPlus,
  Users,
  Building2,
  Briefcase,
  Megaphone,
  Share2,
  CheckSquare,
  MessageSquare,
  BarChart2,
  PieChart,
  BookOpen,
  Layers,
  UserCog,
  ChevronDown,
  ChevronRight,
  Menu,
  X,
  TrendingUp,
  Settings2,
  BadgePercent,
  Bot,
} from 'lucide-react';
import { buildWhatsAppMonitorThreads } from '../../utils/assistantEngine';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import {
  buildVisibleNavEntries,
  findActiveNavMatch,
  getActiveTabDisplayLabel,
  type NavGroupId,
  type NavItemKey,
  type VisibleNavGroupEntry,
} from '../../utils/navGroups';

interface AppNavProps {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  onSelectRecord?: (tab: string, recordId: string) => void;
}

const ITEM_ICON_MAP: Record<NavItemKey, React.ComponentType<{ className?: string }>> = {
  Home,
  Leads: UserPlus,
  Contacts: Users,
  Accounts: Building2,
  Opportunities: Briefcase,
  Approvals: BadgePercent,
  Campaigns: Megaphone,
  Referrals: Share2,
  Tasks: CheckSquare,
  Messages: MessageSquare,
  Reports: BarChart2,
  Dashboards: PieChart,
  Courses: BookOpen,
  Queues: Layers,
  Users: UserCog,
};

const GROUP_ICON_MAP: Record<NavGroupId, React.ComponentType<{ className?: string }>> = {
  home: Home,
  sales: Briefcase,
  marketing: Megaphone,
  tasks: CheckSquare,
  analytics: TrendingUp,
  operations: Settings2,
};

interface RecentPreviewItem {
  id: string;
  title: string;
  subtitle: string;
}

export const AppNav: React.FC<AppNavProps> = ({ activeTab, onSelectTab, onSelectRecord }) => {
  const { capabilities, currentUser, dataTick } = useCRM();
  const [openGroupId, setOpenGroupId] = useState<NavGroupId | null>(null);
  const [focusedRecentTab, setFocusedRecentTab] = useState<NavItemKey | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);

  const pendingApprovalsCount = useMemo(() => {
    void dataTick;
    return repository.getPendingDiscountApprovalsCountForUser(currentUser);
  }, [currentUser, dataTick]);

  const unansweredWaCount = useMemo(() => {
    void dataTick;
    if (!capabilities.canSendWhatsApp) return 0;
    return buildWhatsAppMonitorThreads({
      messages: repository.getMessages(),
      leads: repository.getLeads(),
      waConfig: repository.getWhatsAppConfig(),
      slaPolicy: repository.getSLAPolicy(),
      user: currentUser,
      capabilities,
    }).filter(t => t.isUnanswered).length;
  }, [currentUser, capabilities, dataTick]);

  const visibleEntries = useMemo(
    () => buildVisibleNavEntries(tabKey => capabilities.canViewModule(tabKey)),
    [capabilities]
  );

  const activeMatch = useMemo(
    () => findActiveNavMatch(visibleEntries, activeTab),
    [visibleEntries, activeTab]
  );

  const activeDisplayLabel = useMemo(
    () => getActiveTabDisplayLabel(visibleEntries, activeTab),
    [visibleEntries, activeTab]
  );

  // Close menus on outside click or Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenGroupId(null);
        setIsMobileMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenGroupId(null);
        setIsMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const getRecentItemsForTab = (tabKey: NavItemKey): RecentPreviewItem[] => {
    switch (tabKey) {
      case 'Leads':
        return repository
          .getLeads()
          .slice(0, 3)
          .map(l => ({
            id: l.id,
            title: l.Name || `${l.FirstName || ''} ${l.LastName || ''}`.trim(),
            subtitle: l.CourseName__c || l.Status || '',
          }));
      case 'Contacts':
        return repository
          .getContacts()
          .slice(0, 3)
          .map(c => ({
            id: c.id,
            title: c.Name || `${c.FirstName || ''} ${c.LastName || ''}`.trim(),
            subtitle: c.MailingCity || c.Email || '',
          }));
      case 'Accounts':
        return repository
          .getAccounts()
          .slice(0, 3)
          .map(a => ({
            id: a.id,
            title: a.Name,
            subtitle: a.Type || a.Industry || '',
          }));
      case 'Opportunities':
        return repository
          .getOpportunities()
          .slice(0, 3)
          .map(o => ({
            id: o.id,
            title: o.Name,
            subtitle: `₹${(o.Amount || 0).toLocaleString('en-IN')}`,
          }));
      case 'Campaigns':
        return repository
          .getCampaigns()
          .slice(0, 3)
          .map(cmp => ({
            id: cmp.id,
            title: cmp.Name,
            subtitle: cmp.Type || cmp.Status || '',
          }));
      case 'Referrals':
        return repository
          .getReferrers()
          .slice(0, 3)
          .map(r => ({
            id: r.id,
            title: r.Name,
            subtitle: r.Referral_Code__c || '',
          }));
      default:
        return [];
    }
  };

  const handleToggleGroup = (group: VisibleNavGroupEntry) => {
    if (openGroupId === group.id) {
      setOpenGroupId(null);
      setFocusedRecentTab(null);
      return;
    }
    setOpenGroupId(group.id);
    const activeInGroup = group.items.find(i => i.key === activeTab && i.hasRecentRecords);
    const firstWithRecent = group.items.find(i => i.hasRecentRecords);
    setFocusedRecentTab(activeInGroup?.key || firstWithRecent?.key || null);
  };

  const handleNavigateModule = (tabKey: NavItemKey) => {
    onSelectTab(tabKey);
    setOpenGroupId(null);
    setFocusedRecentTab(null);
    setIsMobileMenuOpen(false);
  };

  const handleNavigateRecentRecord = (tabKey: NavItemKey, recordId: string) => {
    if (onSelectRecord) {
      onSelectRecord(tabKey, recordId);
    } else {
      onSelectTab(tabKey);
    }
    setOpenGroupId(null);
    setFocusedRecentTab(null);
    setIsMobileMenuOpen(false);
  };

  return (
    <nav
      ref={navRef}
      aria-label="Primary CRM navigation"
      className="bg-white border-b border-[#D8DDE6] px-4 shadow-xs select-none relative z-30"
    >
      {/* DESKTOP GROUPED SINGLE-ROW BAR (Zero horizontal scrollbar) */}
      <div className="hidden md:flex items-center justify-between gap-4 min-h-[44px]">
        <div className="flex items-center gap-1 py-1 flex-wrap">
          {visibleEntries.map((entry, idx) => {
            if (entry.kind === 'direct') {
              const Icon = ITEM_ICON_MAP[entry.item.key];
              const isActive = activeTab === entry.item.key;
              return (
                <button
                  key={entry.item.key}
                  type="button"
                  onClick={() => handleNavigateModule(entry.item.key)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#1E5BC6] text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                  <span>{entry.item.label}</span>
                </button>
              );
            }

            const GroupIcon = GROUP_ICON_MAP[entry.id];
            const isGroupActive =
              activeMatch?.entry.kind === 'group' && activeMatch.entry.id === entry.id;
            const activeSubItem = isGroupActive ? activeMatch.item : null;
            const isOpen = openGroupId === entry.id;
            const alignRight = idx >= visibleEntries.length - 2;
            const previewKey =
              focusedRecentTab && entry.items.some(i => i.key === focusedRecentTab)
                ? focusedRecentTab
                : entry.items.find(i => i.hasRecentRecords)?.key || null;
            const recentPreviewItems = previewKey ? getRecentItemsForTab(previewKey) : [];
            const previewItemMeta = previewKey
              ? entry.items.find(i => i.key === previewKey)
              : null;

            return (
              <div key={entry.id} className="relative">
                <button
                  type="button"
                  onClick={() => handleToggleGroup(entry)}
                  aria-expanded={isOpen}
                  aria-haspopup="menu"
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isGroupActive
                      ? 'bg-[#1E5BC6] text-white shadow-xs'
                      : isOpen
                      ? 'bg-slate-100 text-slate-900'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <GroupIcon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isGroupActive ? 'text-white' : 'text-slate-500'
                    }`}
                  />
                  <span>{entry.label}</span>
                  {entry.id === 'sales' && pendingApprovalsCount > 0 && !isGroupActive && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-mono font-bold leading-none">
                      {pendingApprovalsCount}
                    </span>
                  )}
                  {activeSubItem && (
                    <>
                      <span
                        aria-hidden="true"
                        className="opacity-60 font-normal"
                      >
                        /
                      </span>
                      <span className="font-medium opacity-95">{activeSubItem.label}</span>
                    </>
                  )}
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                      isOpen ? 'rotate-180' : ''
                    } ${isGroupActive ? 'text-white/90' : 'text-slate-400'}`}
                  />
                </button>

                {/* GROUP DROPDOWN PANEL */}
                {isOpen && (
                  <div
                    role="menu"
                    aria-label={`${entry.label} menu`}
                    className={`absolute top-full mt-1.5 bg-white text-slate-800 rounded-lg shadow-xl border border-slate-200 z-50 overflow-hidden ${
                      alignRight ? 'right-0' : 'left-0'
                    } ${recentPreviewItems.length > 0 ? 'w-[460px] max-w-[calc(100vw-2rem)]' : 'w-72 max-w-[calc(100vw-2rem)]'}`}
                  >
                    <div className={recentPreviewItems.length > 0 ? 'grid grid-cols-12' : ''}>
                      {/* Module List Column */}
                      <div
                        className={`p-2 space-y-0.5 ${
                          recentPreviewItems.length > 0
                            ? 'col-span-7 border-r border-slate-100'
                            : ''
                        }`}
                      >
                        <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-400">
                          {entry.label}
                        </div>
                        {entry.items.map(item => {
                          const ItemIcon = ITEM_ICON_MAP[item.key];
                          const isItemActive = activeTab === item.key;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              role="menuitem"
                              onMouseEnter={() => {
                                if (item.hasRecentRecords) setFocusedRecentTab(item.key);
                              }}
                              onFocus={() => {
                                if (item.hasRecentRecords) setFocusedRecentTab(item.key);
                              }}
                              onClick={() => handleNavigateModule(item.key)}
                              className={`w-full text-left px-2.5 py-2 rounded-md flex items-start gap-2.5 transition-colors cursor-pointer ${
                                isItemActive
                                  ? 'bg-[#1E5BC6]/10 text-[#1E5BC6]'
                                  : 'hover:bg-slate-50 text-slate-800'
                              }`}
                            >
                              <ItemIcon
                                className={`w-4 h-4 mt-0.5 shrink-0 ${
                                  isItemActive ? 'text-[#1E5BC6]' : 'text-slate-500'
                                }`}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold leading-tight flex items-center justify-between gap-2">
                                  <span className="truncate">{item.label}</span>
                                  {item.key === 'Approvals' && pendingApprovalsCount > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-mono font-bold shrink-0">
                                      {pendingApprovalsCount} pending
                                    </span>
                                  )}
                                  {isItemActive && (
                                    <span className="text-[10px] font-semibold text-[#1E5BC6] shrink-0">
                                      Active
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                  {item.description}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Quick Recent Records Column (when group contains record objects) */}
                      {recentPreviewItems.length > 0 && previewKey && previewItemMeta && (
                        <div className="col-span-5 bg-slate-50/70 p-2 flex flex-col justify-between">
                          <div>
                            <div className="px-2 py-1.5 flex items-center justify-between gap-1">
                              <span className="text-[11px] font-semibold text-slate-500 truncate">
                                Recent {previewItemMeta.label}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleNavigateModule(previewKey)}
                                className="text-[11px] font-semibold text-[#1E5BC6] hover:underline flex items-center gap-0.5 shrink-0 cursor-pointer"
                              >
                                All
                                <ChevronRight className="w-3 h-3" />
                              </button>
                            </div>
                            <div className="space-y-0.5 mt-0.5">
                              {recentPreviewItems.map(rec => (
                                <button
                                  key={rec.id}
                                  type="button"
                                  onClick={() => handleNavigateRecentRecord(previewKey, rec.id)}
                                  className="w-full text-left px-2 py-1.5 rounded hover:bg-white hover:shadow-2xs transition-colors cursor-pointer block"
                                >
                                  <p className="text-xs font-semibold text-slate-800 truncate">
                                    {rec.title}
                                  </p>
                                  {rec.subtitle && (
                                    <p className="text-[11px] text-slate-500 truncate">
                                      {rec.subtitle}
                                    </p>
                                  )}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* DEDICATED AI ASSISTANT & WHATSAPP MONITOR TAB */}
        <button
          type="button"
          onClick={() => {
            onSelectTab('Assistant');
            setOpenGroupId(null);
            setFocusedRecentTab(null);
          }}
          aria-current={activeTab === 'Assistant' ? 'page' : undefined}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeTab === 'Assistant'
              ? 'bg-[#0B2545] text-white shadow-xs'
              : 'bg-slate-100 hover:bg-slate-200/80 text-slate-800'
          }`}
        >
          <Bot
            className={`w-3.5 h-3.5 shrink-0 ${
              activeTab === 'Assistant' ? 'text-[#00A38C]' : 'text-[#1E5BC6]'
            }`}
          />
          <span>{capabilities.canSendWhatsApp ? 'AI & WA Monitor' : 'AI Assistant'}</span>
          {unansweredWaCount > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-mono tabular-nums font-bold leading-none">
              {unansweredWaCount}
            </span>
          )}
        </button>
      </div>

      {/* MOBILE COMPACT BAR + VERTICAL GROUPED DRAWER (Zero horizontal scrollbar) */}
      <div className="flex md:hidden items-center justify-between gap-2 h-11">
        <div className="text-xs font-semibold text-slate-800 truncate">
          {activeDisplayLabel}
        </div>
        <button
          type="button"
          onClick={() => setIsMobileMenuOpen(prev => !prev)}
          aria-expanded={isMobileMenuOpen}
          aria-label="Toggle CRM navigation menu"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
        >
          {isMobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          <span>Menu</span>
        </button>
      </div>

      {isMobileMenuOpen && (
        <div
          role="region"
          aria-label="Mobile CRM navigation"
          className="md:hidden border-t border-slate-200 py-3 space-y-3 max-h-[70vh] overflow-y-auto"
        >
          {visibleEntries.map(entry => {
            if (entry.kind === 'direct') {
              const Icon = ITEM_ICON_MAP[entry.item.key];
              const isActive = activeTab === entry.item.key;
              return (
                <button
                  key={entry.item.key}
                  type="button"
                  onClick={() => handleNavigateModule(entry.item.key)}
                  className={`w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-semibold ${
                    isActive
                      ? 'bg-[#1E5BC6] text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                  <span>{entry.item.label}</span>
                </button>
              );
            }

            return (
              <div key={entry.id} className="space-y-1">
                <div className="px-3 text-[11px] font-semibold text-slate-400">
                  {entry.label}
                </div>
                <div className="space-y-0.5">
                  {entry.items.map(item => {
                    const ItemIcon = ITEM_ICON_MAP[item.key];
                    const isActive = activeTab === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => handleNavigateModule(item.key)}
                        className={`w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-semibold ${
                          isActive
                            ? 'bg-[#1E5BC6] text-white'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <ItemIcon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-white' : 'text-slate-500'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate">{item.label}</div>
                          <div
                            className={`text-[11px] font-normal truncate ${
                              isActive ? 'text-blue-100' : 'text-slate-500'
                            }`}
                          >
                            {item.description}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                onSelectTab('Assistant');
                setOpenGroupId(null);
                setIsMobileMenuOpen(false);
              }}
              className={`w-full text-left flex items-center justify-between gap-2.5 px-3 py-2 rounded-md text-xs font-semibold ${
                activeTab === 'Assistant'
                  ? 'bg-[#0B2545] text-white'
                  : 'bg-slate-50 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Bot className={`w-4 h-4 ${activeTab === 'Assistant' ? 'text-[#00A38C]' : 'text-[#1E5BC6]'}`} />
                <span>{capabilities.canSendWhatsApp ? 'AI Assistant & WA Monitor' : 'AI Work Assistant'}</span>
              </span>
              {unansweredWaCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-mono tabular-nums font-bold">
                  {unansweredWaCount}
                </span>
              )}
            </button>
          </div>
        </div>
      )}
    </nav>
  );
};
