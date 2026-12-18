/**
 * SV CRM - Campaign WhatsApp Attribution & 9-Metric Conversion Funnel Scorecard
 * Embedded on Campaign RecordPage. Strictly separates actual WhatsApp enquiries
 * from ad clicks, and displays CPL only when reliable spend & attributed leads exist.
 */

import React, { useMemo } from 'react';
import { Megaphone, MessageSquare, TrendingUp } from 'lucide-react';
import { Campaign } from '../../types/crm';
import { repository } from '../../data/dataLayer';
import { computeCampaignWhatsAppFunnel } from '../../utils/whatsappMetaEngine';
import { formatINR } from '../../utils/formatters';

interface CampaignWhatsAppFunnelCardProps {
  campaign: Campaign;
  dataTick: number;
}

export const CampaignWhatsAppFunnelCard: React.FC<CampaignWhatsAppFunnelCardProps> = ({
  campaign,
  dataTick,
}) => {
  const funnel = useMemo(() => {
    return computeCampaignWhatsAppFunnel(
      campaign,
      repository.getLeads(),
      repository.getOpportunities(),
      repository.getMessages()
    );
  }, [campaign, dataTick]);

  const adIds = (campaign.Meta_Ad_Ids__c || '')
    .split(/[,\s;]+/)
    .map(s => s.trim())
    .filter(Boolean);

  const cells: Array<{ label: string; value: string; sub?: string; highlight?: boolean }> = [
    {
      label: 'Total WA Enquiries',
      value: String(funnel.totalWhatsAppEnquiries),
      sub: 'Actual WhatsApp messages (not ad clicks)',
    },
    {
      label: 'Total Unique Leads',
      value: String(funnel.totalUniqueLeads),
      sub: 'Deduplicated by E.164 mobile',
    },
    {
      label: 'Duplicate Enquiries',
      value: String(funnel.duplicateEnquiries),
      sub: 'Merged to existing leads',
    },
    {
      label: 'Leads Assigned',
      value: String(funnel.leadsAssigned),
      sub: 'Routed to sales reps',
    },
    {
      label: 'Leads Contacted',
      value: String(funnel.leadsContacted),
      sub: 'First reply / call logged',
    },
    {
      label: 'Qualified Leads',
      value: String(funnel.qualifiedLeads),
      sub: 'Demo Confirmed / Converted',
    },
    {
      label: 'Opportunities Created',
      value: String(funnel.opportunitiesCreated),
      sub: 'Attributed pipeline deals',
    },
    {
      label: 'Business Won',
      value: `${funnel.businessWonCount} (${formatINR(funnel.businessWonRevenueINR)})`,
      sub: 'Closed Won revenue',
      highlight: true,
    },
    {
      label: 'Campaign Conversion Rate',
      value: `${funnel.conversionRatePct}%`,
      sub:
        funnel.costPerLeadINR !== null
          ? `Verified CPL: ${formatINR(funnel.costPerLeadINR)}`
          : 'CPL: Pending verified spend & leads',
      highlight: true,
    },
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
          <div>
            <h3 className="font-bold text-sm text-slate-900">
              Meta Ads & WhatsApp Attribution Funnel
            </h3>
            <p className="text-[11px] text-slate-500">
              Tracks verified Click-to-WhatsApp enquiries through qualification, opportunity creation, and Closed Won revenue.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-semibold inline-flex items-center gap-1">
            <Megaphone className="w-3 h-3 text-[#1E5BC6]" />
            {funnel.sourcePlatform}
          </span>
          {campaign.Meta_Campaign_Id__c ? (
            <span className="px-2 py-0.5 rounded bg-blue-50 text-[#1E5BC6] border border-blue-200 font-mono font-semibold">
              Meta Cmp: {campaign.Meta_Campaign_Id__c}
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-medium">
              No Meta Campaign ID mapped
            </span>
          )}
          {adIds.length > 0 && (
            <span className="px-2 py-0.5 rounded bg-slate-50 text-slate-700 border border-slate-200 font-mono">
              {adIds.length} Meta Ad ID(s)
            </span>
          )}
        </div>
      </div>

      {/* 9-METRIC FUNNEL GRID */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {cells.map(cell => (
          <div
            key={cell.label}
            className={`p-3 rounded border ${
              cell.highlight
                ? 'bg-emerald-50/50 border-emerald-200'
                : 'bg-slate-50/70 border-slate-200'
            }`}
          >
            <p className="text-[10px] uppercase font-semibold text-slate-500 tracking-wider">
              {cell.label}
            </p>
            <p className="text-base font-extrabold font-mono tabular-nums text-slate-900 mt-1 flex items-center gap-1.5">
              <span>{cell.value}</span>
              {cell.highlight && <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
            </p>
            {cell.sub && <p className="text-[10px] text-slate-500 mt-0.5">{cell.sub}</p>}
          </div>
        ))}
      </div>
    </div>
  );
};
