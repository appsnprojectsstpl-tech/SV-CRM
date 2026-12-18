/**
 * SV CRM - Highlights Panel Component for Record Page Header
 * Displays object icon, record title, 4-6 compact key fields & quick action buttons.
 */

import React, { useState } from 'react';
import {
  Edit2,
  Copy,
  Trash2,
  UserCheck,
  Send,
  ArrowRightCircle,
  Bookmark,
  Share2,
  PhoneCall,
  Check,
  Lock
} from 'lucide-react';
import { ObjectSchema } from '../../types/crm';
import { formatINR, formatDate, formatIndianPhone } from '../../utils/formatters';

interface HighlightsPanelProps {
  schema: ObjectSchema;
  record: any;
  onEdit: () => void;
  onClone: () => void;
  onDelete: () => void;
  onChangeOwner: () => void;
  onSendWhatsApp: () => void;
  onConvertLead?: () => void;
  canEdit?: boolean;
  canCreate?: boolean;
  canDelete?: boolean;
  canSendWhatsApp?: boolean;
  isReadOnly?: boolean;
}

export const HighlightsPanel: React.FC<HighlightsPanelProps> = ({
  schema,
  record,
  onEdit,
  onClone,
  onDelete,
  onChangeOwner,
  onSendWhatsApp,
  onConvertLead,
  canEdit = true,
  canCreate = true,
  canDelete = true,
  canSendWhatsApp = true,
  isReadOnly = false,
}) => {
  const [isFollowing, setIsFollowing] = useState(false);

  const titleName = record.Name || record.Subject || `${record.FirstName || ''} ${record.LastName || ''}`.trim() || 'Record';

  // Get top key fields from schema
  const keyFieldNames = schema.defaultListColumns.slice(1, 6);

  const HIGHLIGHT_LABELS: Record<string, string> = {
    AccountName: 'Account Name',
    OwnerName: 'Owner',
    CourseName__c: 'Course Interested',
    CampaignName: 'Campaign',
    Related_Record_Name__c: 'Related To',
  };

  const renderHighlightValue = (fieldName: string) => {
    const fieldDef = schema.fields.find(f => f.apiName === fieldName) || { apiName: fieldName, label: fieldName, type: 'text' };
    const val = record[fieldName];

    if (val === undefined || val === null || val === '') return <span className="text-slate-400">-</span>;

    if (fieldDef.type === 'currency') return <span className="font-mono font-bold text-slate-900">{formatINR(val)}</span>;
    if (fieldDef.type === 'phone') return <span className="font-mono text-slate-800">{formatIndianPhone(val)}</span>;
    if (fieldDef.type === 'date') return <span className="text-slate-800">{formatDate(val)}</span>;
    if (fieldName === 'Probability') return <span className="font-mono font-bold text-slate-800">{val}%</span>;
    if (fieldDef.type === 'boolean') return <span className="font-semibold text-slate-800">{val ? 'Yes' : 'No'}</span>;

    return <span className="font-semibold text-slate-800">{String(val)}</span>;
  };

  return (
    <div className="bg-white border-b border-[#D8DDE6] p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* LEFT: Object Icon & Title Header */}
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-lg bg-[#1E5BC6] text-white flex items-center justify-center font-bold text-xl shadow-md">
            {schema.label[0]}
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase text-slate-400 tracking-wider">
                {schema.label}
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-xs text-slate-500">Owner: <strong className="text-slate-800">{record.OwnerName || 'Unassigned'}</strong></span>
              {isReadOnly && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                  <Lock className="w-3 h-3" />
                  <span>Read-Only</span>
                </span>
              )}
            </div>

            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight leading-tight mt-0.5">
              {titleName}
            </h1>
          </div>
        </div>

        {/* RIGHT: Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {schema.objectKey === 'Lead' && !record.IsConverted && record.Status !== 'Converted' && onConvertLead && (
            <button
              onClick={onConvertLead}
              className="px-3.5 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold text-xs rounded shadow-xs flex items-center gap-1.5 transition-transform active:scale-95"
            >
              <ArrowRightCircle className="w-4 h-4" />
              <span>Convert Lead</span>
            </button>
          )}

          {canSendWhatsApp && (
            <button
              onClick={onSendWhatsApp}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded shadow-xs flex items-center gap-1.5 transition-transform active:scale-95"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send WhatsApp</span>
            </button>
          )}

          {canEdit && (
            <button
              onClick={onEdit}
              className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs rounded flex items-center gap-1.5"
            >
              <Edit2 className="w-3.5 h-3.5 text-slate-500" />
              <span>Edit</span>
            </button>
          )}

          {canEdit && (
            <button
              onClick={onChangeOwner}
              className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs rounded flex items-center gap-1.5"
            >
              <UserCheck className="w-3.5 h-3.5 text-slate-500" />
              <span>Change Owner</span>
            </button>
          )}

          {canCreate && (
            <button
              onClick={onClone}
              className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs rounded flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5 text-slate-500" />
              <span>Clone</span>
            </button>
          )}

          <button
            onClick={() => setIsFollowing(!isFollowing)}
            className={`px-3 py-1.5 border rounded text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              isFollowing
                ? 'bg-blue-50 border-[#1E5BC6] text-[#1E5BC6]'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isFollowing ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5 text-slate-500" />}
            <span>{isFollowing ? 'Following' : 'Follow'}</span>
          </button>

          {canDelete && (
            <button
              onClick={onDelete}
              title="Delete Record"
              aria-label="Delete Record"
              className="p-1.5 border border-slate-300 bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 rounded"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* HIGHLIGHT FIELDS GRID */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 pt-4 mt-4 border-t border-slate-100 text-xs">
        {keyFieldNames.map((colName) => {
          const fieldDef = schema.fields.find(f => f.apiName === colName);
          const label = fieldDef?.label || HIGHLIGHT_LABELS[colName];
          if (!label) return null;

          return (
            <div key={colName} className="space-y-0.5">
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{label}</p>
              <div className="truncate">{renderHighlightValue(colName)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
