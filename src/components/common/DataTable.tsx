/**
 * SV CRM - Metadata-Driven DataTable Component
 * Features: Sticky Header, Sort, Row Checkboxes, Inline Editing, Row Actions, Mass Actions, Pagination & Skeletons.
 */

import React, { useState } from 'react';
import {
  ChevronUp,
  ChevronDown,
  MoreVertical,
  Edit2,
  Copy,
  Trash2,
  UserCheck,
  Send,
  ArrowRightCircle,
  Check,
  X,
  FileSpreadsheet
} from 'lucide-react';
import { ObjectSchema } from '../../types/crm';
import { formatINR, formatDate, formatIndianPhone } from '../../utils/formatters';

interface DataTableProps {
  schema: ObjectSchema;
  data: any[];
  columns: string[];
  selectedIds: string[];
  onSelectRow: (id: string) => void;
  onSelectAll: () => void;
  onRowClick: (record: any) => void;
  onInlineEdit?: (id: string, fieldApiName: string, newValue: any) => void;
  onRowAction?: (action: string, record: any) => void;
  isLoading?: boolean;
  density?: 'comfortable' | 'compact';
  sortColumn?: string;
  sortDirection?: 'asc' | 'desc';
  onSort?: (col: string) => void;
  canEdit?: boolean;
  canCreate?: boolean;
  canDelete?: boolean;
  canConvertLead?: boolean;
  canSendWhatsApp?: boolean;
  allowSelection?: boolean;
}

export const DataTable: React.FC<DataTableProps> = ({
  schema,
  data,
  columns,
  selectedIds,
  onSelectRow,
  onSelectAll,
  onRowClick,
  onInlineEdit,
  onRowAction,
  isLoading = false,
  density = 'comfortable',
  sortColumn,
  sortDirection,
  onSort,
  canEdit = true,
  canCreate = true,
  canDelete = true,
  canConvertLead = true,
  canSendWhatsApp = true,
  allowSelection = true
}) => {
  const [editingCell, setEditingCell] = useState<{ id: string; field: string; value: any } | null>(null);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  const DISPLAY_COLUMN_LABELS: Record<string, string> = {
    AccountName: 'Account Name',
    OwnerName: 'Owner',
    CourseName__c: 'Course (Custom)',
    CampaignName: 'Primary Campaign Source',
    CampaignName__c: 'Campaign (Custom)',
    PrimaryContactName__c: 'Primary Contact (Custom)',
    ReferrerName__c: 'Referrer (Custom)',
    ParentAccountName: 'Parent Account',
    ParentCampaignName: 'Parent Campaign',
    Related_Record_Name__c: 'Related To',
    createdDate: 'Created Date',
    lastModifiedDate: 'Last Modified',
  };

  const getFieldDef = (apiName: string) => {
    return (
      schema.fields.find(f => f.apiName === apiName) || {
        apiName,
        label: DISPLAY_COLUMN_LABELS[apiName] || apiName,
        type: 'text',
      }
    );
  };

  const renderCellValue = (record: any, fieldApiName: string) => {
    const fieldDef = getFieldDef(fieldApiName);
    const val = record[fieldApiName];

    if (val === undefined || val === null || val === '') return <span className="text-slate-300">-</span>;

    if (fieldDef.type === 'currency') {
      return <span className="font-mono font-medium text-slate-900">{formatINR(val)}</span>;
    }
    if (fieldDef.type === 'date' || fieldApiName === 'createdDate' || fieldApiName === 'lastModifiedDate') {
      return <span className="text-slate-600">{formatDate(val)}</span>;
    }
    if (fieldDef.type === 'phone') {
      return <span className="font-mono text-slate-700">{formatIndianPhone(val)}</span>;
    }
    if (fieldApiName === 'Probability') {
      return <span className="font-mono font-semibold text-slate-700">{val}%</span>;
    }
    if (fieldDef.type === 'picklist') {
      let badgeColor = 'bg-slate-100 text-slate-700';
      if (
        val === 'Hot' ||
        val === 'Qualified' ||
        val === 'Enrolled' ||
        val === 'Active' ||
        val === 'In Progress' ||
        val === 'Completed' ||
        val === 'Closed Won' ||
        val === 'Converted' ||
        val === 'Closed'
      ) {
        badgeColor = 'bg-emerald-50 text-emerald-700 border border-emerald-200';
      } else if (val === 'Demo Confirmed') {
        badgeColor = 'bg-indigo-50 text-indigo-700 border border-indigo-200';
      } else if (
        val === 'Warm' ||
        val === 'Counselling In Progress' ||
        val === 'On Hold / Next Batch' ||
        val === 'Planned' ||
        val === 'Counselling Scheduled' ||
        val === 'Fee Negotiation / EMI Review' ||
        val === 'Commit'
      ) {
        badgeColor = 'bg-amber-50 text-amber-700 border border-amber-200';
      } else if (
        val === 'Cold' ||
        val === 'Unqualified' ||
        val === 'Lost' ||
        val === 'Closed Lost' ||
        val === 'Not Converted' ||
        val === 'Aborted' ||
        val === 'Deferred' ||
        val === 'Omitted'
      ) {
        badgeColor = 'bg-rose-50 text-rose-700 border border-rose-200';
      } else if (
        val === 'New' ||
        val === 'New Enquiry' ||
        val === 'Not Started' ||
        val === 'Joined Demo' ||
        val === 'Pipeline'
      ) {
        badgeColor = 'bg-blue-50 text-blue-700 border border-blue-200';
      } else if (val === 'Fee Quote Shared' || val === 'Best Case') {
        badgeColor = 'bg-sky-50 text-sky-700 border border-sky-200';
      }

      return (
        <span className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded ${badgeColor}`}>
          {val}
        </span>
      );
    }
    if (fieldDef.type === 'boolean') {
      return val ? <span className="text-emerald-600 font-bold">Yes</span> : <span className="text-slate-400">No</span>;
    }

    return <span className="text-slate-800">{String(val)}</span>;
  };

  const handleCellDoubleClick = (e: React.MouseEvent, record: any, fieldApiName: string) => {
    e.stopPropagation();
    if (!canEdit) return;
    const fieldDef = getFieldDef(fieldApiName);
    // Don't inline-edit system/formula fields or lookups without modal
    if (
      fieldApiName === 'id' ||
      fieldApiName === 'createdDate' ||
      fieldApiName === 'ExpectedRevenue' ||
      fieldApiName === 'IsClosed' ||
      fieldApiName === 'IsWon' ||
      fieldApiName === 'IsConverted' ||
      fieldApiName === 'IsHighPriority' ||
      (fieldApiName === 'Name' && (schema.objectKey === 'Lead' || schema.objectKey === 'Contact')) ||
      fieldDef.type === 'lookup'
    ) {
      return;
    }
    setEditingCell({ id: record.id, field: fieldApiName, value: record[fieldApiName] || '' });
  };

  const handleSaveInlineEdit = () => {
    if (editingCell && onInlineEdit) {
      onInlineEdit(editingCell.id, editingCell.field, editingCell.value);
    }
    setEditingCell(null);
  };

  const isAllSelected = data.length > 0 && selectedIds.length === data.length;

  const rowPaddingClass = density === 'compact' ? 'py-1.5 px-2.5 text-xs' : 'py-2.5 px-2.5 text-xs';

  return (
    <div className="bg-white rounded-lg border border-[#D8DDE6] shadow-xs overflow-hidden">
      <div className="overflow-x-auto max-h-[calc(100vh-250px)]">
        <table className="w-full table-auto text-left border-collapse">
          {/* STICKY TABLE HEADER */}
          <thead className="bg-slate-50 text-slate-700 font-bold text-xs border-b border-slate-200 sticky top-0 z-20 shadow-xs">
            <tr>
              {allowSelection && (
                <th className="w-9 py-2.5 px-2 text-center border-r border-slate-200">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={onSelectAll}
                    aria-label="Select all records"
                    className="rounded border-slate-300 text-[#1E5BC6] focus:ring-[#1E5BC6] cursor-pointer"
                  />
                </th>
              )}
              {columns.map((col) => {
                const fieldDef = getFieldDef(col);
                const isSorted = sortColumn === col;

                return (
                  <th
                    key={col}
                    onClick={() => onSort && onSort(col)}
                    className="py-2.5 px-2.5 font-semibold text-slate-700 cursor-pointer hover:bg-slate-100 transition-colors border-r border-slate-200 select-none"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="leading-tight">{fieldDef.label}</span>
                      {isSorted ? (
                        sortDirection === 'asc' ? (
                          <ChevronUp className="w-3.5 h-3.5 text-[#1E5BC6] shrink-0" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[#1E5BC6] shrink-0" />
                        )
                      ) : (
                        <div className="w-3.5 h-3.5 shrink-0" />
                      )}
                    </div>
                  </th>
                );
              })}
              <th className="w-12 py-2.5 px-2 text-center">Actions</th>
            </tr>
          </thead>

          {/* TABLE BODY */}
          <tbody className="divide-y divide-slate-200">
            {isLoading ? (
              // SKELETON LOADERS
              Array.from({ length: 6 }).map((_, i) => (
                <tr key={i} className="animate-pulse">
                  {allowSelection && <td className="p-3 text-center"><div className="w-4 h-4 bg-slate-200 rounded mx-auto" /></td>}
                  {columns.map((c) => (
                    <td key={c} className="p-3"><div className="h-4 bg-slate-200 rounded w-3/4" /></td>
                  ))}
                  <td className="p-3 text-center"><div className="w-4 h-4 bg-slate-200 rounded mx-auto" /></td>
                </tr>
              ))
            ) : data.length === 0 ? (
              // EMPTY STATE
              <tr>
                <td colSpan={columns.length + (allowSelection ? 2 : 1)} className="py-12 text-center text-slate-500">
                  <p className="text-sm font-semibold">No records found</p>
                  <p className="text-xs text-slate-400 mt-1">Try adjusting your list filters or search query.</p>
                </td>
              </tr>
            ) : (
              data.map((record) => {
                const isSelected = selectedIds.includes(record.id);

                return (
                  <tr
                    key={record.id}
                    onClick={() => onRowClick(record)}
                    className={`hover:bg-blue-50/50 cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/80' : 'even:bg-slate-50/30'
                    }`}
                  >
                    {/* Checkbox cell */}
                    {allowSelection && (
                      <td
                        onClick={(e) => { e.stopPropagation(); onSelectRow(record.id); }}
                        className="py-3 px-3 text-center border-r border-slate-100"
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          className="rounded border-slate-300 text-[#1E5BC6] focus:ring-[#1E5BC6] cursor-pointer"
                        />
                      </td>
                    )}

                    {/* Data Cells */}
                    {columns.map((col, idx) => {
                      const isEditing = editingCell?.id === record.id && editingCell?.field === col;
                      const fieldDef = getFieldDef(col);

                      return (
                        <td
                          key={col}
                          onDoubleClick={(e) => handleCellDoubleClick(e, record, col)}
                          title={record[col] !== undefined && record[col] !== null ? String(record[col]) : undefined}
                          className={`${rowPaddingClass} border-r border-slate-100 max-w-[155px] truncate ${
                            idx === 0 ? 'font-semibold text-[#1E5BC6] hover:underline' : ''
                          }`}
                        >
                          {isEditing ? (
                            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              {fieldDef.type === 'picklist' ? (
                                <select
                                  value={editingCell.value}
                                  onChange={(e) => setEditingCell({ ...editingCell, value: e.target.value })}
                                  className="p-1 border border-[#1E5BC6] rounded text-xs focus:outline-none"
                                >
                                  {fieldDef.picklistOptions?.map(opt => (
                                    <option key={opt} value={opt}>{opt}</option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  value={editingCell.value}
                                  onChange={(e) => setEditingCell({ ...editingCell, value: e.target.value })}
                                  className="p-1 border border-[#1E5BC6] rounded text-xs w-full focus:outline-none"
                                  autoFocus
                                />
                              )}
                              <button onClick={handleSaveInlineEdit} className="p-1 text-emerald-600 hover:bg-emerald-50 rounded">
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => setEditingCell(null)} className="p-1 text-slate-400 hover:bg-slate-100 rounded">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            renderCellValue(record, col)
                          )}
                        </td>
                      );
                    })}

                    {/* Action Row Menu */}
                    <td
                      onClick={(e) => e.stopPropagation()}
                      className="py-3 px-3 text-center relative"
                    >
                      <button
                        onClick={() => setActiveMenuId(activeMenuId === record.id ? null : record.id)}
                        className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {activeMenuId === record.id && (
                        <div className="absolute right-2 top-8 w-44 bg-white text-slate-800 rounded-md shadow-2xl border border-slate-200 py-1 z-30 text-left">
                          <button
                            onClick={() => { onRowAction?.(canEdit ? 'edit' : 'view', record); setActiveMenuId(null); }}
                            className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 flex items-center gap-2"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-slate-500" />
                            <span>{canEdit ? 'Edit Record' : 'View Record'}</span>
                          </button>
                          {schema.objectKey === 'Lead' &&
                            canConvertLead &&
                            !record.IsConverted &&
                            record.Status !== 'Converted' && (
                              <button
                                onClick={() => { onRowAction?.('convert', record); setActiveMenuId(null); }}
                                className="w-full text-left px-3 py-1.5 text-xs hover:bg-[#1E5BC6]/10 text-[#1E5BC6] font-semibold flex items-center gap-2"
                              >
                                <ArrowRightCircle className="w-3.5 h-3.5" />
                                <span>Convert Lead</span>
                              </button>
                            )}
                          {canSendWhatsApp && (
                            <button
                              onClick={() => { onRowAction?.('whatsapp', record); setActiveMenuId(null); }}
                              className="w-full text-left px-3 py-1.5 text-xs hover:bg-emerald-50 text-emerald-700 font-semibold flex items-center gap-2"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Send WhatsApp</span>
                            </button>
                          )}
                          {canEdit && (
                            <button
                              onClick={() => { onRowAction?.('change_owner', record); setActiveMenuId(null); }}
                              className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 flex items-center gap-2"
                            >
                              <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                              <span>Change Owner</span>
                            </button>
                          )}
                          {canCreate && (
                            <button
                              onClick={() => { onRowAction?.('clone', record); setActiveMenuId(null); }}
                              className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 flex items-center gap-2"
                            >
                              <Copy className="w-3.5 h-3.5 text-slate-500" />
                              <span>Clone Record</span>
                            </button>
                          )}
                          {canDelete && (
                            <>
                              <div className="border-t border-slate-100 my-1" />
                              <button
                                onClick={() => { onRowAction?.('delete', record); setActiveMenuId(null); }}
                                className="w-full text-left px-3 py-1.5 text-xs hover:bg-rose-50 text-rose-600 font-semibold flex items-center gap-2"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete Record</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* FOOTER STATS & RECORD COUNTS */}
      <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
        <div>
          <span>Showing </span>
          <span className="font-bold text-slate-800">{data.length}</span>
          <span> records</span>
          {selectedIds.length > 0 && (
            <span className="ml-2 font-semibold text-[#1E5BC6] bg-blue-50 px-2 py-0.5 rounded">
              {selectedIds.length} selected
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span>
            {canEdit
              ? 'Double-click cells for quick inline edit.'
              : 'Read-only list view for your role.'}
          </span>
        </div>
      </div>
    </div>
  );
};
