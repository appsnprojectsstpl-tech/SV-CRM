/**
 * SV CRM - Interactive Reports & Chart Viewer
 * Renders Standard & Custom Reports with Recharts (Bar, Donut, Line) and CSV export.
 */

import React, { useMemo, useState } from 'react';
import {
  Download,
  Plus,
  Folder,
  ArrowRight,
  Trash2,
  X
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  LineChart,
  Line,
  CartesianGrid
} from 'recharts';
import { ChartType, ReportConfig } from '../../types/crm';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { OBJECT_SCHEMAS } from '../../metadata/objectSchemas';
import { formatINR } from '../../utils/formatters';

const CHART_COLORS = ['#1E5BC6', '#00A38C', '#EC4899', '#F59E0B', '#8B5CF6', '#10B981', '#6366F1'];

const REPORTABLE_OBJECTS = ['Lead', 'Opportunity', 'Campaign', 'Account', 'Contact', 'Task', 'Referrer'] as const;

interface ReportViewerProps {
  onSelectReportToEdit?: (report: ReportConfig) => void;
}

export const ReportViewer: React.FC<ReportViewerProps> = () => {
  const { currentUser, capabilities, showToast, refreshData } = useCRM();

  const reports = repository.getReports();
  const [selectedReportId, setSelectedReportId] = useState<string>(reports[0]?.id || 'rpt-1');
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);

  // Builder form state
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newObjType, setNewObjType] = useState<string>('Lead');
  const [newGroupBy, setNewGroupBy] = useState<string>('Status');
  const [newChartType, setNewChartType] = useState<ChartType>('bar');
  const [newAggType, setNewAggType] = useState<'count' | 'sum'>('count');

  const report = reports.find(r => r.id === selectedReportId) || reports[0];

  const availableGroupFields = useMemo(() => {
    const schema = OBJECT_SCHEMAS[newObjType];
    if (!schema) return [];
    return schema.fields.filter(f =>
      f.type === 'picklist' || f.type === 'boolean' || f.type === 'lookup' || f.apiName === 'City'
    );
  }, [newObjType]);

  const handleObjectTypeChange = (objKey: string) => {
    setNewObjType(objKey);
    const schema = OBJECT_SCHEMAS[objKey];
    const firstPicklist = schema?.fields.find(f => f.type === 'picklist' || f.type === 'boolean' || f.type === 'lookup');
    setNewGroupBy(firstPicklist?.apiName || 'OwnerName');
    setNewAggType(objKey === 'Opportunity' ? 'sum' : 'count');
  };

  // Prepare chart data dynamically across all CRM objects
  const getChartData = () => {
    if (!report) return [];

    if (report.objectType === 'Campaign' && !report.groupBy) {
      const campaigns = repository.getCampaigns();
      return campaigns.map(c => ({
        name: c.Name.length > 22 ? `${c.Name.substring(0, 20)}...` : c.Name,
        value: c.NumberOfLeads || 0,
        Leads: c.NumberOfLeads || 0,
        Enrolments: c.Enrolments_Count__c || 0,
      }));
    }

    const records = repository.getRecords(report.objectType);
    const groupField = report.groupBy || (report.objectType === 'Opportunity' ? 'StageName' : 'Status');
    const grouped: Record<string, number> = {};

    records.forEach((rec: any) => {
      const rawKey = rec[groupField];
      const key =
        rawKey === undefined || rawKey === null || rawKey === ''
          ? 'Unspecified'
          : typeof rawKey === 'boolean'
          ? (rawKey ? 'Yes' : 'No')
          : String(rawKey);

      const increment =
        report.aggregateType === 'sum' || (report.objectType === 'Opportunity' && report.aggregateType !== 'count')
          ? Number(rec[report.aggregateField || 'Amount'] || 0)
          : 1;

      grouped[key] = (grouped[key] || 0) + increment;
    });

    return Object.entries(grouped).map(([name, value]) => ({ name, value }));
  };

  const chartData = getChartData();

  const handleExportCSV = () => {
    if (!report) return;
    const rows = [['Category', 'Value'], ...chartData.map(e => [e.name, String((e as any).value || 0)])];
    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `${report.name.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Exported CSV', `Exported ${report.name} data to CSV.`, 'info');
  };

  const handleCreateReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      showToast('Validation Error', 'Please enter a report name.', 'error');
      return;
    }

    const created = repository.createReport(
      {
        name: newName.trim(),
        description: newDesc.trim() || `${newObjType} grouped by ${newGroupBy}`,
        objectType: newObjType,
        columns: OBJECT_SCHEMAS[newObjType]?.defaultListColumns || ['Name'],
        groupBy: newGroupBy,
        aggregateField: newObjType === 'Opportunity' && newAggType === 'sum' ? 'Amount' : undefined,
        aggregateType: newAggType,
        filters: [],
        chartType: newChartType,
        folder: 'Custom Reports',
      },
      currentUser
    );

    setSelectedReportId(created.id);
    setNewName('');
    setNewDesc('');
    setIsBuilderOpen(false);
    refreshData();
    showToast('Custom Report Created', `"${created.name}" saved to Report Directory.`, 'success');
  };

  const handleDeleteReport = (rpt: ReportConfig, e: React.MouseEvent) => {
    e.stopPropagation();
    repository.deleteReport(rpt.id, currentUser);
    const remaining = repository.getReports();
    if (selectedReportId === rpt.id) {
      setSelectedReportId(remaining[0]?.id || '');
    }
    refreshData();
    showToast('Report Deleted', `Removed "${rpt.name}".`, 'info');
  };

  const isCurrencyMetric =
    report?.objectType === 'Opportunity' && report?.aggregateType !== 'count';

  return (
    <div className="p-4 space-y-4 max-w-7xl mx-auto">
      {/* HEADER & REPORT SELECTOR */}
      <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#1E5BC6] text-white flex items-center justify-center font-bold text-xl shadow-md">
            R
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 leading-tight">Reports & Analytics Studio</h1>
            <p className="text-xs text-slate-500">Standard & custom executive reports, funnel charts and CSV exports.</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {capabilities.canCreateCustomReports && (
            <button
              type="button"
              onClick={() => setIsBuilderOpen(true)}
              className="px-3.5 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-semibold text-xs rounded flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Custom Report</span>
            </button>
          )}
          {capabilities.canExportCSV && (
            <button
              type="button"
              onClick={handleExportCSV}
              disabled={!report}
              className="px-3.5 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs rounded flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>Export Report CSV</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* LEFT: REPORTS DIRECTORY FOLDERS */}
        <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs space-y-3">
          <h3 className="font-bold text-xs uppercase text-slate-400 tracking-wider flex items-center gap-1.5">
            <Folder className="w-4 h-4 text-[#1E5BC6]" />
            <span>Report Directory ({reports.length})</span>
          </h3>

          <div className="space-y-1 divide-y divide-slate-100 text-xs font-medium">
            {reports.map(r => (
              <div
                key={r.id}
                className={`w-full rounded flex items-center justify-between transition-colors ${
                  report?.id === r.id ? 'bg-[#1E5BC6] text-white font-bold' : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedReportId(r.id)}
                  className="flex-1 text-left p-2.5 flex items-center justify-between min-w-0"
                >
                  <div className="truncate">
                    <span className="truncate block">{r.name}</span>
                    {r.folder === 'Custom Reports' && (
                      <span className={`text-[10px] ${report?.id === r.id ? 'text-blue-100' : 'text-[#00A38C]'}`}>
                        Custom · {r.objectType}
                      </span>
                    )}
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 opacity-60 shrink-0 ml-1" />
                </button>
                {r.folder === 'Custom Reports' && capabilities.canCreateCustomReports && (
                  <button
                    type="button"
                    onClick={(e) => handleDeleteReport(r, e)}
                    aria-label={`Delete report ${r.name}`}
                    className={`p-2 rounded hover:text-rose-500 ${report?.id === r.id ? 'text-white/80 hover:text-white' : 'text-slate-400'}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT: CHART & DATA TABLE DISPLAY */}
        <div className="lg:col-span-3 space-y-4">
          {report ? (
            <>
              <div className="bg-white p-6 rounded-lg border border-[#D8DDE6] shadow-xs space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-bold text-base text-slate-900">{report.name}</h2>
                      <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        {report.objectType} · {report.folder}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{report.description}</p>
                  </div>
                </div>

                {/* CHART RENDERER */}
                <div className="h-72 w-full pt-4 border-t border-slate-100">
                  {chartData.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No matching records to chart for {report.objectType}.
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      {report.chartType === 'donut' ? (
                        <PieChart>
                          <Pie
                            data={chartData}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={90}
                            paddingAngle={4}
                            dataKey="value"
                            label={({ name, value }) => `${name}: ${value}`}
                          >
                            {chartData.map((_, index) => (
                              <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend />
                        </PieChart>
                      ) : report.chartType === 'line' ? (
                        <LineChart data={chartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="name" stroke="#64748b" fontSize={11} />
                          <YAxis stroke="#64748b" fontSize={11} />
                          <Tooltip formatter={(val: any) => typeof val === 'number' ? val.toLocaleString('en-IN') : val} />
                          <Line type="monotone" dataKey="value" stroke="#1E5BC6" strokeWidth={2.5} dot={{ r: 4 }} />
                        </LineChart>
                      ) : (
                        <BarChart data={chartData}>
                          <XAxis dataKey="name" stroke="#64748b" fontSize={11} />
                          <YAxis stroke="#64748b" fontSize={11} />
                          <Tooltip formatter={(val: any) => typeof val === 'number' ? val.toLocaleString('en-IN') : val} />
                          <Bar dataKey="value" fill="#1E5BC6" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

              {/* UNDERLYING DATA TABLE */}
              <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs">
                <h3 className="font-bold text-xs uppercase text-slate-700 tracking-wider mb-3">
                  Underlying Aggregated Data Table
                </h3>
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <th className="p-2 font-bold">Grouping Category</th>
                      <th className="p-2 font-bold text-right">
                        {isCurrencyMetric ? 'Total Amount (INR)' : 'Record Count'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {chartData.map((row, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="p-2 font-semibold text-slate-800">{row.name}</td>
                        <td className="p-2 font-mono font-bold text-right text-slate-900">
                          {isCurrencyMetric ? formatINR((row as any).value) : (row as any).value ?? (row as any).Leads}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="bg-white p-8 rounded-lg border border-[#D8DDE6] text-center text-xs text-slate-400">
              No reports available. Click "New Custom Report" to create one.
            </div>
          )}
        </div>
      </div>

      {/* NEW CUSTOM REPORT MODAL */}
      {isBuilderOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateReport}
            className="bg-white rounded-lg shadow-2xl max-w-md w-full overflow-hidden border border-slate-200"
          >
            <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">Create Custom Report</h3>
              <button type="button" onClick={() => setIsBuilderOpen(false)} aria-label="Close report builder" className="text-slate-300 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Report Name *</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  placeholder="e.g., Leads by City & Rating"
                  className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                  placeholder="Optional summary of what this report tracks"
                  className="w-full p-2 border border-slate-300 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Target CRM Object</label>
                  <select
                    value={newObjType}
                    onChange={e => handleObjectTypeChange(e.target.value)}
                    className="w-full p-2 border border-slate-300 rounded bg-white"
                  >
                    {REPORTABLE_OBJECTS.map(objKey => (
                      <option key={objKey} value={objKey}>
                        {OBJECT_SCHEMAS[objKey]?.labelPlural || objKey}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Group By Field</label>
                  <select
                    value={newGroupBy}
                    onChange={e => setNewGroupBy(e.target.value)}
                    className="w-full p-2 border border-slate-300 rounded bg-white"
                  >
                    {availableGroupFields.map(f => (
                      <option key={f.apiName} value={f.apiName}>
                        {f.label}
                      </option>
                    ))}
                    <option value="OwnerName">Owner Name</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Chart Type</label>
                  <select
                    value={newChartType}
                    onChange={e => setNewChartType(e.target.value as ChartType)}
                    className="w-full p-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="bar">Bar Chart</option>
                    <option value="donut">Donut Chart</option>
                    <option value="line">Line Chart</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Metric Aggregation</label>
                  <select
                    value={newAggType}
                    onChange={e => setNewAggType(e.target.value as 'count' | 'sum')}
                    className="w-full p-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="count">Record Count</option>
                    {newObjType === 'Opportunity' && <option value="sum">Sum of Amount (INR)</option>}
                  </select>
                </div>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsBuilderOpen(false)}
                className="px-3.5 py-1.5 border border-slate-300 bg-white text-slate-700 rounded text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white rounded text-xs font-bold"
              >
                Save & Run Report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
