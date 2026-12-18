/**
 * SV CRM - Interactive Dashboard Grid Component
 */

import React, { useState } from 'react';
import {
  TrendingUp,
  RotateCw,
  Calendar,
  ArrowUpRight,
  Briefcase,
  Megaphone,
  UserPlus,
  MessageSquare,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart as RePieChart,
  Pie,
  Cell,
  Legend
} from 'recharts';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { formatINR } from '../../utils/formatters';
import { MetaWhatsAppDashboard } from './MetaWhatsAppDashboard';

const COLORS = ['#1E5BC6', '#00A38C', '#EC4899', '#F59E0B', '#8B5CF6'];

interface DashboardGridProps {
  onNavigate: (tab: string, recordId?: string) => void;
}

const matchesDateRange = (dateStr: string | undefined, range: string): boolean => {
  if (range === 'ALL' || !dateStr) return true;
  const iso = dateStr.substring(0, 10);
  if (range === 'THIS_MONTH') {
    const nowMonth = new Date().toISOString().substring(0, 7);
    return iso.startsWith(nowMonth) || iso.startsWith('2026-11');
  }
  if (range === 'Q4_2026') {
    return iso >= '2026-10-01' && iso <= '2026-12-31';
  }
  if (range === 'THIS_YEAR') {
    return iso >= '2026-04-01' && iso <= '2027-03-31';
  }
  return true;
};

export const DashboardGrid: React.FC<DashboardGridProps> = ({ onNavigate }) => {
  const { refreshData } = useCRM();

  const [dateRange, setDateRange] = useState('ALL');
  const [dashboardView, setDashboardView] = useState<'executive' | 'meta_whatsapp'>('executive');

  const allLeads = repository.getLeads();
  const allOpps = repository.getOpportunities();
  const campaigns = repository.getCampaigns();

  const leads = allLeads.filter(l => matchesDateRange(l.createdDate, dateRange));
  const opps = allOpps.filter(o => matchesDateRange(o.CloseDate || o.createdDate, dateRange));

  // Metrics
  const totalPipelineINR = opps.reduce((acc, o) => acc + (o.Amount || 0), 0);
  const closedWonOpps = opps.filter(o => o.StageName === 'Closed Won');
  const closedWonINR = closedWonOpps.reduce((acc, o) => acc + (o.Amount || 0), 0);

  const activeLeadsCount = leads.filter(
    l => !l.IsConverted && l.Status !== 'Converted' && l.Status !== 'Not Converted'
  ).length;
  const convertedLeadsCount = leads.filter(l => l.IsConverted || l.Status === 'Converted').length;
  const distinctCitiesCount = new Set(leads.map(l => l.City).filter(Boolean)).size;

  const activeCampaignsCount = campaigns.filter(c => c.IsActive || c.Status === 'In Progress').length;
  const totalCampaignCost = campaigns.reduce((acc, c) => acc + Number(c.ActualCost || c.BudgetedCost || 0), 0);
  const totalCampaignLeads = campaigns.reduce((acc, c) => acc + Number(c.NumberOfLeads || 0), 0);
  const computedAvgCPL = totalCampaignLeads > 0 ? Math.round(totalCampaignCost / totalCampaignLeads) : 0;

  // Pie chart data: Leads by Source
  const leadsBySource: Record<string, number> = {};
  leads.forEach(l => {
    const src = l.Channel_Source__c || l.LeadSource || 'Other';
    leadsBySource[src] = (leadsBySource[src] || 0) + 1;
  });
  const sourceChartData = Object.entries(leadsBySource).map(([name, value]) => ({ name, value }));

  // Bar chart data: Opportunity Value by Stage
  const oppsByStage: Record<string, number> = {};
  opps.forEach(o => {
    oppsByStage[o.StageName] = (oppsByStage[o.StageName] || 0) + (o.Amount || 0);
  });
  const stageChartData = Object.entries(oppsByStage).map(([name, value]) => ({ name, value }));

  return (
    <div className="p-4 space-y-4 max-w-7xl mx-auto">
      {/* HEADER & CONTROLS */}
      <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-tr from-[#1E5BC6] to-[#00A38C] text-white flex items-center justify-center font-bold text-xl shadow-md">
            D
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 leading-tight">Executive Admissions & Sales Dashboard</h1>
            <p className="text-xs text-slate-500">Real-time pipeline INR metrics, counsellor activity, and channel conversion rates.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center p-1 bg-slate-100 rounded border border-slate-200 font-semibold">
            <button
              type="button"
              onClick={() => setDashboardView('executive')}
              className={`px-3 py-1 rounded transition-colors ${
                dashboardView === 'executive'
                  ? 'bg-white text-[#1E5BC6] font-bold border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Executive Admissions
            </button>
            <button
              type="button"
              onClick={() => setDashboardView('meta_whatsapp')}
              className={`px-3 py-1 rounded transition-colors flex items-center gap-1.5 ${
                dashboardView === 'meta_whatsapp'
                  ? 'bg-white text-emerald-700 font-bold border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Meta & WhatsApp Performance</span>
            </button>
          </div>

          {dashboardView === 'executive' && (
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={dateRange}
                onChange={e => setDateRange(e.target.value)}
                aria-label="Dashboard Date Range"
                className="bg-transparent font-semibold text-slate-800 focus:outline-none cursor-pointer"
              >
                <option value="ALL">All Dates</option>
                <option value="THIS_MONTH">This Month</option>
                <option value="Q4_2026">Q4 2026 (Oct - Dec)</option>
                <option value="THIS_YEAR">FY 2026-27</option>
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => refreshData()}
            className="p-2 border border-slate-200 hover:bg-slate-50 rounded text-slate-700"
            title="Refresh Dashboard"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {dashboardView === 'meta_whatsapp' ? (
        <MetaWhatsAppDashboard onNavigate={onNavigate} />
      ) : (
        <>
      {/* METRIC KPI TILES */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Metric 1 */}
        <button
          type="button"
          onClick={() => onNavigate('Opportunities')}
          className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs hover:border-[#1E5BC6] cursor-pointer transition-all space-y-2 group text-left"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Total Pipeline Revenue</span>
            <Briefcase className="w-4 h-4 text-[#1E5BC6]" />
          </div>
          <p className="text-2xl font-extrabold font-mono text-slate-900 group-hover:text-[#1E5BC6]">
            {formatINR(totalPipelineINR)}
          </p>
          <p className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1">
            <TrendingUp className="w-3 h-3" />
            <span>
              {closedWonOpps.length} Closed Won ({formatINR(closedWonINR)}) across {opps.length} deals
            </span>
          </p>
        </button>

        {/* Metric 2 */}
        <button
          type="button"
          onClick={() => onNavigate('Leads')}
          className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs hover:border-[#1E5BC6] cursor-pointer transition-all space-y-2 group text-left"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Active Pipeline Leads</span>
            <UserPlus className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold font-mono text-slate-900 group-hover:text-[#1E5BC6]">
            {activeLeadsCount} Leads
          </p>
          <p className="text-[11px] text-slate-500">
            {leads.length} total leads ({convertedLeadsCount} converted) across {distinctCitiesCount} cities
          </p>
        </button>

        {/* Metric 3 */}
        <button
          type="button"
          onClick={() => onNavigate('Campaigns')}
          className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs hover:border-[#1E5BC6] cursor-pointer transition-all space-y-2 group text-left"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Running Digital Campaigns</span>
            <Megaphone className="w-4 h-4 text-pink-600" />
          </div>
          <p className="text-2xl font-extrabold font-mono text-slate-900 group-hover:text-[#1E5BC6]">
            {activeCampaignsCount} Active
          </p>
          <p className="text-[11px] text-emerald-600 font-semibold">
            Avg CPL: {formatINR(computedAvgCPL)} ({campaigns.length} total campaigns)
          </p>
        </button>
      </div>

      {/* CHARTS GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chart 1: Opportunity Value by Stage */}
        <div className="bg-white p-5 rounded-lg border border-[#D8DDE6] shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900">Pipeline Fee Value by Stage (INR)</h3>
            <button onClick={() => onNavigate('Opportunities')} className="text-xs text-[#1E5BC6] font-semibold hover:underline flex items-center gap-1">
              <span>View Opportunities</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stageChartData}>
                <XAxis dataKey="name" stroke="#64748b" fontSize={10} />
                <YAxis stroke="#64748b" fontSize={10} />
                <Tooltip formatter={(val: any) => formatINR(val)} />
                <Bar dataKey="value" fill="#1E5BC6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Leads by Channel Source */}
        <div className="bg-white p-5 rounded-lg border border-[#D8DDE6] shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900">Lead Generation Acquisition Sources</h3>
            <button onClick={() => onNavigate('Leads')} className="text-xs text-[#1E5BC6] font-semibold hover:underline flex items-center gap-1">
              <span>View Leads</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <RePieChart>
                <Pie
                  data={sourceChartData}
                  cx="50%"
                  cy="45%"
                  innerRadius={48}
                  outerRadius={76}
                  paddingAngle={3}
                  dataKey="value"
                >
                  {sourceChartData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </RePieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
