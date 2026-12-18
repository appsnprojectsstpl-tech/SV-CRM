/**
 * SV CRM - Full Enterprise Record Page
 * Features HighlightsPanel, Path progress bar, Details, Activity Timeline, Chatter & Related Cards.
 */

import React, { useState, useEffect } from 'react';
import { OBJECT_SCHEMAS } from '../metadata/objectSchemas';
import { getObjectWorkflowBlueprint } from '../metadata/objectWorkflows';
import { HighlightsPanel } from '../components/common/HighlightsPanel';
import { Path } from '../components/common/Path';
import { RecordDetails } from '../components/common/RecordDetails';
import { ActivityTab } from '../components/common/ActivityTab';
import { ChatterFeed } from '../components/common/ChatterFeed';
import { LeadConversionModal } from '../components/leads/LeadConversionModal';
import { LeadDiscountApprovalCard } from '../components/leads/LeadDiscountApprovalCard';
import { ObjectWorkflowGuidanceBar } from '../components/common/ObjectWorkflowGuidanceBar';
import { checkLeadConversionDiscountGate } from '../utils/discountApprovalEngine';
import { ChangeOwnerModal } from '../components/common/ChangeOwnerModal';
import { RecordWhatsAppTab } from '../components/whatsapp/RecordWhatsAppTab';
import { CampaignWhatsAppFunnelCard } from '../components/campaigns/CampaignWhatsAppFunnelCard';
import { useCRM } from '../context/CRMContext';
import { repository } from '../data/dataLayer';
import {
  Users,
  Building2,
  Briefcase,
  Megaphone,
  Share2,
  ChevronRight,
  Plus,
  Lock,
  CheckCircle2,
  ShieldCheck,
  MessageSquare,
  Clock,
  Hand,
  Layers,
} from 'lucide-react';
import { formatINR } from '../utils/formatters';
import { evaluateLeadSlaStatus, formatDurationCompact } from '../metadata/allocationQueue';

interface RecordPageProps {
  objectType: string;
  recordId: string;
  onNavigate: (tab: string, recordId?: string) => void;
  onOpenQuickCreate: (objectType: string) => void;
}

export const RecordPage: React.FC<RecordPageProps> = ({
  objectType,
  recordId,
  onNavigate,
  onOpenQuickCreate,
}) => {
  const { currentUser, capabilities, showToast, refreshData, dataTick } = useCRM();

  const [activeTab, setActiveTab] = useState<'activity' | 'whatsapp' | 'details' | 'chatter'>('activity');
  const [convertingLead, setConvertingLead] = useState<any>(null);
  const [isChangeOwnerOpen, setIsChangeOwnerOpen] = useState(false);

  const schema = OBJECT_SCHEMAS[objectType] || OBJECT_SCHEMAS['Lead'];
  const record = repository.getRecordById(objectType, recordId);

  const [discussionDraft, setDiscussionDraft] = useState<string>(
    () => String(record?.Discussion_Comments__c || '')
  );

  useEffect(() => {
    setDiscussionDraft(String(record?.Discussion_Comments__c || ''));
  }, [recordId, record?.Discussion_Comments__c]);

  const canCreate = capabilities.canCreateObject(objectType);
  const canEdit = capabilities.canEditObject(objectType);
  const canDelete = capabilities.canDeleteObject(objectType);
  const isReadOnly = capabilities.isObjectReadOnly(objectType);
  const canConvertThisLead = objectType === 'Lead' && capabilities.canConvertLead;
  const canSendWA =
    capabilities.canSendWhatsApp &&
    (objectType === 'Lead' || objectType === 'Contact' || objectType === 'Opportunity');

  const getListTabForObject = (obj: string) =>
    obj === 'Opportunity' ? 'Opportunities' : obj === 'Referrer' ? 'Referrals' : obj === 'Course' ? 'Courses' : obj + 's';

  if (!record) {
    return (
      <div className="p-12 text-center text-slate-500">
        <h2 className="text-lg font-bold">Record Not Found</h2>
        <p className="text-xs text-slate-400 mt-1">The requested record does not exist or was deleted.</p>
        <button
          onClick={() => onNavigate(getListTabForObject(objectType))}
          className="mt-4 px-4 py-2 bg-[#1E5BC6] text-white text-xs font-bold rounded"
        >
          Return to {schema.labelPlural}
        </button>
      </div>
    );
  }

  const titleName = record.Name || record.Subject || `${record.FirstName || ''} ${record.LastName || ''}`.trim();

  const workflowBlueprint = getObjectWorkflowBlueprint(objectType);
  const stagesForPath = workflowBlueprint
    ? workflowBlueprint.stages.map(s => s.stageValue)
    : [];
  const stageField = workflowBlueprint?.stageField || (objectType === 'Opportunity' ? 'StageName' : 'Status');
  const currentStage = String(record[stageField] || stagesForPath[0] || '');

  const leadDiscountGate =
    objectType === 'Lead'
      ? checkLeadConversionDiscountGate(record, repository.getDiscountApprovalsForLead(recordId))
      : { blocked: false };
  const isLeadConversionBlockedByDiscount =
    objectType === 'Lead' &&
    repository.getDiscountApprovalConfig().blockLeadConversionWhilePending &&
    leadDiscountGate.blocked;

  const tryOpenLeadConversion = () => {
    if (isLeadConversionBlockedByDiscount) {
      showToast(
        'Lead Conversion Paused — Discount Pending Approval',
        leadDiscountGate.reason ||
          'Any 1 of the 4 Management approvers must approve or reject the pending discount before converting.',
        'warning'
      );
      return;
    }
    setConvertingLead(record);
  };

  const handleUpdateStage = (newStage: string, lostReason?: string) => {
    if (!canEdit) {
      showToast('Read-Only Access', `${currentUser.UserRoleName} cannot modify ${schema.label} stages.`, 'warning');
      return;
    }

    if (objectType === 'Lead' && newStage === 'Converted' && !record.IsConverted) {
      if (!canConvertThisLead) {
        showToast('Access Restricted', `${currentUser.UserRoleName} is not authorized to convert Leads.`, 'warning');
        return;
      }
      if (isLeadConversionBlockedByDiscount) {
        tryOpenLeadConversion();
        return;
      }
      if (repository.getLeadFlowConfig().launchConvertModalOnClosedConverted) {
        setConvertingLead(record);
        return;
      }
    }

    const updates: any = { [stageField]: newStage };
    if (lostReason) {
      if (objectType === 'Opportunity') {
        updates.Loss_Reason__c = lostReason;
      } else if (objectType === 'Lead') {
        updates.Unqualified_Reason__c = lostReason;
      } else {
        updates.Description = record.Description
          ? `${record.Description} (Aborted/Closed Reason: ${lostReason})`
          : `Reason: ${lostReason}`;
      }
    }

    repository.updateRecord(objectType, recordId, updates, currentUser);
    showToast('Stage Updated', `${schema.label} moved to ${newStage}.`, 'success');
    refreshData();
  };

  const handleSaveField = (fieldApiName: string, newValue: any) => {
    if (!canEdit) {
      showToast('Read-Only Access', `${currentUser.UserRoleName} cannot edit ${schema.label} fields.`, 'warning');
      return;
    }
    repository.updateRecord(objectType, recordId, { [fieldApiName]: newValue }, currentUser);
    showToast('Field Saved', `Updated ${fieldApiName}.`, 'info');
    refreshData();
  };

  const handleOpenWhatsAppTab = () => {
    setActiveTab('whatsapp');
  };

  // Related Records Cards
  const relatedTasks = repository.getTasks().filter(
    t => t.Related_Record_Id__c === recordId || t.WhoId === recordId || t.WhatId === recordId
  );
  const supportsWhatsAppTab =
    objectType === 'Lead' || objectType === 'Contact' || objectType === 'Opportunity';
  const relatedWhatsAppCount = supportsWhatsAppTab
    ? repository.getMessages().filter(m => m.relatedObjectId === recordId).length
    : 0;

  return (
    <div className="space-y-4 pb-12">
      {/* HIGHLIGHTS PANEL */}
      <HighlightsPanel
        schema={schema}
        record={record}
        canEdit={canEdit}
        canCreate={canCreate}
        canDelete={canDelete}
        canSendWhatsApp={canSendWA}
        isReadOnly={isReadOnly}
        onEdit={() => {
          if (!canEdit) return;
          setActiveTab('details');
          showToast('Edit Record', 'Switched to Details & Layout for inline field editing.', 'info');
        }}
        onClone={() => {
          if (!canCreate) {
            showToast('Access Restricted', `${currentUser.UserRoleName} cannot clone ${schema.label} records.`, 'warning');
            return;
          }
          const cloned = { ...record, id: undefined, useAssignmentRule: false };
          repository.createRecord(objectType, cloned, currentUser);
          showToast('Cloned Record', 'Created copy.', 'success');
          refreshData();
        }}
        onDelete={() => {
          if (!canDelete) {
            showToast('Access Restricted', `${currentUser.UserRoleName} cannot delete ${schema.label} records.`, 'warning');
            return;
          }
          repository.deleteRecord(objectType, recordId, currentUser);
          showToast('Record Deleted', 'Record removed.', 'info');
          onNavigate(getListTabForObject(objectType));
        }}
        onChangeOwner={() => {
          if (canEdit) setIsChangeOwnerOpen(true);
        }}
        onSendWhatsApp={handleOpenWhatsAppTab}
        onConvertLead={canConvertThisLead ? tryOpenLeadConversion : undefined}
      />

      {/* READ-ONLY LOCK BANNER */}
      {isReadOnly && (
        <div className="mx-4 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 flex items-center gap-2.5 text-xs text-amber-900">
          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            <strong>Read-Only Access:</strong> As <strong>{currentUser.UserRoleName}</strong>, you can inspect {schema.label.toLowerCase()} details, activity history, and chatter feed, but stage changes, field edits, owner changes, and deletions are locked.
          </span>
        </div>
      )}

      {/* PATH CHEVRON PROGRESS BAR */}
      {stagesForPath.length > 0 && (
        <Path
          stages={stagesForPath}
          currentStage={currentStage}
          onSelectStage={handleUpdateStage}
          readOnly={isReadOnly}
        />
      )}

      {/* UNIVERSAL OBJECT WORKFLOW STAGE GUIDANCE & AUTOMATION BAR */}
      <ObjectWorkflowGuidanceBar
        objectType={objectType}
        record={record}
        onAdvanceStage={(nextStage) => handleUpdateStage(nextStage)}
        onConvertLead={canConvertThisLead ? tryOpenLeadConversion : undefined}
        readOnly={isReadOnly}
      />

      {/* 3-COLUMN RESPONSIVE LAYOUT */}
      <div className="px-4 grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* CENTER COLUMN: COUNSELLOR LEAD VERIFICATION + ACTIVITY / DETAILS / CHATTER TABS */}
        <div className="lg:col-span-2 space-y-4">
          {objectType === 'Campaign' && (
            <CampaignWhatsAppFunnelCard campaign={record} dataTick={dataTick} />
          )}

          {objectType === 'Lead' && !record.IsConverted && (() => {
            const slaPolicy = repository.getSLAPolicy();
            const queues = repository.getAllocationQueues();
            const slaEval = evaluateLeadSlaStatus(record, slaPolicy, queues);
            const isQueuedUnclaimed =
              record.Queue_Status__c === 'Queued - Unclaimed' ||
              String(record.OwnerId).startsWith('queue-');

            return (
              <>
                <div className="bg-white border border-[#D8DDE6] rounded-lg p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                      <Layers className="w-4 h-4 text-[#1E5BC6]" />
                      <span>{record.Allocation_Queue_Name__c || 'Dynamic Allocation Queue'}</span>
                    </div>
                    <span className="text-slate-300">|</span>
                    <div className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-slate-500" />
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                          slaEval.status === 'Escalated' || slaEval.breached
                            ? 'bg-rose-50 text-rose-700'
                            : slaEval.atRisk
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        SLA: {slaEval.status}
                      </span>
                      {slaEval.dueAt && (
                        <span className="text-[11px] text-slate-600">
                          ({slaEval.remainingMinutes >= 0
                            ? `${formatDurationCompact(slaEval.remainingMinutes)} left`
                            : `Overdue ${formatDurationCompact(slaEval.remainingMinutes)}`})
                        </span>
                      )}
                    </div>
                    {Number(record.SLA_Reassign_Count__c || 0) > 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-600">
                        Reassignments: {record.SLA_Reassign_Count__c}
                      </span>
                    )}
                    {record.Escalated_To_Name__c && (
                      <span className="text-[11px] font-semibold text-rose-700">
                        Escalated to: {record.Escalated_To_Name__c}
                      </span>
                    )}
                  </div>

                  {isQueuedUnclaimed && !isReadOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = repository.claimLeadFromQueue(recordId, currentUser);
                        if (!res.success) {
                          showToast('Claim Blocked', res.message, 'warning');
                          return;
                        }
                        showToast('Lead Claimed', res.message, 'success');
                        refreshData();
                      }}
                      className="px-3 py-1.5 bg-[#00A38C] hover:bg-[#008f7a] text-white font-bold rounded shadow-2xs flex items-center gap-1.5"
                    >
                      <Hand className="w-3.5 h-3.5" />
                      <span>Claim Lead from Queue Pool</span>
                    </button>
                  )}
                </div>

                <div className="bg-white border border-[#D8DDE6] rounded-lg p-4 shadow-xs space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <ShieldCheck className="w-4 h-4 text-[#1E5BC6]" />
                  <span>Counsellor Verification, Discussion Comments & Demo Readiness</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {record.Training_Type__c && (
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-[#1E5BC6] border border-blue-200 font-semibold">
                      Training: {record.Training_Type__c}
                    </span>
                  )}
                  {record.CampaignName__c && (
                    <span className="px-2 py-0.5 rounded bg-pink-50 text-pink-700 border border-pink-200 font-semibold">
                      Campaign: {record.CampaignName__c}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(record.Basic_Verified__c)}
                    disabled={isReadOnly}
                    onChange={e => {
                      if (isReadOnly) return;
                      repository.updateRecord('Lead', recordId, { Basic_Verified__c: e.target.checked }, currentUser);
                      showToast(
                        e.target.checked ? 'Basic Verification Completed' : 'Verification Unchecked',
                        `Updated verification status for ${titleName}.`,
                        'info'
                      );
                      refreshData();
                    }}
                    className="rounded text-[#1E5BC6] w-4 h-4"
                  />
                  <span>First-Interaction Basic Verification Completed</span>
                </label>

                {!isReadOnly && (
                  <div className="flex flex-wrap items-center gap-2">
                    {(currentStage === 'New Enquiry' || currentStage === 'Counselling In Progress') && (
                      <button
                        type="button"
                        onClick={() => handleUpdateStage('Demo Confirmed')}
                        className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded shadow-2xs flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Confirm Demo</span>
                      </button>
                    )}
                    {canConvertThisLead && (
                      <button
                        type="button"
                        onClick={tryOpenLeadConversion}
                        className={`px-3 py-1.5 font-bold rounded shadow-2xs flex items-center gap-1.5 cursor-pointer ${
                          isLeadConversionBlockedByDiscount
                            ? 'bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {isLeadConversionBlockedByDiscount
                            ? 'Conversion Paused (Discount Pending)'
                            : 'Student Joined Demo → Convert Lead'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="lead-discussion-comments" className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-[#1E5BC6]" />
                  <span>Counsellor Discussion Comments (Saved to Lead & CRM Timeline)</span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <textarea
                    id="lead-discussion-comments"
                    rows={2}
                    disabled={isReadOnly}
                    value={discussionDraft}
                    onChange={e => setDiscussionDraft(e.target.value)}
                    placeholder="Log eligibility check, fee discussion, batch preference, and student confirmation to join demo..."
                    className="flex-1 p-2 border border-slate-300 rounded bg-slate-50 focus:bg-white focus:ring-2 focus:ring-[#1E5BC6] disabled:opacity-60"
                  />
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = discussionDraft.trim();
                        repository.updateRecord('Lead', recordId, { Discussion_Comments__c: trimmed }, currentUser);
                        if (trimmed) {
                          repository.addNote('Lead', recordId, trimmed, currentUser);
                        }
                        showToast('Discussion Comments Saved', 'Updated comments & logged note to Lead timeline.', 'success');
                        refreshData();
                      }}
                      className="px-3.5 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-2xs shrink-0 self-start sm:self-end"
                    >
                      Save Comments & Log Note
                    </button>
                  )}
                </div>
              </div>
            </div>

                <LeadDiscountApprovalCard
                  lead={record}
                  readOnly={isReadOnly}
                  onOpenApprovalsHub={
                    capabilities.canViewModule('Approvals')
                      ? () => onNavigate('Approvals')
                      : undefined
                  }
                />
              </>
            );
          })()}

          {/* TAB HEADERS */}
          <div className="bg-white border border-[#D8DDE6] rounded-lg p-1.5 flex flex-wrap items-center gap-2 text-xs font-semibold shadow-xs">
            <button
              type="button"
              onClick={() => setActiveTab('activity')}
              className={`px-4 py-2 rounded transition-colors ${
                activeTab === 'activity' ? 'bg-[#1E5BC6] text-white font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Activity & Timeline ({relatedTasks.length})
            </button>
            {supportsWhatsAppTab && (
              <button
                type="button"
                onClick={() => setActiveTab('whatsapp')}
                className={`px-4 py-2 rounded transition-colors flex items-center gap-1.5 ${
                  activeTab === 'whatsapp' ? 'bg-emerald-600 text-white font-bold' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>WhatsApp ({relatedWhatsAppCount})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('details')}
              className={`px-4 py-2 rounded transition-colors ${
                activeTab === 'details' ? 'bg-[#1E5BC6] text-white font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Details & Layout
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('chatter')}
              className={`px-4 py-2 rounded transition-colors ${
                activeTab === 'chatter' ? 'bg-[#1E5BC6] text-white font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chatter Feed & Field History
            </button>
          </div>

          {/* TAB CONTENTS */}
          {activeTab === 'activity' && (
            <ActivityTab
              relatedObjectType={objectType as any}
              relatedObjectId={recordId}
              relatedObjectName={titleName}
              readOnly={isReadOnly}
            />
          )}

          {activeTab === 'whatsapp' && supportsWhatsAppTab && (
            <RecordWhatsAppTab
              objectType={objectType as 'Lead' | 'Contact' | 'Opportunity'}
              record={record}
              readOnly={isReadOnly}
              onNavigate={onNavigate}
            />
          )}

          {activeTab === 'details' && (
            <RecordDetails
              schema={schema}
              record={record}
              onSaveField={handleSaveField}
              readOnly={isReadOnly}
            />
          )}

          {activeTab === 'chatter' && (
            <ChatterFeed
              relatedObjectType={objectType}
              relatedObjectId={recordId}
            />
          )}
        </div>

        {/* RIGHT SIDEBAR: RELATED CARDS & RELATED LISTS */}
        <div className="space-y-4">
          {/* CONVERTED LEAD LINKS */}
          {objectType === 'Lead' && record.IsConverted && (
            <div className="bg-white p-4 rounded-lg border border-emerald-200 shadow-xs space-y-2">
              <span className="font-bold text-xs uppercase text-emerald-700 tracking-wider block pb-2 border-b border-emerald-100">
                Converted Records
              </span>
              <div className="space-y-1.5 text-xs">
                {record.ConvertedContactId && capabilities.canReadObject('Contact') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('Contacts', record.ConvertedContactId)}
                    className="w-full text-left p-2 rounded bg-emerald-50/70 hover:bg-emerald-100/80 text-[#1E5BC6] font-semibold flex items-center justify-between"
                  >
                    <span>Open Converted Contact</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
                {record.ConvertedAccountId && capabilities.canReadObject('Account') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('Accounts', record.ConvertedAccountId)}
                    className="w-full text-left p-2 rounded bg-emerald-50/70 hover:bg-emerald-100/80 text-[#1E5BC6] font-semibold flex items-center justify-between"
                  >
                    <span>Open Converted Account</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
                {record.ConvertedOpportunityId && capabilities.canReadObject('Opportunity') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('Opportunities', record.ConvertedOpportunityId)}
                    className="w-full text-left p-2 rounded bg-emerald-50/70 hover:bg-emerald-100/80 text-[#1E5BC6] font-semibold flex items-center justify-between"
                  >
                    <span>Open Converted Opportunity</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* RELATED COURSE CARD */}
          {(record.CourseName__c || record.Course_Interested__c) && objectType !== 'Course' && (
            <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs space-y-2">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="font-bold text-xs uppercase text-slate-400 tracking-wider">Interested Course</span>
                <span className="text-[11px] font-semibold text-[#1E5BC6]">Active</span>
              </div>
              {capabilities.canViewModule('Courses') ? (
                <button
                  type="button"
                  onClick={() => {
                    const crsId = record.Course__c || repository.getCourses().find(c => c.Name === (record.CourseName__c || record.Course_Interested__c))?.id;
                    if (crsId) onNavigate('Courses', crsId);
                  }}
                  className="text-left font-bold text-slate-900 hover:text-[#1E5BC6] text-xs block"
                >
                  {record.CourseName__c || record.Course_Interested__c}
                </button>
              ) : (
                <p className="font-bold text-slate-900 text-xs">{record.CourseName__c || record.Course_Interested__c}</p>
              )}
              <p className="text-xs text-slate-500">Mode: {record.Preferred_Mode__c || 'Online'}</p>
            </div>
          )}

          {/* RELATED ACCOUNT LINK (for Contact & Opportunity) */}
          {record.AccountId && objectType !== 'Account' && (
            <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs space-y-2">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="font-bold text-xs uppercase text-slate-400 tracking-wider">Parent Account</span>
                <Building2 className="w-4 h-4 text-purple-600" />
              </div>
              <button
                type="button"
                onClick={() => onNavigate('Accounts', record.AccountId)}
                className="w-full text-left font-bold text-[#1E5BC6] hover:underline text-xs flex items-center justify-between"
              >
                <span>{record.AccountName || 'Open Account'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* ACCOUNT RELATED LISTS: CONTACTS & OPPORTUNITIES */}
          {objectType === 'Account' && (() => {
            const relContacts = repository.getContacts().filter(c => c.AccountId === recordId);
            const relOpps = repository.getOpportunities().filter(o => o.AccountId === recordId);
            return (
              <>
                <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs space-y-2">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="font-bold text-xs uppercase text-slate-500 tracking-wider flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#00A38C]" />
                      Contacts ({relContacts.length})
                    </span>
                    {capabilities.canCreateObject('Contact') && (
                      <button
                        type="button"
                        onClick={() => onOpenQuickCreate('Contact')}
                        className="text-[11px] font-semibold text-[#1E5BC6] hover:underline flex items-center gap-0.5"
                      >
                        <Plus className="w-3 h-3" /> New
                      </button>
                    )}
                  </div>
                  {relContacts.length === 0 ? (
                    <p className="text-xs text-slate-400">No linked contacts yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {relContacts.map(c => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => onNavigate('Contacts', c.id)}
                          className="w-full text-left py-2 hover:bg-slate-50 flex items-center justify-between"
                        >
                          <div className="truncate">
                            <p className="font-bold text-[#1E5BC6] truncate">{c.Name}</p>
                            <p className="text-[11px] text-slate-500 truncate">{c.Contact_Type__c} · {c.Phone}</p>
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs space-y-2">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="font-bold text-xs uppercase text-slate-500 tracking-wider flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5 text-amber-600" />
                      Opportunities ({relOpps.length})
                    </span>
                    {capabilities.canCreateObject('Opportunity') && (
                      <button
                        type="button"
                        onClick={() => onOpenQuickCreate('Opportunity')}
                        className="text-[11px] font-semibold text-[#1E5BC6] hover:underline flex items-center gap-0.5"
                      >
                        <Plus className="w-3 h-3" /> New
                      </button>
                    )}
                  </div>
                  {relOpps.length === 0 ? (
                    <p className="text-xs text-slate-400">No linked opportunities yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {relOpps.map(o => (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => onNavigate('Opportunities', o.id)}
                          className="w-full text-left py-2 hover:bg-slate-50 flex items-center justify-between gap-2"
                        >
                          <div className="truncate">
                            <p className="font-bold text-[#1E5BC6] truncate">{o.Name}</p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {o.StageName} · <span className="font-mono">{formatINR(o.Amount || 0)}</span>
                            </p>
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            );
          })()}

          {/* CONTACT RELATED OPPORTUNITIES */}
          {objectType === 'Contact' && (() => {
            const relOpps = repository.getOpportunities().filter(
              o => o.Primary_Contact__c === recordId || (record.AccountId && o.AccountId === record.AccountId)
            );
            return (
              <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="font-bold text-xs uppercase text-slate-500 tracking-wider flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-amber-600" />
                    Opportunities ({relOpps.length})
                  </span>
                  {capabilities.canCreateObject('Opportunity') && (
                    <button
                      type="button"
                      onClick={() => onOpenQuickCreate('Opportunity')}
                      className="text-[11px] font-semibold text-[#1E5BC6] hover:underline flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" /> New
                    </button>
                  )}
                </div>
                {relOpps.length === 0 ? (
                  <p className="text-xs text-slate-400">No opportunities linked to this contact.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {relOpps.map(o => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => onNavigate('Opportunities', o.id)}
                        className="w-full text-left py-2 hover:bg-slate-50 flex items-center justify-between"
                      >
                        <div className="truncate">
                          <p className="font-bold text-[#1E5BC6] truncate">{o.Name}</p>
                          <p className="text-[11px] text-slate-500">{o.StageName} · {formatINR(o.Amount || 0)}</p>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* CAMPAIGN RELATED LEADS & OPPORTUNITIES */}
          {objectType === 'Campaign' && (() => {
            const relLeads = repository.getLeads().filter(l => l.Campaign__c === recordId);
            const relOpps = repository.getOpportunities().filter(o => o.CampaignId === recordId);
            return (
              <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="font-bold text-xs uppercase text-slate-500 tracking-wider flex items-center gap-1.5">
                    <Megaphone className="w-3.5 h-3.5 text-pink-600" />
                    Campaign Attribution ({relLeads.length} Leads · {relOpps.length} Opps)
                  </span>
                </div>
                {relLeads.length === 0 && relOpps.length === 0 ? (
                  <p className="text-xs text-slate-400">No attributed leads or opportunities yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {relLeads.slice(0, 5).map(l => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => onNavigate('Leads', l.id)}
                        className="w-full text-left py-2 hover:bg-slate-50 flex items-center justify-between"
                      >
                        <div className="truncate">
                          <p className="font-bold text-[#1E5BC6] truncate">{l.Name}</p>
                          <p className="text-[11px] text-slate-500">Lead · {l.Status}</p>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </button>
                    ))}
                    {relOpps.slice(0, 5).map(o => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => onNavigate('Opportunities', o.id)}
                        className="w-full text-left py-2 hover:bg-slate-50 flex items-center justify-between"
                      >
                        <div className="truncate">
                          <p className="font-bold text-emerald-700 truncate">{o.Name}</p>
                          <p className="text-[11px] text-slate-500">Opp · {o.StageName} · {formatINR(o.Amount || 0)}</p>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* REFERRER RELATED REFERRALS & PAYOUT ACTIONS */}
          {objectType === 'Referrer' && (() => {
            const relReferrals = repository.getReferrals().filter(r => r.Referrer__c === recordId);
            return (
              <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="font-bold text-xs uppercase text-slate-500 tracking-wider flex items-center gap-1.5">
                    <Share2 className="w-3.5 h-3.5 text-[#00A38C]" />
                    Referral Payouts ({relReferrals.length})
                  </span>
                </div>
                {relReferrals.length === 0 ? (
                  <p className="text-xs text-slate-400">No referrals logged for this partner yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {relReferrals.map(ref => (
                      <div key={ref.id} className="py-2.5 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900">{ref.LeadName__c || ref.OpportunityName__c || ref.Name}</span>
                          <span className="font-mono font-bold text-slate-900">{formatINR(ref.Reward_Amount__c)}</span>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500">Status: <strong>{ref.Status__c}</strong></span>
                          {ref.Status__c === 'Pending' && capabilities.canEditObject('Referrer') && (
                            <button
                              type="button"
                              onClick={() => {
                                repository.updateReferralStatus(ref.id, 'Approved', currentUser);
                                showToast('Referral Approved', `${ref.Name} approved for payout.`, 'success');
                                refreshData();
                              }}
                              className="px-2 py-0.5 bg-[#1E5BC6] text-white font-bold rounded"
                            >
                              Approve
                            </button>
                          )}
                          {ref.Status__c === 'Approved' && capabilities.canEditObject('Referrer') && (
                            <button
                              type="button"
                              onClick={() => {
                                repository.updateReferralStatus(ref.id, 'Paid', currentUser);
                                showToast('Payout Settled', `${ref.Name} marked Paid.`, 'success');
                                refreshData();
                              }}
                              className="px-2 py-0.5 bg-[#00A38C] text-white font-bold rounded"
                            >
                              Mark Paid
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* COURSE RELATED LEADS & OPPORTUNITIES */}
          {objectType === 'Course' && (() => {
            const relLeads = repository.getLeads().filter(l => l.Course__c === recordId || l.CourseName__c === record.Name);
            const relOpps = repository.getOpportunities().filter(o => o.Course__c === recordId || o.CourseName__c === record.Name);
            return (
              <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="font-bold text-xs uppercase text-slate-500 tracking-wider">
                    Course Pipeline ({relLeads.length} Leads · {relOpps.length} Opps)
                  </span>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {relOpps.slice(0, 4).map(o => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => onNavigate('Opportunities', o.id)}
                      className="w-full text-left py-2 hover:bg-slate-50 flex items-center justify-between"
                    >
                      <div className="truncate">
                        <p className="font-bold text-[#1E5BC6] truncate">{o.Name}</p>
                        <p className="text-[11px] text-slate-500">{o.StageName} · {formatINR(o.Amount || 0)}</p>
                      </div>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  ))}
                  {relLeads.slice(0, 4).map(l => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => onNavigate('Leads', l.id)}
                      className="w-full text-left py-2 hover:bg-slate-50 flex items-center justify-between"
                    >
                      <div className="truncate">
                        <p className="font-bold text-slate-800 truncate">{l.Name}</p>
                        <p className="text-[11px] text-slate-500">Lead · {l.Status}</p>
                      </div>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  ))}
                  {relOpps.length === 0 && relLeads.length === 0 && (
                    <p className="text-xs text-slate-400 py-1">No inquiries for this course yet.</p>
                  )}
                </div>
              </div>
            );
          })()}

          {/* RELATED CAMPAIGN / REFERRER */}
          {(record.CampaignName || record.CampaignName__c) && objectType !== 'Campaign' && (
            <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs space-y-2">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="font-bold text-xs uppercase text-slate-400 tracking-wider">Source Campaign</span>
                <Megaphone className="w-4 h-4 text-pink-600" />
              </div>
              {capabilities.canViewModule('Campaigns') ? (
                <button
                  type="button"
                  onClick={() => {
                    const cmpId = record.CampaignId || record.Campaign__c;
                    if (cmpId) onNavigate('Campaigns', cmpId);
                  }}
                  className="w-full text-left font-bold text-[#1E5BC6] hover:underline text-xs flex items-center justify-between"
                >
                  <span>{record.CampaignName || record.CampaignName__c}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <p className="font-bold text-slate-900 text-xs">{record.CampaignName || record.CampaignName__c}</p>
              )}
            </div>
          )}

          {/* RECORD OWNER CARD */}
          <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs space-y-2">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="font-bold text-xs uppercase text-slate-400 tracking-wider">
                Assigned Owner
              </span>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setIsChangeOwnerOpen(true)}
                  className="text-[11px] font-semibold text-[#1E5BC6] hover:underline"
                >
                  Change
                </button>
              )}
            </div>
            <div className="flex items-center gap-3 pt-1">
              <div className="w-8 h-8 rounded-full bg-[#1E5BC6] text-white flex items-center justify-center font-bold text-xs">
                {record.OwnerName?.[0] || 'U'}
              </div>
              <div>
                <p className="font-bold text-slate-900 text-xs">{record.OwnerName || 'Unassigned'}</p>
                <p className="text-[11px] text-slate-500">SV Admissions Team</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CONVERT LEAD MODAL */}
      {convertingLead && (
        <LeadConversionModal
          lead={convertingLead}
          onClose={() => setConvertingLead(null)}
          onSuccess={(contactId) => {
            onNavigate('Contacts', contactId);
          }}
        />
      )}

      {/* CHANGE OWNER MODAL */}
      {isChangeOwnerOpen && (
        <ChangeOwnerModal
          objectType={objectType}
          record={record}
          onClose={() => setIsChangeOwnerOpen(false)}
          onSuccess={() => refreshData()}
        />
      )}
    </div>
  );
};
