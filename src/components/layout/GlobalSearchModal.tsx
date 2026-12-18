/**
 * SV CRM - Global Search Overlay Modal Component
 * Searches across Leads, Contacts, and Opportunities with object scope filtering & keyboard navigation.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  ChevronRight,
  Clock,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { repository } from '../../data/dataLayer';
import { useCRM } from '../../context/CRMContext';
import {
  GlobalSearchResultItem,
  SearchObjectScope,
  searchLeadsContactsOpportunities,
} from '../../utils/globalSearch';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectResult: (item: GlobalSearchResultItem) => void;
}

const SCOPE_TABS: Array<{ id: SearchObjectScope; label: string }> = [
  { id: 'All', label: 'All' },
  { id: 'Lead', label: 'Leads' },
  { id: 'Contact', label: 'Contacts' },
  { id: 'Opportunity', label: 'Opportunities' },
];

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  onSelectResult,
}) => {
  const { capabilities } = useCRM();
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchObjectScope>('All');
  const [activeIndex, setActiveIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);

  const allowedScopeTabs = useMemo(
    () =>
      SCOPE_TABS.filter(
        tab => tab.id === 'All' || capabilities.canReadObject(tab.id)
      ),
    [capabilities]
  );

  const searchableScopeLabel = useMemo(() => {
    const names = allowedScopeTabs.filter(t => t.id !== 'All').map(t => t.label);
    if (names.length === 0) return 'CRM Records';
    if (names.length === 1) return names[0];
    if (names.length === 2) return `${names[0]} & ${names[1]}`;
    return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
  }, [allowedScopeTabs]);

  const searchOutput = useMemo(() => {
    if (!isOpen) {
      return searchLeadsContactsOpportunities('', 'All', {
        leads: [],
        contacts: [],
        opportunities: [],
      });
    }
    return searchLeadsContactsOpportunities(query, scope, {
      leads: capabilities.canReadObject('Lead') ? repository.getLeads() : [],
      contacts: capabilities.canReadObject('Contact') ? repository.getContacts() : [],
      opportunities: capabilities.canReadObject('Opportunity') ? repository.getOpportunities() : [],
    });
  }, [isOpen, query, scope, capabilities]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveIndex(0);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, scope]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (searchOutput.items.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex(prev => (prev + 1) % searchOutput.items.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex(prev => (prev - 1 + searchOutput.items.length) % searchOutput.items.length);
      } else if (e.key === 'Enter') {
        const selected = searchOutput.items[activeIndex];
        if (selected) {
          e.preventDefault();
          onSelectResult(selected);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, searchOutput.items, activeIndex, onClose, onSelectResult]);

  if (!isOpen) return null;

  const renderGroup = (
    objectType: 'Lead' | 'Contact' | 'Opportunity',
    heading: string,
    items: GlobalSearchResultItem[],
    startOffset: number
  ) => {
    if (items.length === 0) return null;

    const Icon =
      objectType === 'Lead' ? UserPlus : objectType === 'Contact' ? Users : Briefcase;
    const iconColors =
      objectType === 'Lead'
        ? 'bg-blue-50 text-[#1E5BC6] border-blue-200'
        : objectType === 'Contact'
        ? 'bg-teal-50 text-[#00A38C] border-teal-200'
        : 'bg-amber-50 text-amber-700 border-amber-200';

    return (
      <div className="py-2">
        <div className="px-4 py-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50 border-y border-slate-100">
          <span className="flex items-center gap-1.5">
            {searchOutput.isRecentMode && <Clock className="w-3 h-3 text-slate-400" />}
            <span>
              {searchOutput.isRecentMode ? `Recent ${heading}` : heading} ({items.length})
            </span>
          </span>
        </div>
        <div className="divide-y divide-slate-100">
          {items.map((item, idx) => {
            const flatIdx = startOffset + idx;
            const isHighlighted = flatIdx === activeIndex;
            return (
              <button
                key={`${item.objectType}-${item.id}`}
                type="button"
                role="option"
                aria-selected={isHighlighted}
                onMouseEnter={() => setActiveIndex(flatIdx)}
                onClick={() => onSelectResult(item)}
                className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                  isHighlighted ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-8 h-8 rounded border flex items-center justify-center shrink-0 ${iconColors}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900 truncate">
                        {item.title}
                      </span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                        {item.badgeText}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5">{item.subtitle}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 text-right">
                  {item.secondaryMeta && (
                    <span className="hidden sm:inline text-[11px] font-medium text-slate-500 max-w-[180px] truncate">
                      {item.secondaryMeta}
                    </span>
                  )}
                  <ChevronRight
                    className={`w-4 h-4 ${
                      isHighlighted ? 'text-[#1E5BC6]' : 'text-slate-300'
                    }`}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const leadOffset = 0;
  const contactOffset = searchOutput.groups.Lead.length;
  const oppOffset = contactOffset + searchOutput.groups.Contact.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-start justify-center pt-16 px-4 pb-6"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global Search"
        className="bg-white text-slate-900 w-full max-w-2xl rounded-lg shadow-2xl border border-[#D8DDE6] overflow-hidden flex flex-col max-h-[80vh]"
      >
        {/* TOP SEARCH INPUT BAR */}
        <div className="p-3.5 border-b border-slate-200 bg-white flex items-center gap-2.5">
          <Search className="w-5 h-5 text-[#1E5BC6] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            aria-label={`Search ${searchableScopeLabel}`}
            placeholder={`Search ${searchableScopeLabel} by name, phone, email, course, or city...`}
            className="flex-1 text-sm text-slate-900 placeholder-slate-400 focus:outline-none bg-transparent"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search query"
              className="px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Global Search"
            className="p-1.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* OBJECT SCOPE FILTER TABS */}
        <div
          role="tablist"
          aria-label="Filter search by object"
          className="px-4 pt-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1"
        >
          {allowedScopeTabs.map(tab => {
            const count = searchOutput.counts[tab.id];
            const isActive = scope === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setScope(tab.id)}
                className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                  isActive
                    ? 'border-[#1E5BC6] text-[#1E5BC6] bg-white rounded-t'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                    isActive
                      ? 'bg-[#1E5BC6]/10 text-[#1E5BC6]'
                      : 'bg-slate-200/70 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* SEARCH RESULTS BODY */}
        <div role="listbox" aria-label="Search results" className="overflow-y-auto flex-1">
          {searchOutput.items.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <Search className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                No matching records found for "{query}"
              </p>
              <p className="text-xs text-slate-500">
                Try searching by candidate name, +91 phone number, email, city, account, or course name.
              </p>
              <div className="pt-2 flex items-center justify-center gap-2">
                {scope !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setScope('All')}
                    className="px-3 py-1.5 text-xs font-semibold bg-[#1E5BC6] text-white rounded hover:bg-[#1849a3]"
                  >
                    Search All Objects
                  </button>
                )}
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                    className="px-3 py-1.5 text-xs font-semibold border border-slate-300 text-slate-700 rounded hover:bg-slate-50"
                  >
                    Reset Query
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div>
              {renderGroup('Lead', 'Leads', searchOutput.groups.Lead, leadOffset)}
              {renderGroup('Contact', 'Contacts', searchOutput.groups.Contact, contactOffset)}
              {renderGroup(
                'Opportunity',
                'Opportunities',
                searchOutput.groups.Opportunity,
                oppOffset
              )}
            </div>
          )}
        </div>

        {/* KEYBOARD FOOTER HINT */}
        <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
          <span>Searching {searchableScopeLabel}</span>
          <div className="flex items-center gap-3">
            <span>
              <kbd className="px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono text-[10px]">
                ↑ ↓
              </kbd>{' '}
              Navigate
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono text-[10px]">
                Enter
              </kbd>{' '}
              Open
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono text-[10px]">
                Esc
              </kbd>{' '}
              Close
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
