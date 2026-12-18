/**
 * SV CRM - Setup Console: Complete Multi-Object Workflow Blueprint & Documentation Reference
 * Displays the end-to-end Salesforce workflows, stage paths, SLAs, key fields, and automated actions
 * across all 8 CRM objects, with Markdown Copy & Download export.
 */

import React, { useState } from 'react';
import {
  FileText,
  Download,
  Copy,
  Check,
  Clock,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  Shield,
  Database,
  Layers,
  Plug,
} from 'lucide-react';
import {
  OBJECT_WORKFLOW_BLUEPRINTS,
  PLATFORM_RBAC_MATRIX,
  PLATFORM_QUEUE_SPECS,
  PLATFORM_FIRESTORE_SUMMARY,
  PLATFORM_INTEGRATION_BOUNDARIES,
  generateWorkflowDocumentationMarkdown,
  downloadWorkflowWordDoc,
} from '../../metadata/objectWorkflows';
import { useCRM } from '../../context/CRMContext';

export const ObjectWorkflowsDocPanel: React.FC = () => {
  const { showToast } = useCRM();
  const objectKeys = Object.keys(OBJECT_WORKFLOW_BLUEPRINTS);
  const [selectedFilter, setSelectedFilter] = useState<string>('ALL');
  const [copied, setCopied] = useState(false);

  const showPlatformSections = selectedFilter === 'ALL' || selectedFilter === 'PLATFORM';
  const displayedBlueprints =
    selectedFilter === 'ALL'
      ? Object.values(OBJECT_WORKFLOW_BLUEPRINTS)
      : selectedFilter === 'PLATFORM'
      ? []
      : [OBJECT_WORKFLOW_BLUEPRINTS[selectedFilter]].filter(Boolean);

  const handleCopyMarkdown = async () => {
    const md = generateWorkflowDocumentationMarkdown();
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      showToast('Documentation Copied', 'Copied complete SV CRM Platform, RBAC & 8-Object Blueprint in Markdown.', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Copy Ready', 'Generated Markdown documentation.', 'info');
    }
  };

  const handleDownloadWord = () => {
    downloadWorkflowWordDoc('SV_CRM_Object_Workflows_Blueprint.doc');
    showToast(
      'Word Document Downloaded',
      'Downloaded SV_CRM_Object_Workflows_Blueprint.doc (Platform, RBAC, Queues, Firestore & 8 Object Workflows).',
      'success'
    );
  };

  const handleDownloadMarkdown = () => {
    const md = generateWorkflowDocumentationMarkdown();
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'SV_CRM_Object_Workflows_Blueprint.md');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Document Downloaded', 'Downloaded SV_CRM_Object_Workflows_Blueprint.md.', 'success');
  };

  return (
    <div className="space-y-6 text-xs">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#1E5BC6]" />
            <h3 className="font-bold text-sm text-slate-900">
              SV CRM — Platform Architecture, RBAC &amp; 8-Object Workflow Blueprint
            </h3>
          </div>
          <p className="text-slate-500 mt-0.5">
            Live blueprint covering 4-Role RBAC (Set 1 &amp; Set 2 QA users), 3 Dynamic Allocation Queues &amp; 15m/48h SLA, Cloud Firestore (20 collections / 82 docs), and all 8 Salesforce CRM object workflows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadWord}
            className="px-3.5 py-1.5 rounded font-bold bg-[#1E5BC6] hover:bg-[#1849a3] text-white shadow-xs flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Word Document (.doc)</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="px-3 py-1.5 rounded font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Markdown (.md)</span>
          </button>

          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="px-3 py-1.5 rounded font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied Markdown' : 'Copy Text'}</span>
          </button>
        </div>
      </div>

      {/* OBJECT & PLATFORM FILTER BAR */}
      <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-lg border border-slate-200">
        <button
          type="button"
          onClick={() => setSelectedFilter('ALL')}
          className={`px-3 py-1.5 rounded font-bold transition-colors ${
            selectedFilter === 'ALL'
              ? 'bg-[#1E5BC6] text-white shadow-2xs'
              : 'text-slate-700 hover:bg-white'
          }`}
        >
          Complete Blueprint ({objectKeys.length} Objects)
        </button>
        <button
          type="button"
          onClick={() => setSelectedFilter('PLATFORM')}
          className={`px-3 py-1.5 rounded font-semibold transition-colors ${
            selectedFilter === 'PLATFORM'
              ? 'bg-[#0B2545] text-white font-bold shadow-2xs'
              : 'text-slate-700 hover:bg-white'
          }`}
        >
          Platform, RBAC, Queues &amp; Firestore
        </button>
        {objectKeys.map(key => {
          const bp = OBJECT_WORKFLOW_BLUEPRINTS[key];
          return (
            <button
              key={key}
              type="button"
              onClick={() => setSelectedFilter(key)}
              className={`px-3 py-1.5 rounded font-semibold transition-colors ${
                selectedFilter === key
                  ? 'bg-[#1E5BC6] text-white font-bold shadow-2xs'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              {bp.objectLabel} ({bp.stages.length} Stages)
            </button>
          );
        })}
      </div>

      {/* PLATFORM ARCHITECTURE SECTIONS (RBAC, DYNAMIC QUEUES, CLOUD FIRESTORE & INTEGRATIONS) */}
      {showPlatformSections && (
        <div className="space-y-4">
          {/* 4-Role RBAC Matrix */}
          <div className="border border-slate-200 rounded-lg overflow-hidden bg-white shadow-2xs">
            <div className="p-3 bg-[#0B2545] text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold">
                <Shield className="w-4 h-4 text-[#00A38C]" />
                <span>4-Role Access Control (RBAC) Matrix &amp; 2-Set QA Accounts</span>
              </div>
              <span className="text-[11px] text-slate-300">9 Active Users (Set 1 &amp; Set 2)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-[11px] uppercase text-slate-600 border-b border-slate-200">
                    <th className="p-2.5 w-32">Role / Profile</th>
                    <th className="p-2.5 w-48">Visible Modules</th>
                    <th className="p-2.5">Core Capabilities</th>
                    <th className="p-2.5">Enforced Guardrails</th>
                    <th className="p-2.5 w-52">QA Tester Accounts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[11px]">
                  {PLATFORM_RBAC_MATRIX.map(r => (
                    <tr key={r.role} className="align-top hover:bg-slate-50/70">
                      <td className="p-2.5">
                        <strong className="text-slate-900 block">{r.role}</strong>
                        <span className="text-slate-500">{r.profile}</span>
                      </td>
                      <td className="p-2.5 text-slate-700">{r.visibleTabs}</td>
                      <td className="p-2.5 text-slate-700">{r.keyCapabilities}</td>
                      <td className="p-2.5 text-amber-900 bg-amber-50/30">{r.enforcedGuardrails}</td>
                      <td className="p-2.5 text-slate-600">{r.qaAccounts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 3 Dynamic Queues & SLA Engine */}
          <div className="border border-slate-200 rounded-lg overflow-hidden bg-white shadow-2xs">
            <div className="p-3 bg-slate-800 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold">
                <Layers className="w-4 h-4 text-[#00A38C]" />
                <span>3 Dynamic Allocation Queues &amp; 15m / 48h SLA Escalation Engine</span>
              </div>
              <span className="text-[11px] text-slate-300">Live Routing + Queue Claim Pool</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-[11px] uppercase text-slate-600 border-b border-slate-200">
                    <th className="p-2.5 w-48">Queue</th>
                    <th className="p-2.5 w-36">Mode</th>
                    <th className="p-2.5">Routing Criteria</th>
                    <th className="p-2.5">Members &amp; IST Shifts</th>
                    <th className="p-2.5">SLA &amp; Overflow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[11px]">
                  {PLATFORM_QUEUE_SPECS.map(q => (
                    <tr key={q.name} className="align-top hover:bg-slate-50/70">
                      <td className="p-2.5 font-bold text-slate-900">{q.name}</td>
                      <td className="p-2.5 font-semibold text-[#1E5BC6]">{q.mode}</td>
                      <td className="p-2.5 text-slate-700">{q.criteria}</td>
                      <td className="p-2.5 text-slate-700">{q.membersAndShifts}</td>
                      <td className="p-2.5 text-slate-700">{q.slaAndOverflow}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cloud Firestore & External Integration Boundaries */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-lg overflow-hidden bg-white shadow-2xs">
              <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 font-bold text-slate-900">
                <Database className="w-4 h-4 text-[#1E5BC6]" />
                <span>Cloud Firestore Storage ({PLATFORM_FIRESTORE_SUMMARY.collectionsCount} Collections · {PLATFORM_FIRESTORE_SUMMARY.seedDocsCount} Seed Docs)</span>
              </div>
              <div className="p-3 space-y-2 text-[11px] text-slate-700">
                <p><strong>Auth Model:</strong> {PLATFORM_FIRESTORE_SUMMARY.authModel}</p>
                <p><strong>Hardened Rules:</strong> {PLATFORM_FIRESTORE_SUMMARY.securityModel}</p>
                <div className="flex flex-wrap gap-1 pt-1">
                  {PLATFORM_FIRESTORE_SUMMARY.collectionsList.map(col => (
                    <code key={col} className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] text-[#1E5BC6]">
                      {col}
                    </code>
                  ))}
                </div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden bg-white shadow-2xs">
              <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 font-bold text-slate-900">
                <Plug className="w-4 h-4 text-[#00A38C]" />
                <span>External Third-Party Integration Boundaries</span>
              </div>
              <div className="divide-y divide-slate-100 text-[11px]">
                {PLATFORM_INTEGRATION_BOUNDARIES.map(item => (
                  <div key={item.integration} className="p-2.5">
                    <strong className="text-slate-900 block">{item.integration}</strong>
                    <p className="text-slate-600 mt-0.5">{item.currentMode}</p>
                    <p className="text-slate-500 mt-0.5"><em>Production:</em> {item.productionRequirement}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* OBJECT WORKFLOW BLUEPRINT CARDS */}
      <div className="space-y-6">
        {displayedBlueprints.map(bp => (
          <div
            key={bp.objectKey}
            className="border border-slate-200 rounded-lg overflow-hidden bg-white shadow-2xs"
          >
            {/* OBJECT HEADER BANNER */}
            <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded bg-[#0B2545] text-white font-bold text-xs">
                    {bp.objectLabel}
                  </span>
                  <span className="text-slate-500 font-semibold">
                    Path Field: <code className="text-[#1E5BC6] font-bold">{bp.stageField}</code>
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-600 font-semibold">
                    {bp.stages.length} Lifecycle Stages
                  </span>
                </div>

                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-[11px]">
                  <Sparkles className="w-3 h-3" />
                  Active Standard Salesforce Workflow
                </span>
              </div>

              <p className="text-slate-700 leading-relaxed">{bp.summary}</p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1 text-[11px]">
                <div className="p-2 rounded bg-white border border-slate-200">
                  <strong className="text-slate-800 block">Entry Trigger:</strong>
                  <span className="text-slate-600">{bp.entryTrigger}</span>
                </div>
                <div className="p-2 rounded bg-white border border-slate-200">
                  <strong className="text-slate-800 block">Assignment Rule / Strategy:</strong>
                  <span className="text-slate-600">{bp.assignmentStrategy}</span>
                </div>
                <div className="p-2 rounded bg-white border border-slate-200">
                  <strong className="text-slate-800 block">Terminal / Exit Outcome:</strong>
                  <span className="text-slate-600">{bp.exitOutcome}</span>
                </div>
              </div>

              {/* VISUAL STAGE CHEVRON CHAIN */}
              <div className="flex flex-wrap items-center gap-1.5 pt-2">
                {bp.stages.map((st, idx) => (
                  <React.Fragment key={st.stageValue}>
                    <span
                      className={`px-2.5 py-1 rounded font-bold text-[11px] border ${
                        st.isWon
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : st.isLost
                          ? 'bg-rose-50 border-rose-300 text-rose-800'
                          : 'bg-blue-50 border-blue-200 text-[#1E5BC6]'
                      }`}
                    >
                      {st.stepOrder}. {st.stageValue}
                    </span>
                    {idx < bp.stages.length - 1 && (
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* STAGE SPECIFICATION TABLE */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100/80 text-[11px] uppercase text-slate-600 border-b border-slate-200">
                    <th className="p-2.5 w-14">Step</th>
                    <th className="p-2.5 w-44">Stage / Status</th>
                    <th className="p-2.5 w-36">SLA / Target</th>
                    <th className="p-2.5">Operational Guidance & Key Fields</th>
                    <th className="p-2.5 w-72">Automated Workflow Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bp.stages.map(stage => (
                    <tr key={stage.stageValue} className="hover:bg-slate-50/80 align-top">
                      <td className="p-2.5 font-mono font-bold text-slate-500">
                        #{stage.stepOrder}
                      </td>
                      <td className="p-2.5">
                        <span className="font-bold text-slate-900 block">{stage.label}</span>
                        <code className="text-[10px] text-slate-500">{stage.stageValue}</code>
                      </td>
                      <td className="p-2.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[11px]">
                          <Clock className="w-3 h-3 text-[#1E5BC6]" />
                          {stage.slaTarget}
                        </span>
                      </td>
                      <td className="p-2.5 space-y-1">
                        <p className="text-slate-700 leading-relaxed">{stage.guidance}</p>
                        <p className="text-[11px] text-slate-500">
                          <strong className="text-slate-700">Key Fields:</strong>{' '}
                          {stage.keyFields.join(', ')}
                        </p>
                      </td>
                      <td className="p-2.5">
                        <ul className="space-y-1 text-[11px] text-slate-700">
                          {stage.automatedActions.map((act, i) => (
                            <li key={i} className="flex items-start gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span>{act}</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
