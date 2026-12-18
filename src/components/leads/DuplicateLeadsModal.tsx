/**
 * SV CRM - Duplicate Lead Review & Merge Modal (Admin / Manager Tool)
 * Detects duplicate Lead groups via normalized E.164 mobile numbers & emails,
 * lets authorized users select the surviving Primary Lead, and merges all
 * WhatsApp conversations, tasks, and campaign touchpoints cleanly.
 */

import React, { useMemo, useState } from 'react';
import { GitMerge, X, Phone, Mail, CheckCircle2, AlertTriangle, Megaphone } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { findDuplicateLeadGroups } from '../../utils/whatsappMetaEngine';

interface DuplicateLeadsModalProps {
  onClose: () => void;
  onNavigate?: (tab: string, recordId?: string) => void;
}

export const DuplicateLeadsModal: React.FC<DuplicateLeadsModalProps> = ({ onClose, onNavigate }) => {
  const { currentUser, showToast, refreshData, dataTick } = useCRM();

  const leads = useMemo(() => repository.getLeads(), [dataTick]);
  const groups = useMemo(() => findDuplicateLeadGroups(leads), [leads]);

  const [selectedPrimaryByKey, setSelectedPrimaryByKey] = useState<Record<string, string>>({});
  const [mergingKey, setMergingKey] = useState<string | null>(null);

  const handleMergeGroup = (groupKey: string, primaryId: string, duplicateIds: string[]) => {
    setMergingKey(groupKey);
    try {
      for (const dupId of duplicateIds) {
        repository.mergeDuplicateLeads(primaryId, dupId, currentUser);
      }
      showToast(
        'Duplicate Leads Merged',
        `Consolidated ${duplicateIds.length} duplicate record(s) into the surviving Primary Lead with full WhatsApp & touchpoint history preserved.`,
        'success'
      );
      refreshData();
    } catch (err) {
      showToast('Merge Failed', err instanceof Error ? err.message : 'Unable to merge records.', 'error');
    } finally {
      setMergingKey(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xl max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-[#1E5BC6] text-white flex items-center justify-center">
              <GitMerge className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Duplicate Lead Review & Merge</h2>
              <p className="text-xs text-slate-500">
                Matches normalized E.164 WhatsApp numbers & emails. Original attribution, messages, tasks, and campaign touchpoints are preserved.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close duplicate review modal"
            className="p-1.5 text-slate-500 hover:text-slate-800 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* BODY */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {groups.length === 0 ? (
            <div className="py-12 text-center border border-slate-200 rounded-lg bg-slate-50 space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <h3 className="font-bold text-sm text-slate-900">No Duplicate Leads Detected</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                All active Lead records currently have unique normalized E.164 mobile numbers and email addresses. Automatic WhatsApp webhook deduplication prevents new duplicates on incoming enquiries.
              </p>
            </div>
          ) : (
            groups.map(group => {
              const primaryId = selectedPrimaryByKey[group.normalizedKey] || group.leads[0].id;
              const duplicateIds = group.leads.filter(l => l.id !== primaryId).map(l => l.id);

              return (
                <div
                  key={`${group.matchType}-${group.normalizedKey}`}
                  className="border border-slate-200 rounded-lg overflow-hidden bg-white"
                >
                  <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-amber-900">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>
                        {group.leads.length} matching Leads by {group.matchType}:{' '}
                        <code className="font-mono font-bold bg-white px-1.5 py-0.5 rounded border border-amber-200">
                          {group.normalizedKey}
                        </code>
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={mergingKey === group.normalizedKey}
                      onClick={() => handleMergeGroup(group.normalizedKey, primaryId, duplicateIds)}
                      className="px-3 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] disabled:opacity-60 text-white font-bold rounded flex items-center gap-1.5"
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                      <span>
                        {mergingKey === group.normalizedKey
                          ? 'Merging...'
                          : `Merge ${duplicateIds.length} into Selected Primary`}
                      </span>
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {group.leads.map(lead => {
                      const isPrimary = lead.id === primaryId;
                      const touchCount = (lead.Campaign_Touchpoints__c || []).length;
                      return (
                        <div
                          key={lead.id}
                          className={`p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                            isPrimary ? 'bg-blue-50/40' : 'hover:bg-slate-50'
                          }`}
                        >
                          <label className="flex items-start gap-3 cursor-pointer flex-1 min-w-[240px]">
                            <input
                              type="radio"
                              name={`primary-${group.normalizedKey}`}
                              checked={isPrimary}
                              onChange={() =>
                                setSelectedPrimaryByKey(prev => ({
                                  ...prev,
                                  [group.normalizedKey]: lead.id,
                                }))
                              }
                              className="mt-1 text-[#1E5BC6]"
                            />
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-900">{lead.Name}</span>
                                {isPrimary ? (
                                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-100 text-[#1E5BC6]">
                                    Primary (Surviving)
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                    Will Merge & Archive
                                  </span>
                                )}
                                <span className="text-[11px] px-1.5 py-0.5 rounded border border-slate-200 bg-white text-slate-700 font-medium">
                                  {lead.Status}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                                <span className="inline-flex items-center gap-1 font-mono">
                                  <Phone className="w-3 h-3 text-slate-400" />
                                  {lead.Phone}
                                </span>
                                {lead.Email && (
                                  <span className="inline-flex items-center gap-1">
                                    <Mail className="w-3 h-3 text-slate-400" />
                                    {lead.Email}
                                  </span>
                                )}
                                <span className="inline-flex items-center gap-1">
                                  <Megaphone className="w-3 h-3 text-slate-400" />
                                  {lead.CampaignName__c || lead.Attribution_Status__c || lead.Channel_Source__c || 'Unattributed'}
                                </span>
                                {touchCount > 0 && (
                                  <span className="font-mono text-slate-500">{touchCount} touchpoint(s)</span>
                                )}
                              </div>
                            </div>
                          </label>

                          <div className="flex items-center gap-2 text-[11px] text-slate-500">
                            <span>Owner: <strong className="text-slate-700">{lead.OwnerName}</strong></span>
                            {onNavigate && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onNavigate('Leads', lead.id);
                                }}
                                className="text-[#1E5BC6] font-semibold hover:underline"
                              >
                                View
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span>{groups.length} duplicate group(s) detected across {leads.length} Leads</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold rounded"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
