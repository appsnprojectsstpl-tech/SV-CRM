/**
 * SV CRM - Global Quick Create Modal
 * Allows creating any object from anywhere in the application.
 */

import React, { useState } from 'react';
import { X, Plus, Sparkles } from 'lucide-react';
import { OBJECT_SCHEMAS } from '../../metadata/objectSchemas';
import { STAGE_METADATA_MAP } from '../../metadata/opportunityMapping';
import { normalizeLeadTrainingType } from '../../metadata/salesforceMappings';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { OpportunityStage } from '../../types/crm';

interface QuickCreateModalProps {
  objectType: string;
  onClose: () => void;
  onSuccess: (newRecordId: string) => void;
}

const DERIVED_FIELDS = new Set([
  'ExpectedRevenue',
  'IsClosed',
  'IsWon',
  'IsConverted',
  'IsHighPriority',
]);

function getLookupOptions(lookupObject?: string): { id: string; label: string }[] {
  switch (lookupObject) {
    case 'Account':
      return repository.getAccounts().map(a => ({ id: a.id, label: `${a.Name} (${a.Type})` }));
    case 'User':
      return repository.getUsers().map(u => ({ id: u.id, label: `${u.name} (${u.role})` }));
    case 'Campaign':
      return repository.getCampaigns().map(c => ({ id: c.id, label: c.Name }));
    case 'Course':
      return repository.getCourses().map(c => ({ id: c.id, label: c.Name }));
    case 'Contact':
      return repository.getContacts().map(c => ({ id: c.id, label: c.Name }));
    case 'Referrer':
      return repository.getReferrers().map(r => ({ id: r.id, label: `${r.Name} (${r.Referral_Code__c})` }));
    default:
      return [];
  }
}

export const QuickCreateModal: React.FC<QuickCreateModalProps> = ({
  objectType,
  onClose,
  onSuccess,
}) => {
  const { currentUser, showToast, refreshData } = useCRM();

  const schema = OBJECT_SCHEMAS[objectType] || OBJECT_SCHEMAS['Lead'];
  const leadFlowConfig = repository.getLeadFlowConfig();
  const [useAssignmentRule, setUseAssignmentRule] = useState<boolean>(
    () => objectType === 'Lead' && Boolean(leadFlowConfig.isActive && leadFlowConfig.autoAssignOnCreate)
  );

  // Form field state map
  const [formData, setFormData] = useState<Record<string, any>>(() => {
    const initial: Record<string, any> = {};
    schema.fields.forEach(f => {
      if (f.apiName === 'Probability' && objectType === 'Opportunity') {
        initial[f.apiName] = 25;
      } else if (f.apiName === 'ExpectedRevenue' && objectType === 'Opportunity') {
        initial[f.apiName] = 37500;
      } else if (f.apiName === 'IsClosed' || f.apiName === 'IsWon' || f.apiName === 'IsConverted' || f.apiName === 'IsHighPriority') {
        initial[f.apiName] = false;
      } else if (f.apiName === 'Loss_Reason__c' || f.apiName === 'Unqualified_Reason__c') {
        initial[f.apiName] = '';
      } else if (f.apiName === 'ConvertedDate') {
        initial[f.apiName] = '';
      } else if (f.type === 'lookup') {
        if (f.apiName === 'OwnerId') {
          initial[f.apiName] = currentUser.id;
        } else if (f.required) {
          const opts = getLookupOptions(f.lookupObject);
          initial[f.apiName] = opts[0]?.id || '';
        } else {
          initial[f.apiName] = '';
        }
      } else if (f.picklistOptions?.length) {
        if (f.apiName === 'Priority') {
          initial[f.apiName] = 'Normal';
        } else if (f.required || f.apiName === 'Status' || f.apiName === 'StageName' || f.apiName === 'Rating') {
          initial[f.apiName] = f.picklistOptions[0];
        } else {
          initial[f.apiName] = '';
        }
      } else if (f.type === 'boolean') {
        initial[f.apiName] = f.apiName === 'WhatsApp_Opt_In__c' || f.apiName === 'Email_Opt_In__c' || f.apiName === 'Is_Active__c';
      } else if (f.type === 'currency') {
        initial[f.apiName] = 150000;
      } else if (f.type === 'number') {
        initial[f.apiName] = 1;
      } else if (f.type === 'date') {
        initial[f.apiName] = new Date().toISOString().substring(0, 10);
      } else if (f.apiName === 'Country' || f.apiName === 'MailingCountry' || f.apiName === 'BillingCountry') {
        initial[f.apiName] = 'India';
      } else if (f.apiName === 'Training_Type__c' && objectType === 'Lead') {
        initial[f.apiName] = 'Finance & Accounts';
      } else {
        initial[f.apiName] = '';
      }
    });
    return initial;
  });

  const handleFieldChange = (apiName: string, value: any) => {
    setFormData(prev => {
      const next = { ...prev, [apiName]: value };
      if (objectType === 'Opportunity') {
        if (apiName === 'StageName') {
          const meta = STAGE_METADATA_MAP[value as OpportunityStage];
          if (meta) {
            next.Probability = meta.probability;
            next.ForecastCategoryName = meta.forecastCategory;
            next.IsClosed = meta.isClosed;
            next.IsWon = meta.isWon;
          }
        }
        const amt = Number(next.Amount || 0);
        const prob = Number(next.Probability || 0);
        next.ExpectedRevenue = Math.round((amt * prob) / 100);
      } else if (objectType === 'Lead' && apiName === 'Status') {
        next.IsConverted = value === 'Converted';
      } else if (objectType === 'Lead' && apiName === 'Course__c') {
        const crs = repository.getCourses().find(c => c.id === value);
        const normalizedTt = normalizeLeadTrainingType(crs?.Category__c);
        if (normalizedTt) {
          next.Training_Type__c = normalizedTt;
        }
      } else if (objectType === 'Campaign' && apiName === 'Status') {
        next.IsActive = value === 'In Progress';
      } else if (objectType === 'Task') {
        if (apiName === 'Status') next.IsClosed = value === 'Completed';
        if (apiName === 'Priority') next.IsHighPriority = value === 'High';
      }
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Check required fields
    for (const f of schema.fields) {
      if (f.required && !formData[f.apiName]) {
        showToast('Validation Error', `${f.label} is required.`, 'error');
        return;
      }
    }

    const payload =
      objectType === 'Lead'
        ? { ...formData, useAssignmentRule }
        : formData;
    const created = repository.createRecord(objectType, payload, currentUser);
    const assignedMsg =
      objectType === 'Lead' && created?.OwnerName
        ? ` Assigned to ${created.OwnerName}${created.Assignment_Rule_Applied__c ? ` (${created.Assignment_Rule_Applied__c})` : ''}.`
        : '';
    showToast('Record Created Successfully', `Created new ${schema.label}.${assignedMsg}`, 'success');
    refreshData();
    onSuccess(created.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
        {/* HEADER */}
        <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 font-bold text-base">
            <Plus className="w-5 h-5 text-[#00A38C]" />
            <span>New {schema.label}</span>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* FORM BODY */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 text-xs flex-1">
          {objectType === 'Lead' && (
            <label
              htmlFor="qc-use-assignment-rule"
              className="flex items-start gap-2.5 p-3 bg-blue-50 border border-blue-200 rounded-lg cursor-pointer"
            >
              <input
                id="qc-use-assignment-rule"
                type="checkbox"
                checked={useAssignmentRule}
                onChange={e => setUseAssignmentRule(e.target.checked)}
                className="mt-0.5 rounded text-[#1E5BC6] w-4 h-4"
              />
              <div>
                <span className="font-bold text-slate-900 inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-[#1E5BC6]" />
                  Assign using active Lead Assignment Rule
                </span>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Routes across 2 distributed Counsellor Queues, assigns immediately to the First Available counsellor with a 15-minute grace window, and creates a First-Touch Call Task.
                </p>
              </div>
            </label>
          )}

          {schema.sections.map((sec) => (
            <div key={sec.title} className="space-y-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
              <h4 className="font-bold uppercase text-[11px] text-slate-700 tracking-wider border-b pb-1 border-slate-200">
                {sec.title}
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {sec.fields.map((fieldApiName) => {
                  const fieldDef = schema.fields.find(f => f.apiName === fieldApiName);
                  if (!fieldDef) return null;

                  const isReadOnlyDerived = DERIVED_FIELDS.has(fieldApiName);
                  const isAutoAssignedOwner = objectType === 'Lead' && fieldApiName === 'OwnerId' && useAssignmentRule;
                  const lookupOptions = fieldDef.type === 'lookup' ? getLookupOptions(fieldDef.lookupObject) : [];
                  const inputId = `qc-${fieldApiName}`;

                  return (
                    <div key={fieldApiName} className="space-y-1">
                      <label htmlFor={inputId} className="block font-semibold text-slate-700">
                        {fieldDef.label} {fieldDef.required && <span className="text-rose-500">*</span>}
                      </label>

                      {isReadOnlyDerived ? (
                        <input
                          id={inputId}
                          type="text"
                          value={
                            fieldDef.type === 'boolean'
                              ? formData[fieldApiName]
                                ? 'Yes (Auto)'
                                : 'No (Auto)'
                              : `₹${Number(formData[fieldApiName] || 0).toLocaleString('en-IN')} (Auto)`
                          }
                          readOnly
                          className="w-full p-2 bg-slate-100 border border-slate-200 rounded text-slate-500 cursor-not-allowed"
                        />
                      ) : isAutoAssignedOwner ? (
                        <input
                          id={inputId}
                          type="text"
                          value="Auto-assigned on save (Lead Assignment Rule)"
                          readOnly
                          className="w-full p-2 bg-blue-50 border border-blue-200 rounded text-[#1E5BC6] font-semibold cursor-not-allowed"
                        />
                      ) : fieldDef.type === 'lookup' ? (
                        <select
                          id={inputId}
                          value={formData[fieldApiName] || ''}
                          onChange={e => handleFieldChange(fieldApiName, e.target.value)}
                          className="w-full p-2 bg-white border border-slate-300 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                          required={fieldDef.required}
                        >
                          {!fieldDef.required && <option value="">-- None --</option>}
                          {lookupOptions.map(opt => (
                            <option key={opt.id} value={opt.id}>{opt.label}</option>
                          ))}
                        </select>
                      ) : fieldDef.type === 'picklist' ? (
                        <select
                          id={inputId}
                          value={formData[fieldApiName] || ''}
                          onChange={e => handleFieldChange(fieldApiName, e.target.value)}
                          className="w-full p-2 bg-white border border-slate-300 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                          required={fieldDef.required}
                        >
                          {!fieldDef.required && <option value="">-- Select --</option>}
                          {fieldDef.picklistOptions?.map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      ) : fieldDef.type === 'textarea' ? (
                        <textarea
                          id={inputId}
                          value={formData[fieldApiName] || ''}
                          onChange={e => handleFieldChange(fieldApiName, e.target.value)}
                          rows={2}
                          className="w-full p-2 bg-white border border-slate-300 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                        />
                      ) : fieldDef.type === 'boolean' ? (
                        <input
                          id={inputId}
                          type="checkbox"
                          checked={!!formData[fieldApiName]}
                          onChange={e => handleFieldChange(fieldApiName, e.target.checked)}
                          className="rounded text-[#1E5BC6] w-4 h-4"
                        />
                      ) : (
                        <input
                          id={inputId}
                          type={fieldDef.type === 'number' || fieldDef.type === 'currency' ? 'number' : fieldDef.type === 'date' ? 'date' : 'text'}
                          value={formData[fieldApiName] ?? ''}
                          onChange={e => handleFieldChange(fieldApiName, e.target.value)}
                          className="w-full p-2 bg-white border border-slate-300 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                          required={fieldDef.required}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {/* FOOTER ACTIONS */}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 text-slate-700 font-semibold rounded hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-xs"
            >
              Save Record
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
