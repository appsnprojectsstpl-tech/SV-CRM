/**
 * SV CRM - List View Toolbar & Filter Controls Component
 */

import React, { useState } from 'react';
import {
  Search,
  Filter,
  Columns,
  RotateCw,
  Download,
  LayoutGrid,
  List as ListIcon,
  Pin,
  Plus,
  Trash2,
  X,
  SlidersHorizontal,
  Sliders,
  Check,
  Calendar,
  FileSpreadsheet,
} from 'lucide-react';
import { ObjectSchema, ListFilter } from '../../types/crm';

interface ListToolbarProps {
  schema: ObjectSchema;
  currentListViewName: string;
  onSelectListView: (viewName: string) => void;
  availableListViews: string[];
  onPinListView?: () => void;
  isPinned?: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeFilters: ListFilter[];
  onApplyFilters: (filters: ListFilter[]) => void;
  selectedColumns: string[];
  onChangeColumns: (cols: string[]) => void;
  displayMode: 'table' | 'kanban' | 'calendar';
  onChangeDisplayMode: (mode: 'table' | 'kanban' | 'calendar') => void;
  onRefresh: () => void;
  onExportCSV: () => void;
  onExportExcel?: () => void;
  onNewRecord: () => void;
  density: 'comfortable' | 'compact';
  onChangeDensity: (d: 'comfortable' | 'compact') => void;
  onCreateListView?: (name: string) => void;
  canCreate?: boolean;
  canExportCSV?: boolean;
}

export const ListToolbar: React.FC<ListToolbarProps> = ({
  schema,
  currentListViewName,
  onSelectListView,
  availableListViews,
  onPinListView,
  isPinned = false,
  searchQuery,
  onSearchChange,
  activeFilters,
  onApplyFilters,
  selectedColumns,
  onChangeColumns,
  displayMode,
  onChangeDisplayMode,
  onRefresh,
  onExportCSV,
  onExportExcel,
  onNewRecord,
  density,
  onChangeDensity,
  onCreateListView,
  canCreate = true,
  canExportCSV = true
}) => {
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);
  const [isColumnModalOpen, setIsColumnModalOpen] = useState(false);
  const [isNewViewModalOpen, setIsNewViewModalOpen] = useState(false);
  const [newViewName, setNewViewName] = useState('');

  // Local Filter builder state
  const [tempFilters, setTempFilters] = useState<ListFilter[]>(activeFilters);

  const handleAddFilter = () => {
    const firstField = schema.fields[0]?.apiName || 'Name';
    setTempFilters([...tempFilters, { field: firstField, operator: 'equals', value: '' }]);
  };

  const handleRemoveFilter = (idx: number) => {
    setTempFilters(tempFilters.filter((_, i) => i !== idx));
  };

  const handleFilterChange = (idx: number, key: keyof ListFilter, val: any) => {
    const updated = [...tempFilters];
    updated[idx] = { ...updated[idx], [key]: val };
    setTempFilters(updated);
  };

  const handleSaveFilters = () => {
    onApplyFilters(tempFilters);
    setIsFilterPanelOpen(false);
  };

  const handleToggleColumn = (colApiName: string) => {
    if (selectedColumns.includes(colApiName)) {
      if (selectedColumns.length > 2) {
        onChangeColumns(selectedColumns.filter(c => c !== colApiName));
      }
    } else {
      onChangeColumns([...selectedColumns, colApiName]);
    }
  };

  const handleCreateNewView = () => {
    if (newViewName.trim() && onCreateListView) {
      onCreateListView(newViewName.trim());
      setNewViewName('');
      setIsNewViewModalOpen(false);
    }
  };

  return (
    <div className="bg-white border-b border-[#D8DDE6] p-4 space-y-3">
      {/* ROW 1: Object Header Title & Primary Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Icon, Object Title & List View Selector Dropdown */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#1E5BC6] text-white flex items-center justify-center font-bold text-lg shadow-inner">
            {schema.label[0]}
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase text-slate-400 tracking-wider">
                {schema.labelPlural}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {/* List View Select Dropdown */}
              <select
                value={currentListViewName}
                onChange={(e) => onSelectListView(e.target.value)}
                className="font-extrabold text-slate-900 text-lg bg-transparent border-none focus:outline-none focus:ring-0 cursor-pointer p-0 hover:text-[#1E5BC6] transition-colors"
              >
                {availableListViews.map(v => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>

              {/* Pin List View */}
              {onPinListView && (
                <button
                  onClick={onPinListView}
                  title={isPinned ? 'List view pinned' : 'Pin this list view'}
                  className={`p-1 rounded transition-colors ${
                    isPinned ? 'text-amber-500 hover:bg-amber-50' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Pin className="w-4 h-4 fill-current" />
                </button>
              )}

              {/* Create New View Button */}
              {onCreateListView && (
                <button
                  onClick={() => setIsNewViewModalOpen(true)}
                  title="Create custom list view"
                  className="text-xs font-semibold text-[#1E5BC6] hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New View</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: Primary Action "New <Object>" */}
        <div className="flex items-center gap-2">
          {canCreate && (
            <button
              onClick={onNewRecord}
              className="px-4 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold text-xs rounded-md shadow-xs flex items-center gap-2 transition-transform active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>New {schema.label}</span>
            </button>
          )}
        </div>
      </div>

      {/* ROW 2: Search Box, Filter Button, Column Chooser, Display Toggle & Export */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
        {/* Search within list */}
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder={`Search within ${schema.labelPlural.toLowerCase()}...`}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full bg-slate-50 text-xs text-slate-900 placeholder-slate-400 pl-9 pr-3 py-2 rounded border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1E5BC6] focus:bg-white"
          />
        </div>

        {/* Controls Toolbar */}
        <div className="flex items-center gap-2">
          {/* Filter Panel Toggle */}
          <button
            onClick={() => {
              setTempFilters(activeFilters);
              setIsFilterPanelOpen(!isFilterPanelOpen);
            }}
            className={`px-3 py-1.5 rounded text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
              activeFilters.length > 0
                ? 'bg-blue-50 border-[#1E5BC6] text-[#1E5BC6]'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filters</span>
            {activeFilters.length > 0 && (
              <span className="w-4 h-4 rounded-full bg-[#1E5BC6] text-white text-[10px] font-bold flex items-center justify-center">
                {activeFilters.length}
              </span>
            )}
          </button>

          {/* Column Chooser Modal Toggle */}
          <button
            onClick={() => setIsColumnModalOpen(true)}
            className="px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <Columns className="w-3.5 h-3.5 text-slate-500" />
            <span>Columns</span>
          </button>

          {/* Density Switcher */}
          <button
            onClick={() => onChangeDensity(density === 'comfortable' ? 'compact' : 'comfortable')}
            title={`Density: ${density}`}
            className="p-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded text-xs font-medium transition-colors"
          >
            <Sliders className="w-3.5 h-3.5 text-slate-500" />
          </button>

          {/* Refresh Button */}
          <button
            onClick={onRefresh}
            title="Refresh List"
            className="p-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded transition-colors"
          >
            <RotateCw className="w-3.5 h-3.5 text-slate-500" />
          </button>

          {/* Export Excel (.xlsx) */}
          {canExportCSV && onExportExcel && (
            <button
              type="button"
              onClick={onExportExcel}
              title="Export to Excel (.xlsx)"
              className="px-3 py-1.5 bg-emerald-50 border border-emerald-300 text-emerald-800 hover:bg-emerald-100 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span className="hidden sm:inline">Export Excel</span>
            </button>
          )}

          {/* Export CSV */}
          {canExportCSV && (
            <button
              type="button"
              onClick={onExportCSV}
              title="Export to CSV"
              className="px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden sm:inline">CSV</span>
            </button>
          )}

          {/* Display Mode Segmented Toggle (Table / Kanban / Calendar) */}
          <div className="flex items-center p-0.5 bg-slate-100 rounded border border-slate-200">
            <button
              onClick={() => onChangeDisplayMode('table')}
              className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 transition-colors ${
                displayMode === 'table' ? 'bg-white text-[#1E5BC6] shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListIcon className="w-3.5 h-3.5" />
              <span>Table</span>
            </button>
            <button
              onClick={() => onChangeDisplayMode('kanban')}
              className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 transition-colors ${
                displayMode === 'kanban' ? 'bg-white text-[#1E5BC6] shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Kanban</span>
            </button>
            {schema.objectKey === 'Task' && (
              <button
                onClick={() => onChangeDisplayMode('calendar')}
                className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 transition-colors ${
                  displayMode === 'calendar' ? 'bg-white text-[#1E5BC6] shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Calendar</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* FILTER BUILDER PANEL */}
      {isFilterPanelOpen && (
        <div className="bg-slate-50 border border-slate-200 rounded-md p-4 space-y-3 animate-in fade-in">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#1E5BC6]" />
              <span>List Filters (Match ALL conditions)</span>
            </h4>
            <button onClick={() => setIsFilterPanelOpen(false)} className="text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2">
            {tempFilters.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No filters applied. Click below to add a filter condition.</p>
            ) : (
              tempFilters.map((f, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 text-xs bg-white p-2 rounded border border-slate-200">
                  {/* Field Selector */}
                  <select
                    value={f.field}
                    onChange={(e) => handleFilterChange(i, 'field', e.target.value)}
                    className="p-1.5 bg-slate-50 border border-slate-200 rounded focus:ring-1 focus:ring-[#1E5BC6]"
                  >
                    {schema.fields.map(field => (
                      <option key={field.apiName} value={field.apiName}>{field.label}</option>
                    ))}
                  </select>

                  {/* Operator Selector */}
                  <select
                    value={f.operator}
                    onChange={(e) => handleFilterChange(i, 'operator', e.target.value as any)}
                    className="p-1.5 bg-slate-50 border border-slate-200 rounded focus:ring-1 focus:ring-[#1E5BC6]"
                  >
                    <option value="equals">equals</option>
                    <option value="not_equals">does not equal</option>
                    <option value="contains">contains</option>
                    <option value="greater_than">greater than</option>
                    <option value="less_than">less than</option>
                  </select>

                  {/* Value Input */}
                  <input
                    type="text"
                    placeholder="Filter value..."
                    value={String(f.value || '')}
                    onChange={(e) => handleFilterChange(i, 'value', e.target.value)}
                    className="p-1.5 bg-slate-50 border border-slate-200 rounded flex-1 min-w-[140px] focus:ring-1 focus:ring-[#1E5BC6]"
                  />

                  {/* Remove filter button */}
                  <button
                    onClick={() => handleRemoveFilter(i)}
                    className="p-1 text-slate-400 hover:text-rose-600 rounded"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-200">
            <button
              onClick={handleAddFilter}
              className="text-xs font-semibold text-[#1E5BC6] hover:underline flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Filter Condition</span>
            </button>

            <div className="flex gap-2">
              <button
                onClick={() => {
                  setTempFilters([]);
                  onApplyFilters([]);
                  setIsFilterPanelOpen(false);
                }}
                className="px-3 py-1 border border-slate-300 text-slate-700 text-xs font-semibold rounded hover:bg-slate-100"
              >
                Clear All
              </button>
              <button
                onClick={handleSaveFilters}
                className="px-4 py-1 bg-[#1E5BC6] text-white text-xs font-semibold rounded hover:bg-[#1849a3]"
              >
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COLUMN CHOOSER MODAL */}
      {isColumnModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-md w-full p-4 border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-800">Select Visible Columns</h3>
              <button onClick={() => setIsColumnModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="py-4 space-y-2 max-h-72 overflow-y-auto">
              {schema.fields.map(field => {
                const isSelected = selectedColumns.includes(field.apiName);
                return (
                  <label
                    key={field.apiName}
                    className="flex items-center gap-3 p-2 hover:bg-slate-50 rounded cursor-pointer text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleToggleColumn(field.apiName)}
                      className="rounded border-slate-300 text-[#1E5BC6] focus:ring-[#1E5BC6]"
                    />
                    <span className="font-semibold text-slate-800">{field.label}</span>
                    <span className="text-[10px] text-slate-400 ml-auto uppercase">{field.type}</span>
                  </label>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-200 text-right">
              <button
                onClick={() => setIsColumnModalOpen(false)}
                className="px-4 py-1.5 bg-[#1E5BC6] text-white text-xs font-semibold rounded hover:bg-[#1849a3]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE NEW LIST VIEW MODAL */}
      {isNewViewModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-sm w-full p-4 border border-slate-200">
            <h3 className="font-bold text-sm text-slate-800 mb-3">Create Custom List View</h3>
            <input
              type="text"
              placeholder="e.g. My High Value Leads"
              value={newViewName}
              onChange={e => setNewViewName(e.target.value)}
              className="w-full p-2 text-xs border border-slate-300 rounded focus:ring-2 focus:ring-[#1E5BC6] mb-4"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setIsNewViewModalOpen(false)}
                className="px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-semibold rounded"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateNewView}
                className="px-4 py-1.5 bg-[#1E5BC6] text-white text-xs font-semibold rounded hover:bg-[#1849a3]"
              >
                Create View
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
