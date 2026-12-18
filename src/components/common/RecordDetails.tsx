/**
 * SV CRM - RecordDetails Component (Collapsible Sections & Inline Field Editing)
 */

import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Edit2, Check, X, HelpCircle } from 'lucide-react';
import { ObjectSchema } from '../../types/crm';
import { formatINR, formatDate, formatIndianPhone } from '../../utils/formatters';
import { repository } from '../../data/dataLayer';

interface RecordDetailsProps {
  schema: ObjectSchema;
  record: any;
  onSaveField: (fieldApiName: string, newValue: any) => void;
  readOnly?: boolean;
}

const DERIVED_FIELDS = new Set([
  'ExpectedRevenue',
  'IsClosed',
  'IsWon',
  'IsConverted',
  'IsHighPriority',
]);

function getLookupDisplayKey(objectKey: string, fieldApiName: string): string | undefined {
  if (fieldApiName === 'ParentId') {
    return objectKey === 'Campaign' ? 'ParentCampaignName' : 'ParentAccountName';
  }
  const map: Record<string, string> = {
    AccountId: 'AccountName',
    OwnerId: 'OwnerName',
    CampaignId: 'CampaignName',
    Campaign__c: 'CampaignName__c',
    Course__c: 'CourseName__c',
    Primary_Contact__c: 'PrimaryContactName__c',
    Referrer__c: 'ReferrerName__c',
  };
  return map[fieldApiName];
}

function getLookupSelectOptions(lookupObject?: string): { id: string; label: string }[] {
  switch (lookupObject) {
    case 'Account':
      return repository.getAccounts().map(a => ({ id: a.id, label: a.Name }));
    case 'User':
      return repository.getUsers().map(u => ({ id: u.id, label: u.name }));
    case 'Campaign':
      return repository.getCampaigns().map(c => ({ id: c.id, label: c.Name }));
    case 'Course':
      return repository.getCourses().map(c => ({ id: c.id, label: c.Name }));
    case 'Contact':
      return repository.getContacts().map(c => ({ id: c.id, label: c.Name }));
    case 'Referrer':
      return repository.getReferrers().map(r => ({ id: r.id, label: r.Name }));
    default:
      return [];
  }
}

export const RecordDetails: React.FC<RecordDetailsProps> = ({ schema, record, onSaveField, readOnly = false }) => {
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [editingField, setEditingField] = useState<string | null>(null);
  const [tempValue, setTempValue] = useState<any>(null);

  const toggleSection = (title: string) => {
    setCollapsedSections(prev => ({ ...prev, [title]: !prev[title] }));
  };

  const handleStartEdit = (fieldApiName: string) => {
    if (readOnly) return;
    setEditingField(fieldApiName);
    setTempValue(record[fieldApiName] ?? '');
  };

  const handleSave = (fieldApiName: string) => {
    onSaveField(fieldApiName, tempValue);
    setEditingField(null);
  };

  const renderFieldInput = (fieldDef: any) => {
    if (fieldDef.type === 'lookup') {
      const options = getLookupSelectOptions(fieldDef.lookupObject);
      return (
        <select
          value={tempValue || ''}
          onChange={(e) => setTempValue(e.target.value)}
          className="w-full p-1.5 bg-slate-50 border border-[#1E5BC6] rounded text-xs focus:ring-1 focus:ring-[#1E5BC6]"
        >
          {!fieldDef.required && <option value="">-- None --</option>}
          {options.map((opt) => (
            <option key={opt.id} value={opt.id}>{opt.label}</option>
          ))}
        </select>
      );
    }
    if (fieldDef.type === 'picklist') {
      return (
        <select
          value={tempValue}
          onChange={(e) => setTempValue(e.target.value)}
          className="w-full p-1.5 bg-slate-50 border border-[#1E5BC6] rounded text-xs focus:ring-1 focus:ring-[#1E5BC6]"
        >
          {!fieldDef.required && <option value="">-- None --</option>}
          {fieldDef.picklistOptions?.map((opt: string) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      );
    }
    if (fieldDef.type === 'textarea') {
      return (
        <textarea
          value={tempValue}
          onChange={(e) => setTempValue(e.target.value)}
          rows={3}
          className="w-full p-1.5 bg-slate-50 border border-[#1E5BC6] rounded text-xs focus:ring-1 focus:ring-[#1E5BC6]"
        />
      );
    }
    if (fieldDef.type === 'boolean') {
      return (
        <input
          type="checkbox"
          checked={!!tempValue}
          onChange={(e) => setTempValue(e.target.checked)}
          className="rounded text-[#1E5BC6] focus:ring-[#1E5BC6] w-4 h-4"
        />
      );
    }
    return (
      <input
        type={fieldDef.type === 'number' || fieldDef.type === 'currency' ? 'number' : fieldDef.type === 'date' ? 'date' : 'text'}
        value={tempValue}
        onChange={(e) => setTempValue(e.target.value)}
        className="w-full p-1.5 bg-slate-50 border border-[#1E5BC6] rounded text-xs focus:ring-1 focus:ring-[#1E5BC6]"
        autoFocus
      />
    );
  };

  const renderFieldValueDisplay = (fieldDef: any, val: any) => {
    if (fieldDef.type === 'boolean') {
      return val ? <span className="text-emerald-600 font-bold">Yes</span> : <span className="text-slate-400">No</span>;
    }
    if (val === undefined || val === null || val === '') return <span className="text-slate-300">-</span>;

    if (fieldDef.type === 'lookup') {
      const displayKey = getLookupDisplayKey(schema.objectKey, fieldDef.apiName);
      const displayName = (displayKey && record[displayKey]) || getLookupSelectOptions(fieldDef.lookupObject).find(o => o.id === val)?.label || val;
      return <span className="text-[#1E5BC6] font-semibold">{String(displayName)}</span>;
    }
    if (fieldDef.type === 'currency') return <span className="font-mono font-medium text-slate-900">{formatINR(val)}</span>;
    if (fieldDef.type === 'phone') return <span className="font-mono text-slate-800">{formatIndianPhone(val)}</span>;
    if (fieldDef.type === 'date') return <span className="text-slate-800">{formatDate(val)}</span>;
    if (fieldDef.apiName === 'Probability') return <span className="font-mono font-semibold text-slate-800">{val}%</span>;

    return <span className="text-slate-800 font-medium">{String(val)}</span>;
  };

  return (
    <div className="bg-white rounded-lg border border-[#D8DDE6] p-4 shadow-xs space-y-6">
      {schema.sections.map((sec) => {
        const isCollapsed = collapsedSections[sec.title];

        return (
          <div key={sec.title} className="border-b border-slate-100 pb-4 last:border-none last:pb-0">
            {/* SECTION HEADER */}
            <button
              onClick={() => toggleSection(sec.title)}
              className="w-full flex items-center justify-between font-bold text-xs uppercase text-slate-700 tracking-wider pb-2 border-b border-slate-200 hover:text-[#1E5BC6] transition-colors"
            >
              <span>{sec.title}</span>
              {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {!isCollapsed && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
                {sec.fields.map((fieldApiName) => {
                  const fieldDef = schema.fields.find(f => f.apiName === fieldApiName);
                  if (!fieldDef) return null;

                  const isEditing = editingField === fieldApiName;
                  const isDerived =
                    DERIVED_FIELDS.has(fieldApiName) ||
                    (fieldApiName === 'Name' && (schema.objectKey === 'Lead' || schema.objectKey === 'Contact'));
                  const val = record[fieldApiName];

                  return (
                    <div
                      key={fieldApiName}
                      className="p-2 rounded border border-transparent hover:border-slate-200 hover:bg-slate-50 transition-colors group relative"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                          <span>{fieldDef.label}</span>
                          {fieldDef.required && <span className="text-rose-500 font-bold">*</span>}
                          {fieldDef.helpText && (
                            <span title={fieldDef.helpText} className="cursor-help text-slate-400">
                              <HelpCircle className="w-3 h-3" />
                            </span>
                          )}
                        </div>

                        {!readOnly && !isEditing && !isDerived && (
                          <button
                            onClick={() => handleStartEdit(fieldApiName)}
                            className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-[#1E5BC6] rounded transition-opacity"
                            title={`Edit ${fieldDef.label}`}
                            aria-label={`Edit ${fieldDef.label}`}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {isEditing ? (
                        <div className="flex items-center gap-2 mt-1">
                          {renderFieldInput(fieldDef)}
                          <button
                            onClick={() => handleSave(fieldApiName)}
                            className="p-1.5 bg-[#1E5BC6] text-white rounded hover:bg-[#1849a3]"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setEditingField(null)}
                            className="p-1.5 bg-slate-200 text-slate-600 rounded hover:bg-slate-300"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="text-xs pt-0.5">{renderFieldValueDisplay(fieldDef, val)}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
