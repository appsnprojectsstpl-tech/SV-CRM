/**
 * SV CRM - Setup Console: Picklist Value Editor
 * Lets administrators inspect, add, reorder, remove, and reset picklist options
 * for any picklist field across all 8 CRM objects, persisted to localStorage.
 */

import React, { useState, useEffect } from 'react';
import {
  ListFilter,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Check,
} from 'lucide-react';
import { OBJECT_SCHEMAS } from '../../metadata/objectSchemas';
import { repository } from '../../data/dataLayer';
import { useCRM } from '../../context/CRMContext';

export const PicklistEditorPanel: React.FC = () => {
  const { currentUser, showToast, refreshData, dataTick } = useCRM();

  const objectKeys = Object.keys(OBJECT_SCHEMAS);
  const [selectedObjectKey, setSelectedObjectKey] = useState<string>('Lead');

  const picklistFields = (OBJECT_SCHEMAS[selectedObjectKey]?.fields || []).filter(
    f => f.type === 'picklist'
  );

  const [selectedFieldApi, setSelectedFieldApi] = useState<string>(
    picklistFields[0]?.apiName || ''
  );
  const [newOptionValue, setNewOptionValue] = useState('');

  useEffect(() => {
    const fields = (OBJECT_SCHEMAS[selectedObjectKey]?.fields || []).filter(
      f => f.type === 'picklist'
    );
    setSelectedFieldApi(fields[0]?.apiName || '');
    setNewOptionValue('');
  }, [selectedObjectKey]);

  const currentField = picklistFields.find(f => f.apiName === selectedFieldApi);
  const options = selectedFieldApi
    ? repository.getPicklistOptions(selectedObjectKey, selectedFieldApi)
    : [];

  const handleAddOption = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newOptionValue.trim();
    if (!trimmed || !selectedFieldApi) return;
    if (options.some(o => o.toLowerCase() === trimmed.toLowerCase())) {
      showToast('Duplicate Value', `"${trimmed}" already exists in this picklist.`, 'warning');
      return;
    }
    repository.updatePicklistOptions(
      selectedObjectKey,
      selectedFieldApi,
      [...options, trimmed],
      currentUser
    );
    setNewOptionValue('');
    showToast(
      'Picklist Value Added',
      `Added "${trimmed}" to ${OBJECT_SCHEMAS[selectedObjectKey].label}.${selectedFieldApi}.`,
      'success'
    );
    refreshData();
  };

  const handleMove = (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= options.length) return;
    const next = [...options];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    repository.updatePicklistOptions(selectedObjectKey, selectedFieldApi, next, currentUser);
    refreshData();
  };

  const handleRemove = (valueToRemove: string) => {
    if (options.length <= 1) {
      showToast('Minimum Value Required', 'A picklist must keep at least one active value.', 'error');
      return;
    }
    const next = options.filter(o => o !== valueToRemove);
    repository.updatePicklistOptions(selectedObjectKey, selectedFieldApi, next, currentUser);
    showToast('Picklist Value Removed', `Removed "${valueToRemove}".`, 'info');
    refreshData();
  };

  const handleResetField = () => {
    if (!selectedFieldApi) return;
    repository.resetPicklistOptions(selectedObjectKey, selectedFieldApi, currentUser);
    showToast(
      'Picklist Restored',
      `Restored standard Salesforce defaults for ${currentField?.label || selectedFieldApi}.`,
      'info'
    );
    refreshData();
  };

  return (
    <div className="space-y-5 text-xs" data-tick={dataTick}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <ListFilter className="w-4 h-4 text-[#1E5BC6]" />
            <h3 className="font-bold text-sm text-slate-900">Picklist Value Set Editor</h3>
          </div>
          <p className="text-slate-500 mt-0.5">
            Add, reorder, or prune picklist values on any CRM object. Updates propagate immediately to Quick Create, Record Details, and Filters.
          </p>
        </div>

        {selectedFieldApi && (
          <button
            type="button"
            onClick={handleResetField}
            className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold rounded flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to Defaults</span>
          </button>
        )}
      </div>

      {/* OBJECT & FIELD SELECTORS */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-lg border border-slate-200">
        <div>
          <label htmlFor="picklist-object-select" className="block font-semibold text-slate-700 mb-1">
            Target Object
          </label>
          <select
            id="picklist-object-select"
            value={selectedObjectKey}
            onChange={e => setSelectedObjectKey(e.target.value)}
            className="w-full p-2 bg-white border border-slate-300 rounded text-xs focus:ring-2 focus:ring-[#1E5BC6]"
          >
            {objectKeys.map(key => (
              <option key={key} value={key}>
                {OBJECT_SCHEMAS[key].label} ({OBJECT_SCHEMAS[key].objectKey})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="picklist-field-select" className="block font-semibold text-slate-700 mb-1">
            Picklist Field ({picklistFields.length} available)
          </label>
          <select
            id="picklist-field-select"
            value={selectedFieldApi}
            onChange={e => setSelectedFieldApi(e.target.value)}
            className="w-full p-2 bg-white border border-slate-300 rounded text-xs focus:ring-2 focus:ring-[#1E5BC6]"
          >
            {picklistFields.length === 0 ? (
              <option value="">No picklist fields on this object</option>
            ) : (
              picklistFields.map(f => (
                <option key={f.apiName} value={f.apiName}>
                  {f.label} ({f.apiName})
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {/* ADD NEW VALUE FORM */}
      {selectedFieldApi && (
        <form onSubmit={handleAddOption} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newOptionValue}
            onChange={e => setNewOptionValue(e.target.value)}
            placeholder={`Add new value to ${currentField?.label || selectedFieldApi}...`}
            aria-label="New picklist value"
            className="flex-1 min-w-[220px] p-2 bg-white border border-slate-300 rounded text-xs focus:ring-2 focus:ring-[#1E5BC6]"
          />
          <button
            type="submit"
            className="px-4 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Value</span>
          </button>
        </form>
      )}

      {/* VALUES LIST TABLE */}
      {selectedFieldApi ? (
        <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="font-bold text-slate-800">
              Active Values for {currentField?.label} ({options.length})
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              {selectedObjectKey}.{selectedFieldApi}
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {options.map((opt, idx) => (
              <div
                key={`${opt}-${idx}`}
                className="px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-[11px] text-slate-400 w-6 tabular-nums">
                    {idx + 1}.
                  </span>
                  <span className="font-semibold text-slate-900 truncate">{opt}</span>
                  {idx === 0 && (
                    <span className="text-[11px] text-emerald-700 font-medium flex items-center gap-1">
                      <Check className="w-3 h-3" />
                      Default
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleMove(idx, -1)}
                    disabled={idx === 0}
                    title="Move Up"
                    aria-label={`Move ${opt} up`}
                    className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(idx, 1)}
                    disabled={idx === options.length - 1}
                    title="Move Down"
                    aria-label={`Move ${opt} down`}
                    className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemove(opt)}
                    title="Remove Value"
                    aria-label={`Remove ${opt}`}
                    className="p-1.5 rounded border border-slate-200 text-rose-600 hover:bg-rose-50 ml-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="p-8 text-center border border-slate-200 rounded-lg text-slate-500">
          Select an object with picklist fields to manage its values.
        </div>
      )}
    </div>
  );
};
