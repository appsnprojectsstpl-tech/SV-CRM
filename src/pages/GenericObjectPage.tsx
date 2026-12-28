/**
 * SV CRM - Metadata-Driven Generic Object Page
 * Manages List Views, Search, Filters, Column Customization, Table/Kanban Views & Action Modals for all CRM objects.
 */

import React, { useState, useEffect } from 'react';
import { Trash2, UserCheck, Download, CheckCircle2, X, Lock } from 'lucide-react';
import { OBJECT_SCHEMAS } from '../metadata/objectSchemas';
import { getObjectWorkflowBlueprint } from '../metadata/objectWorkflows';
import { SALESFORCE_LEAD_STATUSES } from '../metadata/salesforceMappings';
import { ListToolbar } from '../components/common/ListToolbar';
import { DataTable } from '../components/common/DataTable';
import { KanbanView } from '../components/common/KanbanView';
import { TaskCalendarView } from '../components/common/TaskCalendarView';
import { ChangeOwnerModal } from '../components/common/ChangeOwnerModal';
import { LeadImportModal } from '../components/leads/LeadImportModal';
import { LeadConversionModal } from '../components/leads/LeadConversionModal';
import { WebToLeadModal } from '../components/leads/WebToLeadModal';
import { QueueClaimPoolBar } from '../components/queues/QueueClaimPoolBar';
import { useCRM } from '../context/CRMContext';
import { repository } from '../data/dataLayer';
import { ListFilter, Lead } from '../types/crm';
import { buildTaskActionPatch, TaskActionId } from '../utils/taskActions';
import { exportObjectRecordsToExcel } from '../utils/excelExport';

interface GenericObjectPageProps {
  objectKey: string;
  onNavigateToRecord: (objectType: string, recordId: string) => void;
  onOpenQuickCreate: (objectType: string) => void;
}

export const GenericObjectPage: React.FC<GenericObjectPageProps> = ({
  objectKey,
  onNavigateToRecord,
  onOpenQuickCreate
}) => {
  const { currentUser, capabilities, showToast, refreshData, dataTick } = useCRM();

  const canCreate = capabilities.canCreateObject(objectKey);
  const canEdit = capabilities.canEditObject(objectKey);
  const canDelete = capabilities.canDeleteObject(objectKey);
  const isReadOnly = capabilities.isObjectReadOnly(objectKey);
  const canExportCSV = capabilities.canExportCSV;
  const canConvertLead = objectKey === 'Lead' && capabilities.canConvertLead;
  const canSendWhatsApp = capabilities.canSendWhatsApp;
  const canBulkImportLeads = capabilities.canBulkImportLeads;
  const allowSelection = canEdit || canDelete || canExportCSV;

  const schema = OBJECT_SCHEMAS[objectKey] || OBJECT_SCHEMAS['Lead'];
  const savedViews = repository.getSavedListViews(objectKey);

  // List State
  const [currentListViewName, setCurrentListViewName] = useState('All ' + schema.labelPlural);
  const [isPinned, setIsPinned] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilters, setActiveFilters] = useState<ListFilter[]>([]);
  const [selectedColumns, setSelectedColumns] = useState<string[]>(schema.defaultListColumns);
  const [displayMode, setDisplayMode] = useState<'table' | 'kanban' | 'calendar'>('table');
  const [density, setDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [sortColumn, setSortColumn] = useState<string>('createdDate');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  // Bulk Action Controls
  const [bulkStage, setBulkStage] = useState('');
  const [bulkOwnerId, setBulkOwnerId] = useState('');

  // Modals
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isWebToLeadOpen, setIsWebToLeadOpen] = useState(false);
  const [convertingLead, setConvertingLead] = useState<Lead | null>(null);
  const [changeOwnerRecord, setChangeOwnerRecord] = useState<any | null>(null);

  useEffect(() => {
    const pinnedView = repository.getSavedListViews(objectKey).find(v => v.isPinned);
    if (pinnedView) {
      setCurrentListViewName(pinnedView.name);
      setIsPinned(true);
      setActiveFilters(pinnedView.filters || []);
      setSelectedColumns(
        pinnedView.columns && pinnedView.columns.length > 0
          ? pinnedView.columns
          : schema.defaultListColumns
      );
    } else {
      setSelectedColumns(schema.defaultListColumns);
      setCurrentListViewName('All ' + schema.labelPlural);
      setIsPinned(false);
      setActiveFilters([]);
    }
    setSelectedRowIds([]);
    setDisplayMode('table');
    setBulkStage('');
    setBulkOwnerId('');
  }, [objectKey]);

  useEffect(() => {
    setSelectedRowIds([]);
    setBulkStage('');
    setBulkOwnerId('');
    setConvertingLead(null);
    setChangeOwnerRecord(null);
    setIsImportModalOpen(false);
    setIsWebToLeadOpen(false);
  }, [currentUser.id]);

  const workflowBlueprint = getObjectWorkflowBlueprint(objectKey);
  const stagesForKanban = workflowBlueprint
    ? workflowBlueprint.stages.map(s => s.stageValue)
    : SALESFORCE_LEAD_STATUSES;
  const stageFieldName =
    workflowBlueprint?.stageField || (objectKey === 'Opportunity' ? 'StageName' : 'Status');

  // Fetch raw data for object
  let rawData: any[] = [];
  switch (objectKey) {
    case 'Lead': rawData = repository.getLeads(); break;
    case 'Contact': rawData = repository.getContacts(); break;
    case 'Account': rawData = repository.getAccounts(); break;
    case 'Opportunity': rawData = repository.getOpportunities(); break;
    case 'Campaign': rawData = repository.getCampaigns(); break;
    case 'Referrer': rawData = repository.getReferrers(); break;
    case 'Course': rawData = repository.getCourses(); break;
    case 'Task': rawData = repository.getTasks(); break;
    default: rawData = []; break;
  }

  const todayDateStr = new Date().toISOString().substring(0, 10);

  // Filter execution
  const processedData = rawData.filter(item => {
    // 0. Selected List View Filter
    if (currentListViewName === 'My ' + schema.labelPlural) {
      if (item.OwnerId !== currentUser.id) return false;
    } else if (currentListViewName === 'Created Today') {
      if (!String(item.createdDate || '').startsWith(todayDateStr)) return false;
    } else if (currentListViewName === 'High Priority') {
      if (item.Rating !== 'Hot' && item.Priority !== 'High' && !item.IsHighPriority) return false;
    }

    // 1. Search Query Filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const nameVal = (item.Name || item.Subject || item.name || `${item.FirstName || ''} ${item.LastName || ''}`).toLowerCase();
      const accountVal = (item.AccountName || item.Company || item.accountName || '').toLowerCase();
      const phoneVal = (item.Phone || item.Phone__c || item.MobilePhone || item.phone || '').toLowerCase();
      const emailVal = (item.Email || item.Email__c || item.email || '').toLowerCase();
      const cityVal = (item.City || item.BillingCity || item.MailingCity || item.city || '').toLowerCase();
      if (!nameVal.includes(q) && !accountVal.includes(q) && !phoneVal.includes(q) && !emailVal.includes(q) && !cityVal.includes(q)) {
        return false;
      }
    }

    // 2. Custom Filters
    for (const f of activeFilters) {
      const itemVal = item[f.field];
      if (f.operator === 'equals' && String(itemVal) !== String(f.value)) return false;
      if (f.operator === 'not_equals' && String(itemVal) === String(f.value)) return false;
      if (f.operator === 'contains' && !String(itemVal || '').toLowerCase().includes(String(f.value).toLowerCase())) return false;
      if (f.operator === 'greater_than' && Number(itemVal) <= Number(f.value)) return false;
      if (f.operator === 'less_than' && Number(itemVal) >= Number(f.value)) return false;
    }

    return true;
  });

  // Sorting
  processedData.sort((a, b) => {
    const valA = a[sortColumn] || '';
    const valB = b[sortColumn] || '';
    if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
    if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
    return 0;
  });

  const handleSelectListView = (viewName: string) => {
    setCurrentListViewName(viewName);
    const matchedSaved = savedViews.find(v => v.name === viewName);
    if (matchedSaved) {
      setIsPinned(Boolean(matchedSaved.isPinned));
      setActiveFilters(matchedSaved.filters || []);
      if (matchedSaved.columns && matchedSaved.columns.length > 0) {
        setSelectedColumns(matchedSaved.columns);
      }
    } else {
      setIsPinned(false);
      setActiveFilters([]);
      setSelectedColumns(schema.defaultListColumns);
    }
  };

  const handlePinListView = () => {
    const nextPinned = repository.togglePinListView(objectKey, currentListViewName);
    setIsPinned(nextPinned);
    showToast(
      nextPinned ? 'List View Pinned' : 'List View Unpinned',
      nextPinned
        ? `"${currentListViewName}" is now your default view for ${schema.labelPlural}.`
        : `Unpinned "${currentListViewName}".`,
      'info'
    );
    refreshData();
  };

  const handleCreateListView = (name: string) => {
    repository.createSavedListView(
      {
        objectType: objectKey,
        name,
        isPinned: false,
        filters: [...activeFilters],
        columns: [...selectedColumns],
        sortColumn,
        sortDirection,
        createdBy: currentUser.Name || currentUser.name,
      },
      currentUser
    );
    setCurrentListViewName(name);
    showToast('Custom List View Created', `Saved view "${name}" with current filters & columns.`, 'success');
    refreshData();
  };

  const handleSelectRow = (id: string) => {
    setSelectedRowIds(prev => (prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]));
  };

  const handleSelectAllRows = () => {
    if (selectedRowIds.length === processedData.length) {
      setSelectedRowIds([]);
    } else {
      setSelectedRowIds(processedData.map(r => r.id));
    }
  };

  const handleSort = (col: string) => {
    if (sortColumn === col) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortColumn(col);
      setSortDirection('asc');
    }
  };

  const handleRowAction = (action: string, record: any) => {
    if (action === 'edit' || action === 'view') {
      onNavigateToRecord(objectKey, record.id);
    } else if (action === 'convert') {
      setConvertingLead(record);
    } else if (action === 'change_owner') {
      setChangeOwnerRecord(record);
    } else if (action === 'whatsapp') {
      const phone = record.Phone || record.Phone__c || record.MobilePhone || '+91 98765 43210';
      const recName = record.Name || record.Subject || `${record.FirstName || ''} ${record.LastName || ''}`.trim();
      const targetType =
        objectKey === 'Contact' || objectKey === 'Opportunity' ? objectKey : 'Lead';
      repository.sendWhatsAppMessage(
        targetType,
        record.id,
        phone,
        `Hi ${recName}, following up from SV Professionals regarding your ${record.CourseName__c || record.Course_Interested__c || 'program'} inquiry.`,
        undefined,
        currentUser
      );
      let flowMsg = '';
      if (objectKey === 'Lead') {
        const flowRes = repository.logLeadEngagementAndAutoAdvance(record.id, 'WhatsApp', currentUser);
        if (flowRes.advanced) {
          flowMsg = ` Lead status moved to "${flowRes.newStatus}".`;
        }
      }
      showToast('WhatsApp Sent', `Delivered message to ${recName} (${phone}).${flowMsg}`, 'success');
      refreshData();
    } else if (action === 'delete') {
      if (!canDelete) return;
      repository.deleteRecord(objectKey, record.id, currentUser);
      setSelectedRowIds(prev => prev.filter(id => id !== record.id));
      showToast('Record Deleted', `Deleted record from ${schema.labelPlural}.`, 'info');
      refreshData();
    } else if (action === 'clone') {
      if (!canCreate) return;
      const cloned = { ...record, id: undefined, createdDate: undefined, useAssignmentRule: false };
      repository.createRecord(objectKey, cloned, currentUser);
      showToast('Record Cloned', `Created cloned copy of ${record.Name || record.Subject || record.FirstName || 'record'}.`, 'success');
      refreshData();
    }
  };

  const handleMoveKanbanStage = (recordId: string, newStage: string) => {
    if (!canEdit) {
      showToast('Read-Only Access', `${currentUser.UserRoleName || currentUser.role} cannot edit ${schema.labelPlural}.`, 'warning');
      return;
    }
    if (objectKey === 'Lead' && newStage === 'Converted') {
      if (!canConvertLead) {
        showToast(
          'Access Restricted',
          `${currentUser.UserRoleName || currentUser.role} is not authorized to convert Leads.`,
          'warning'
        );
        return;
      }
      if (repository.getLeadFlowConfig().launchConvertModalOnClosedConverted) {
        const lead = rawData.find(l => l.id === recordId);
        if (lead && !lead.IsConverted) {
          setConvertingLead(lead);
          return;
        }
      }
    }
    repository.updateRecord(objectKey, recordId, { [stageFieldName]: newStage }, currentUser);
    showToast('Stage Updated', `Updated ${schema.label} stage to ${newStage}.`, 'success');
    refreshData();
  };

  const handleBulkStageUpdate = () => {
    if (!canEdit || !bulkStage || selectedRowIds.length === 0) return;
    if (objectKey === 'Lead' && bulkStage === 'Converted' && !canConvertLead) {
      showToast(
        'Access Restricted',
        `${currentUser.UserRoleName || currentUser.role} is not authorized to convert Leads.`,
        'warning'
      );
      return;
    }
    selectedRowIds.forEach(id => {
      repository.updateRecord(objectKey, id, { [stageFieldName]: bulkStage }, currentUser);
    });
    showToast(
      'Bulk Stage Updated',
      `Updated ${selectedRowIds.length} ${schema.labelPlural.toLowerCase()} to "${bulkStage}".`,
      'success'
    );
    setBulkStage('');
    setSelectedRowIds([]);
    refreshData();
  };

  const handleBulkOwnerChange = () => {
    if (!canEdit || !bulkOwnerId || selectedRowIds.length === 0) return;
    selectedRowIds.forEach(id => {
      repository.assignRecordOwner(objectKey, id, bulkOwnerId, currentUser);
    });
    const targetName =
      bulkOwnerId === 'AUTO_RULE'
        ? 'Active Lead Assignment Rules'
        : repository.getUserById(bulkOwnerId)?.Name || 'Selected Owner';
    showToast(
      'Bulk Owner Assigned',
      `Reassigned ${selectedRowIds.length} records to ${targetName}.`,
      'success'
    );
    setBulkOwnerId('');
    setSelectedRowIds([]);
    refreshData();
  };

  const handleBulkDelete = () => {
    if (!canDelete || selectedRowIds.length === 0) return;
    const count = selectedRowIds.length;
    selectedRowIds.forEach(id => repository.deleteRecord(objectKey, id, currentUser));
    setSelectedRowIds([]);
    showToast('Bulk Delete Complete', `Deleted ${count} selected records.`, 'info');
    refreshData();
  };

  const handleExportCSV = (onlySelected = false) => {
    const sourceRows = onlySelected
      ? processedData.filter(r => selectedRowIds.includes(r.id))
      : processedData;
    const headers = selectedColumns.join(',');
    const rows = sourceRows.map(r => selectedColumns.map(c => `"${r[c] ?? ''}"`).join(','));
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers, ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `${schema.labelPlural}${onlySelected ? '_Selected' : ''}_Export.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Export Complete', `Exported ${sourceRows.length} records to CSV.`, 'info');
  };

  const handleExportExcel = (onlySelected = false) => {
    const sourceRows = onlySelected
      ? processedData.filter(r => selectedRowIds.includes(r.id))
      : processedData;
    const fieldLabelMap = new Map(schema.fields.map(f => [f.apiName, f.label]));
    const columns = selectedColumns.map(colKey => ({
      key: colKey,
      label: fieldLabelMap.get(colKey) || colKey,
    }));
    const prefix = `SV_CRM_${schema.labelPlural.replace(/[^a-zA-Z0-9]+/g, '_')}${onlySelected ? '_Selected' : ''}`;
    const filename = exportObjectRecordsToExcel(
      schema.labelPlural,
      sourceRows,
      columns,
      prefix
    );
    showToast(
      'Excel Export Complete',
      `Downloaded ${filename} (${sourceRows.length} ${schema.labelPlural.toLowerCase()}).`,
      'success'
    );
  };

  const builtInListViews = [
    'All ' + schema.labelPlural,
    'My ' + schema.labelPlural,
    'Created Today',
    'High Priority',
  ];
  const availableListViews = Array.from(
    new Set([...builtInListViews, ...savedViews.map(v => v.name)])
  );
  const activeUsers = repository.getUsers().filter(u => u.IsActive);

  return (
    <div className="space-y-4" data-tick={dataTick}>
      {/* TOOLBAR & HEADER */}
      <ListToolbar
        schema={schema}
        currentListViewName={currentListViewName}
        onSelectListView={handleSelectListView}
        availableListViews={availableListViews}
        onPinListView={handlePinListView}
        isPinned={isPinned}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        activeFilters={activeFilters}
        onApplyFilters={setActiveFilters}
        selectedColumns={selectedColumns}
        onChangeColumns={setSelectedColumns}
        displayMode={displayMode}
        onChangeDisplayMode={setDisplayMode}
        onRefresh={() => refreshData()}
        onExportCSV={() => handleExportCSV(false)}
        onExportExcel={() => handleExportExcel(false)}
        onNewRecord={() => onOpenQuickCreate(objectKey)}
        density={density}
        onChangeDensity={setDensity}
        onCreateListView={handleCreateListView}
        canCreate={canCreate}
        canExportCSV={canExportCSV}
      />

      {/* READ-ONLY LOCK BANNER */}
      {isReadOnly && (
        <div className="mx-4 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-lg flex items-center gap-2.5 text-xs text-amber-900">
          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            <strong className="font-bold">Read-Only Access:</strong>{' '}
            {objectKey === 'Opportunity'
              ? 'Your Counsellor profile can view Opportunity records and Kanban stages, while Admins and Super Admins manage stage progression and fee closing (Closed Won / Closed Lost).'
              : `Your role (${currentUser.UserRoleName || currentUser.role}) has view-only access to ${schema.labelPlural}.`}
          </span>
        </div>
      )}

      {/* MASS / BULK ACTIONS BAR */}
      {allowSelection && selectedRowIds.length > 0 && (
        <div className="mx-4 p-3 bg-[#0B2545] text-white rounded-lg shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="w-4 h-4 text-[#00A38C]" />
            <span>{selectedRowIds.length} {schema.labelPlural} selected</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Bulk Stage Update */}
            {canEdit && (
              <div className="flex items-center gap-1">
                <select
                  value={bulkStage}
                  onChange={e => setBulkStage(e.target.value)}
                  aria-label="Bulk update stage"
                  className="p-1.5 bg-[#163359] border border-[#274773] rounded text-xs text-white"
                >
                  <option value="">Change {stageFieldName}...</option>
                  {stagesForKanban
                    .filter(st => !(objectKey === 'Lead' && st === 'Converted' && !canConvertLead))
                    .map(st => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                </select>
                <button
                  type="button"
                  disabled={!bulkStage}
                  onClick={handleBulkStageUpdate}
                  className="px-2.5 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] disabled:opacity-40 rounded font-bold"
                >
                  Apply
                </button>
              </div>
            )}

            {/* Bulk Change Owner */}
            {canEdit && (
              <div className="flex items-center gap-1">
                <select
                  value={bulkOwnerId}
                  onChange={e => setBulkOwnerId(e.target.value)}
                  aria-label="Bulk assign owner"
                  className="p-1.5 bg-[#163359] border border-[#274773] rounded text-xs text-white"
                >
                  <option value="">Assign Owner...</option>
                  {objectKey === 'Lead' && (
                    <option value="AUTO_RULE">Auto-Assign via Lead Rules</option>
                  )}
                  {activeUsers.map(u => (
                    <option key={u.id} value={u.id}>{u.Name || u.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!bulkOwnerId}
                  onClick={handleBulkOwnerChange}
                  className="px-2.5 py-1.5 bg-[#00A38C] hover:bg-[#008f7a] disabled:opacity-40 rounded font-bold flex items-center gap-1"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Assign</span>
                </button>
              </div>
            )}

            {canExportCSV && (
              <button
                type="button"
                onClick={() => handleExportCSV(true)}
                className="px-2.5 py-1.5 bg-white/10 hover:bg-white/20 rounded font-semibold flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Selected</span>
              </button>
            )}

            {canDelete && (
              <button
                type="button"
                onClick={handleBulkDelete}
                className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 rounded font-bold flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSelectedRowIds([])}
              aria-label="Clear selection"
              className="p-1.5 text-slate-300 hover:text-white rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* QUEUE CLAIM POOL & SLA ALERT MONITOR (HIDDEN FROM SALES EXECUTIVE) */}
      {objectKey === 'Lead' && (
        <QueueClaimPoolBar
          onSelectLead={(leadId) => onNavigateToRecord('Lead', leadId)}
        />
      )}

      {/* SPECIAL LEAD UTILITY BAR (IMPORT CSV & WEB TO LEAD) */}
      {objectKey === 'Lead' && (canBulkImportLeads || canCreate) && (
        <div className="px-4 flex flex-wrap items-center justify-between bg-[#1E5BC6]/5 p-3 rounded-lg border border-[#1E5BC6]/20 mx-4 text-xs font-semibold text-slate-800">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#1E5BC6]">Lead Ingestion Shortcuts:</span>
            <span>Automated web forms, CSV bulk import & Meta lead ads mapping.</span>
          </div>

          <div className="flex items-center gap-2">
            {canBulkImportLeads && (
              <button
                onClick={() => setIsImportModalOpen(true)}
                className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded shadow-2xs"
              >
                Import CSV File
              </button>
            )}
            {canCreate && (
              <button
                onClick={() => setIsWebToLeadOpen(true)}
                className="px-3 py-1.5 bg-[#1E5BC6] text-white font-bold rounded shadow-2xs hover:bg-[#1849a3]"
              >
                Web-to-Lead Form Snippet
              </button>
            )}
          </div>
        </div>
      )}

      {/* DATA VIEW (TABLE VS KANBAN VS TASK CALENDAR) */}
      <div className="px-4">
        {displayMode === 'calendar' && objectKey === 'Task' ? (
          <TaskCalendarView
            tasks={processedData}
            onTaskClick={(task) => onNavigateToRecord('Task', task.id)}
            onApplyTaskAction={(taskIds: string[], actionId: TaskActionId) => {
              if (taskIds.length === 0) return;
              const result = buildTaskActionPatch(actionId);
              if (result.kind === 'delete') {
                if (!canDelete) return;
                taskIds.forEach(id => repository.deleteRecord('Task', id, currentUser));
              } else {
                if (!canEdit) return;
                taskIds.forEach(id => repository.updateRecord('Task', id, result.patch, currentUser));
              }
              showToast(
                'Task Action Applied',
                `${result.summaryLabel} for ${taskIds.length} task${taskIds.length === 1 ? '' : 's'}.`,
                result.kind === 'delete' ? 'info' : 'success'
              );
              refreshData();
            }}
            onNewTask={canCreate ? () => onOpenQuickCreate('Task') : () => {}}
            canEdit={canEdit}
            canDelete={canDelete}
            canCreate={canCreate}
          />
        ) : displayMode === 'kanban' ? (
          <KanbanView
            objectType={objectKey as any}
            stages={stagesForKanban}
            data={processedData}
            onCardClick={(rec) => onNavigateToRecord(objectKey, rec.id)}
            onMoveStage={handleMoveKanbanStage}
            isReadOnly={isReadOnly}
          />
        ) : (
          <DataTable
            schema={schema}
            data={processedData}
            columns={selectedColumns}
            selectedIds={selectedRowIds}
            onSelectRow={handleSelectRow}
            onSelectAll={handleSelectAllRows}
            onRowClick={(rec) => onNavigateToRecord(objectKey, rec.id)}
            onInlineEdit={(id, fieldApiName, newValue) => {
              if (!canEdit) return;
              repository.updateRecord(objectKey, id, { [fieldApiName]: newValue }, currentUser);
              showToast('Field Updated', `Updated ${fieldApiName}.`, 'info');
              refreshData();
            }}
            onRowAction={handleRowAction}
            density={density}
            sortColumn={sortColumn}
            sortDirection={sortDirection}
            onSort={handleSort}
            canEdit={canEdit}
            canCreate={canCreate}
            canDelete={canDelete}
            canConvertLead={canConvertLead}
            canSendWhatsApp={canSendWhatsApp}
            allowSelection={allowSelection}
          />
        )}
      </div>

      {/* MODALS */}
      {isImportModalOpen && (
        <LeadImportModal
          onClose={() => setIsImportModalOpen(false)}
          onSuccess={() => refreshData()}
        />
      )}

      {isWebToLeadOpen && (
        <WebToLeadModal
          onClose={() => setIsWebToLeadOpen(false)}
        />
      )}

      {convertingLead && (
        <LeadConversionModal
          lead={convertingLead}
          onClose={() => setConvertingLead(null)}
          onSuccess={(contactId) => {
            onNavigateToRecord('Contact', contactId);
          }}
        />
      )}

      {changeOwnerRecord && (
        <ChangeOwnerModal
          objectType={objectKey}
          record={changeOwnerRecord}
          onClose={() => setChangeOwnerRecord(null)}
          onSuccess={() => refreshData()}
        />
      )}
    </div>
  );
};

