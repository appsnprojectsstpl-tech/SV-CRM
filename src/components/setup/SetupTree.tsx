/**
 * SV CRM - Setup & Administration Tree Console
 */

import React, { useState, useEffect } from 'react';
import {
  Users,
  Shield,
  ListFilter,
  PlusCircle,
  History,
  Building,
  Award,
  Search,
  GitBranch,
  Key,
  Workflow,
  FileText,
  Trash2,
  RotateCcw,
  Save,
  MessageSquare,
  Mail,
  BadgePercent,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { OBJECT_SCHEMAS } from '../../metadata/objectSchemas';
import { formatDateTime } from '../../utils/formatters';
import { CompanySettings } from '../../types/crm';
import { UserManagementPanel } from './UserManagementPanel';
import { RoleHierarchyPanel, ProfilesPanel, PermissionSetsPanel } from './RolesProfilesPanel';
import { LeadFlowSetupPanel } from './LeadFlowSetupPanel';
import { ObjectWorkflowsDocPanel } from './ObjectWorkflowsDocPanel';
import { PicklistEditorPanel } from './PicklistEditorPanel';
import { ReferralRewardRulesPanel } from './ReferralRewardRulesPanel';
import { WhatsAppAdminConfigPanel } from '../whatsapp/WhatsAppAdminConfigPanel';
import { EmailServiceSetupPanel } from './EmailServiceSetupPanel';
import { DiscountApprovalRulesPanel } from './DiscountApprovalRulesPanel';

export const SetupTree: React.FC = () => {
  const { currentUser, showToast, refreshData, resetDemoData, dataTick } = useCRM();

  const [activeSetupItem, setActiveSetupItem] = useState<string>('users');
  const [quickFind, setQuickFind] = useState('');

  // Custom Field Creator state
  const [selectedObjectKey, setSelectedObjectKey] = useState<string>('Lead');
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState('text');
  const [newFieldPicklistValues, setNewFieldPicklistValues] = useState('');

  // Audit Log filter state
  const [auditObjectFilter, setAuditObjectFilter] = useState<string>('ALL');
  const [auditSearch, setAuditSearch] = useState('');

  // Company Settings state
  const [companyForm, setCompanyForm] = useState<CompanySettings>(() =>
    repository.getCompanySettings()
  );

  useEffect(() => {
    setCompanyForm(repository.getCompanySettings());
  }, [dataTick]);

  const auditLogs = repository.getAuditLogs();
  const auditObjectTypes = Array.from(new Set(auditLogs.map(l => l.objectType))).sort();
  const filteredAuditLogs = auditLogs.filter(log => {
    if (auditObjectFilter !== 'ALL' && log.objectType !== auditObjectFilter) return false;
    if (auditSearch.trim()) {
      const q = auditSearch.toLowerCase();
      return (
        log.userName.toLowerCase().includes(q) ||
        log.objectType.toLowerCase().includes(q) ||
        (log.fieldChanged || '').toLowerCase().includes(q) ||
        (log.newValue || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const customFieldsForObject = repository.getCustomFields(selectedObjectKey);

  const handleAddCustomField = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFieldName.trim() || !newFieldLabel.trim()) {
      showToast('Validation Error', 'Field API Name & Label are required.', 'error');
      return;
    }

    const schema = OBJECT_SCHEMAS[selectedObjectKey];
    if (schema) {
      const sanitized = newFieldName
        .trim()
        .replace(/\s+/g, '_')
        .replace(/[^a-zA-Z0-9_]/g, '')
        .replace(/__c$/i, '');
      if (!sanitized) {
        showToast('Validation Error', 'Please provide a valid alphanumeric API name.', 'error');
        return;
      }
      const apiName = `${sanitized}__c`;
      const picklistOptions =
        newFieldType === 'picklist'
          ? newFieldPicklistValues
              .split(',')
              .map(v => v.trim())
              .filter(Boolean)
          : undefined;

      repository.addCustomField(
        selectedObjectKey,
        {
          apiName,
          label: newFieldLabel.trim(),
          type: newFieldType as any,
          isCustom: true,
          picklistOptions:
            newFieldType === 'picklist'
              ? picklistOptions && picklistOptions.length > 0
                ? picklistOptions
                : ['Option 1', 'Option 2']
              : undefined,
        },
        currentUser
      );

      showToast(
        'Custom Field Created',
        `Created "${newFieldLabel.trim()}" (${apiName}) on ${schema.label} and added to Record Details.`,
        'success'
      );
      setNewFieldName('');
      setNewFieldLabel('');
      setNewFieldPicklistValues('');
      refreshData();
    }
  };

  const handleDeleteCustomField = (objectKey: string, apiName: string) => {
    repository.deleteCustomField(objectKey, apiName, currentUser);
    showToast('Custom Field Deleted', `Removed ${apiName} from ${objectKey}.`, 'info');
    refreshData();
  };

  const handleSaveCompanySettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyForm.companyName.trim()) {
      showToast('Validation Error', 'Company Name is required.', 'error');
      return;
    }
    repository.updateCompanySettings(companyForm, currentUser);
    showToast('Company Settings Saved', 'Organization locale and profile settings updated.', 'success');
    refreshData();
  };

  const setupTreeItems = [
    { id: 'users', label: 'Users', icon: Users },
    { id: 'roles', label: 'Roles (Hierarchy)', icon: GitBranch },
    { id: 'profiles', label: 'Profiles', icon: Shield },
    { id: 'permission_sets', label: 'Permission Sets', icon: Key },
    { id: 'lead_flow', label: 'Lead Flow & Assignment', icon: Workflow },
    { id: 'object_workflows', label: 'Object Workflows & Docs', icon: FileText },
    { id: 'fields', label: 'Custom Field Creator', icon: PlusCircle },
    { id: 'picklists', label: 'Picklist Editor', icon: ListFilter },
    { id: 'audit', label: 'Audit Log Viewer', icon: History },
    { id: 'company', label: 'Company Settings', icon: Building },
    { id: 'referral_rules', label: 'Referral Reward Rules', icon: Award },
    { id: 'discount_approvals', label: 'Discount Approval Rules', icon: BadgePercent },
    { id: 'gmail_email', label: 'Gmail Email Service', icon: Mail },
    { id: 'whatsapp_meta', label: 'WhatsApp & Meta Integration', icon: MessageSquare },
  ];

  const filteredItems = setupTreeItems.filter(i =>
    i.label.toLowerCase().includes(quickFind.toLowerCase())
  );

  return (
    <div className="p-4 max-w-[1440px] mx-auto space-y-4">
      {/* HEADER */}
      <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-purple-700 text-white flex items-center justify-center font-bold text-xl shadow-md">
            S
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 leading-tight">
              CRM Administration & Setup Tree
            </h1>
            <p className="text-xs text-slate-500">
              Configure users, role hierarchy, workflows, custom fields, picklists, referral rules, and audit trail.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        {/* LEFT SETUP TREE */}
        <div className="bg-white p-3 rounded-lg border border-[#D8DDE6] shadow-xs space-y-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Quick Find..."
              value={quickFind}
              onChange={e => setQuickFind(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded pl-8 pr-2 py-1.5 text-xs focus:ring-2 focus:ring-[#1E5BC6]"
            />
          </div>

          <div className="space-y-1 text-xs font-semibold">
            {filteredItems.map(item => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveSetupItem(item.id)}
                  className={`w-full text-left p-2.5 rounded flex items-center gap-2 transition-colors ${
                    activeSetupItem === item.id
                      ? 'bg-[#1E5BC6] text-white font-bold'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT SETUP CONTENT PANEL */}
        <div className="md:col-span-4 bg-white p-5 rounded-lg border border-[#D8DDE6] shadow-xs min-w-0">
          {activeSetupItem === 'users' && <UserManagementPanel />}
          {activeSetupItem === 'roles' && <RoleHierarchyPanel />}
          {activeSetupItem === 'profiles' && <ProfilesPanel />}
          {activeSetupItem === 'permission_sets' && <PermissionSetsPanel />}
          {activeSetupItem === 'lead_flow' && <LeadFlowSetupPanel />}
          {activeSetupItem === 'object_workflows' && <ObjectWorkflowsDocPanel />}
          {activeSetupItem === 'picklists' && <PicklistEditorPanel />}
          {activeSetupItem === 'referral_rules' && <ReferralRewardRulesPanel />}
          {activeSetupItem === 'discount_approvals' && <DiscountApprovalRulesPanel />}
          {activeSetupItem === 'gmail_email' && <EmailServiceSetupPanel />}
          {activeSetupItem === 'whatsapp_meta' && <WhatsAppAdminConfigPanel />}

          {/* CUSTOM FIELD CREATOR */}
          {activeSetupItem === 'fields' && (
            <div className="space-y-5 text-xs">
              <div className="border-b border-slate-200 pb-3">
                <h3 className="font-bold text-sm text-slate-900">Dynamic Custom Field Creator</h3>
                <p className="text-slate-500 mt-0.5">
                  Create persisted custom fields (<code>__c</code>) on any CRM object. Fields automatically appear under Record Details and List Columns.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                <form
                  onSubmit={handleAddCustomField}
                  className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-200"
                >
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Target Object</label>
                    <select
                      value={selectedObjectKey}
                      onChange={e => setSelectedObjectKey(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded"
                    >
                      {Object.keys(OBJECT_SCHEMAS).map(k => (
                        <option key={k} value={k}>
                          {OBJECT_SCHEMAS[k].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Field Label *</label>
                    <input
                      type="text"
                      placeholder="e.g. Expected Joining Month"
                      value={newFieldLabel}
                      onChange={e => setNewFieldLabel(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded"
                      required
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Field API Name *</label>
                    <input
                      type="text"
                      placeholder="e.g. expected_joining_month"
                      value={newFieldName}
                      onChange={e => setNewFieldName(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded font-mono"
                      required
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Data Type</label>
                    <select
                      value={newFieldType}
                      onChange={e => setNewFieldType(e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300 rounded"
                    >
                      <option value="text">Text</option>
                      <option value="number">Number</option>
                      <option value="currency">Currency (INR)</option>
                      <option value="date">Date</option>
                      <option value="picklist">Picklist</option>
                      <option value="boolean">Checkbox / Boolean</option>
                    </select>
                  </div>

                  {newFieldType === 'picklist' && (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Picklist Values (comma-separated)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Jan 2027, Feb 2027, Mar 2027"
                        value={newFieldPicklistValues}
                        onChange={e => setNewFieldPicklistValues(e.target.value)}
                        className="w-full p-2 bg-white border border-slate-300 rounded"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-xs"
                  >
                    Create Custom Field
                  </button>
                </form>

                {/* EXISTING DYNAMIC CUSTOM FIELDS LIST */}
                <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-slate-800">
                    Admin-Added Custom Fields on {OBJECT_SCHEMAS[selectedObjectKey]?.label} ({customFieldsForObject.length})
                  </div>
                  {customFieldsForObject.length === 0 ? (
                    <div className="p-6 text-center text-slate-500">
                      No admin-added custom fields on {OBJECT_SCHEMAS[selectedObjectKey]?.label} yet. Use the form on the left to add one.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {customFieldsForObject.map(entry => (
                        <div
                          key={entry.field.apiName}
                          className="p-3 flex items-center justify-between hover:bg-slate-50"
                        >
                          <div>
                            <p className="font-bold text-slate-900">{entry.field.label}</p>
                            <p className="text-[11px] font-mono text-slate-500">
                              {entry.field.apiName} · {entry.field.type}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomField(entry.objectKey, entry.field.apiName)}
                            title="Delete Custom Field"
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* AUDIT LOG VIEWER */}
          {activeSetupItem === 'audit' && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 border-slate-200">
                <div>
                  <h3 className="font-bold text-sm text-slate-900">System Audit Log Viewer</h3>
                  <p className="text-slate-500 mt-0.5">
                    Showing {filteredAuditLogs.length} of {auditLogs.length} recorded changes across SV CRM.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Filter by user, field, or value..."
                    value={auditSearch}
                    onChange={e => setAuditSearch(e.target.value)}
                    className="p-1.5 bg-slate-50 border border-slate-200 rounded text-xs w-52"
                  />
                  <select
                    value={auditObjectFilter}
                    onChange={e => setAuditObjectFilter(e.target.value)}
                    className="p-1.5 bg-white border border-slate-200 rounded text-xs"
                  >
                    <option value="ALL">All Objects</option>
                    {auditObjectTypes.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded max-h-[460px] overflow-y-auto">
                {filteredAuditLogs.length === 0 ? (
                  <div className="p-6 text-center text-slate-400">No audit entries match your filter.</div>
                ) : (
                  filteredAuditLogs.map(log => (
                    <div key={log.id} className="p-3 flex items-start justify-between hover:bg-slate-50">
                      <div>
                        <span className="font-bold text-slate-900">{log.userName}</span>
                        <span className="text-slate-500"> ({log.action}) on </span>
                        <span className="font-semibold text-purple-700">{log.objectType}</span>
                        {log.fieldChanged && (
                          <span>
                            {' '}· Field: <code>{log.fieldChanged}</code>
                          </span>
                        )}
                        {log.newValue && (
                          <span className="text-slate-600"> → {log.newValue}</span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0 ml-2">
                        {formatDateTime(log.timestamp)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* COMPANY SETTINGS */}
          {activeSetupItem === 'company' && (
            <div className="space-y-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 border-slate-200">
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Company & Locale Settings</h3>
                  <p className="text-slate-500 mt-0.5">
                    Manage organization profile, Indian tax GSTIN, support channels, and locale defaults.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={resetDemoData}
                  className="px-3 py-1.5 border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold rounded flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Demo Dataset</span>
                </button>
              </div>

              <form onSubmit={handleSaveCompanySettings} className="space-y-4 max-w-2xl bg-slate-50 p-4 rounded-lg border border-slate-200">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Company Display Name *</label>
                    <input
                      type="text"
                      value={companyForm.companyName}
                      onChange={e => setCompanyForm({ ...companyForm, companyName: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-300 rounded font-medium"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Legal Entity Name</label>
                    <input
                      type="text"
                      value={companyForm.legalEntity}
                      onChange={e => setCompanyForm({ ...companyForm, legalEntity: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-300 rounded"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">GSTIN (India)</label>
                    <input
                      type="text"
                      value={companyForm.gstin}
                      onChange={e => setCompanyForm({ ...companyForm, gstin: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Support Email</label>
                    <input
                      type="email"
                      value={companyForm.supportEmail}
                      onChange={e => setCompanyForm({ ...companyForm, supportEmail: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-300 rounded"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Support Phone</label>
                    <input
                      type="text"
                      value={companyForm.supportPhone}
                      onChange={e => setCompanyForm({ ...companyForm, supportPhone: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-300 rounded font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Currency & Format</label>
                    <select
                      value={companyForm.currencyFormat}
                      onChange={e => setCompanyForm({ ...companyForm, currencyFormat: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-300 rounded"
                    >
                      <option value="INR (Indian Rupee - ₹ / Lakh / Crore)">INR (₹ / Lakh / Crore)</option>
                      <option value="INR (Indian Rupee - Standard Commas)">INR (Standard)</option>
                      <option value="USD ($ - US Dollar)">USD ($)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Timezone</label>
                    <select
                      value={companyForm.timezone}
                      onChange={e => setCompanyForm({ ...companyForm, timezone: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-300 rounded"
                    >
                      <option value="IST (GMT+5:30)">IST (GMT+5:30)</option>
                      <option value="UTC (GMT+0:00)">UTC (GMT+0:00)</option>
                      <option value="GST (GMT+4:00)">GST (GMT+4:00)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Fiscal Year Start</label>
                    <select
                      value={companyForm.fiscalYearStartMonth}
                      onChange={e => setCompanyForm({ ...companyForm, fiscalYearStartMonth: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-300 rounded"
                    >
                      <option value="April">April (India FY)</option>
                      <option value="January">January (Calendar Year)</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end pt-2 border-t border-slate-200">
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-xs flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Company Settings</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

