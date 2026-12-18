/**
 * SV CRM - Official Meta WhatsApp Cloud API & Ads Attribution Admin Console
 * Accessible to Super Admin & Admin inside both WhatsApp Hub and Setup Tree.
 * Security: Tokens/secrets are configured server-side in environment variables only — never stored or exposed in browser code.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Copy,
  Check,
  RefreshCw,
  Plus,
  Trash2,
  Save,
  ShieldCheck,
  Send,
  RotateCcw,
  Activity,
  Phone,
  Lock,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import {
  WhatsAppIntegrationConfig,
  WhatsAppMonitoredNumber,
} from '../../types/crm';
import {
  fetchWhatsAppHealth,
  retryFailedWebhookLogApi,
  simulateMetaWebhookApi,
  testWhatsAppConnection,
  WhatsAppHealthResponse,
  WhatsAppTestConnectionResponse,
} from '../../services/whatsappApiClient';
import { buildSimulatedMetaWebhookPayload } from '../../utils/whatsappMetaEngine';
import { formatDateTime } from '../../utils/formatters';

interface WhatsAppAdminConfigPanelProps {
  onSimulatedLeadCreated?: (leadId: string) => void;
}

export const WhatsAppAdminConfigPanel: React.FC<WhatsAppAdminConfigPanelProps> = ({
  onSimulatedLeadCreated,
}) => {
  const {
    currentUser,
    capabilities,
    showToast,
    refreshData,
    syncWhatsAppServerEvents,
    dataTick,
  } = useCRM();

  const [config, setConfig] = useState<WhatsAppIntegrationConfig>(() =>
    repository.getWhatsAppConfig()
  );
  const [health, setHealth] = useState<WhatsAppHealthResponse | null>(null);
  const [testResult, setTestResult] = useState<WhatsAppTestConnectionResponse | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Add Monitored Number form
  const [newNumLabel, setNewNumLabel] = useState('');
  const [newNumDisplay, setNewNumDisplay] = useState('');
  const [newNumPhoneId, setNewNumPhoneId] = useState('');

  // Webhook Simulator state
  const campaigns = repository.getCampaigns();
  const [simScenario, setSimScenario] = useState<
    'facebook_ctwa' | 'instagram_ctwa' | 'organic' | 'unknown_campaign' | 'repeat_existing'
  >('facebook_ctwa');
  const [simCampaignId, setSimCampaignId] = useState<string>(() => {
    const metaCmp = campaigns.find(c => c.Meta_Campaign_Id__c || c.Meta_Ad_Ids__c);
    return metaCmp?.id || campaigns[0]?.id || 'cmp-1';
  });
  const [simNumberId, setSimNumberId] = useState<string>(
    () => config.monitoredNumbers[0]?.phoneNumberId || config.primaryPhoneNumberId
  );
  const [simProfileName, setSimProfileName] = useState('Aarav Kulkarni');
  const [simPhone, setSimPhone] = useState('+91 98451 22334');
  const [simMessage, setSimMessage] = useState(
    'Hi SV Professionals, saw your Meta ad — please share batch dates, syllabus & fees.'
  );
  const [simForceFail, setSimForceFail] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [retryingLogId, setRetryingLogId] = useState<string | null>(null);

  const webhookLogs = repository.getWhatsAppWebhookLogs();
  const leads = repository.getLeads();

  useEffect(() => {
    setConfig(repository.getWhatsAppConfig());
  }, [dataTick]);

  const loadHealth = useCallback(async () => {
    const res = await fetchWhatsAppHealth(currentUser.UserRoleName);
    if (res) {
      setHealth(res);
    }
  }, [currentUser.UserRoleName]);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth, dataTick]);

  if (!capabilities.canManageWhatsAppAdmin) {
    return (
      <div className="p-6 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2.5">
        <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold">Administrator Access Required</p>
          <p className="mt-0.5">
            Only Super Admin and Admin users can configure Meta WhatsApp Business Platform connections, webhook health, or retry failed events.
          </p>
        </div>
      </div>
    );
  }

  const webhookUrl =
    health?.webhookUrl || `${window.location.origin}/api/webhooks/whatsapp`;

  const handleCopyWebhookUrl = () => {
    navigator.clipboard?.writeText(webhookUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
    showToast(
      'Webhook URL Copied',
      'Configure this callback URL in Meta App Dashboard → WhatsApp → Configuration.',
      'info'
    );
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      repository.updateWhatsAppConfig(config, currentUser);
      showToast(
        'WhatsApp Configuration Saved',
        'Updated Meta WABA settings, monitored numbers, and lead assignment rules.',
        'success'
      );
      refreshData();
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : 'Unable to save configuration.', 'error');
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    try {
      const roleName = currentUser.UserRoleName || currentUser.role || '';
      const res = await testWhatsAppConnection(
        config.primaryPhoneNumberId,
        roleName
      );
      setTestResult(res);
      repository.updateWhatsAppConfig(
        {
          connectionStatus: res.ok
            ? res.mode === 'live'
              ? 'Connected'
              : 'Sandbox Ready'
            : 'Error',
          webhookStatus: res.ok ? 'Verified' : 'Error',
          lastTestedAt: res.checkedAt,
          healthSummary: res.message,
        },
        currentUser
      );
      showToast(
        res.ok ? `Connection Check: ${res.status}` : 'Connection Check Failed',
        res.message,
        res.ok ? 'success' : 'error'
      );
      refreshData();
      await loadHealth();
    } catch (err) {
      showToast(
        'Connection Test Error',
        err instanceof Error ? err.message : 'Could not reach server health endpoint.',
        'error'
      );
    } finally {
      setIsTesting(false);
    }
  };

  const handleAddMonitoredNumber = () => {
    const label = newNumLabel.trim();
    const display = newNumDisplay.trim();
    const phoneId = newNumPhoneId.trim();
    if (!label || !display || !phoneId) {
      showToast('Missing Fields', 'Enter Label, Display Phone Number, and Meta Phone Number ID.', 'warning');
      return;
    }
    const added: WhatsAppMonitoredNumber = {
      id: `wnum-${Date.now().toString(36)}`,
      label,
      displayPhone: display,
      phoneNumberId: phoneId,
      isActive: true,
    };
    const nextNumbers = [...config.monitoredNumbers, added];
    const nextConfig = {
      ...config,
      monitoredNumbers: nextNumbers,
      primaryPhoneNumberId: config.primaryPhoneNumberId || phoneId,
    };
    setConfig(nextConfig);
    repository.updateWhatsAppConfig(nextConfig, currentUser);
    setNewNumLabel('');
    setNewNumDisplay('');
    setNewNumPhoneId('');
    showToast('WhatsApp Number Added', `Now monitoring ${display} (${label}).`, 'success');
    refreshData();
  };

  const handleRemoveMonitoredNumber = (id: string) => {
    if (config.monitoredNumbers.length <= 1) {
      showToast('Cannot Remove', 'At least one monitored SVP WhatsApp number must remain configured.', 'warning');
      return;
    }
    const nextNumbers = config.monitoredNumbers.filter(n => n.id !== id);
    const nextConfig = {
      ...config,
      monitoredNumbers: nextNumbers,
      primaryPhoneNumberId: nextNumbers[0].phoneNumberId,
    };
    setConfig(nextConfig);
    repository.updateWhatsAppConfig(nextConfig, currentUser);
    refreshData();
  };

  const handleSimulateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSimulating(true);
    try {
      const selectedNumber =
        config.monitoredNumbers.find(n => n.phoneNumberId === simNumberId) ||
        config.monitoredNumbers[0];
      const selectedCampaign = campaigns.find(c => c.id === simCampaignId);

      // For repeat_existing, pick the most recent WhatsApp/Meta lead or first lead
      let targetPhone = simPhone.trim();
      let targetName = simProfileName.trim() || 'WhatsApp Prospect';
      let effectiveScenario: 'facebook_ctwa' | 'instagram_ctwa' | 'organic' | 'unknown_campaign' =
        simScenario === 'repeat_existing' ? 'instagram_ctwa' : simScenario;

      if (simScenario === 'repeat_existing') {
        const existingLead = leads.find(l => l.Source_Type__c || l.WhatsApp_Contact_Id__c) || leads[0];
        if (existingLead) {
          targetPhone = existingLead.Phone;
          targetName = existingLead.Name;
        }
      }

      const firstAdId = (selectedCampaign?.Meta_Ad_Ids__c || '')
        .split(/[,\s;]+/)
        .map(s => s.trim())
        .filter(Boolean)[0];

      const payload = buildSimulatedMetaWebhookPayload({
        phoneNumberId: selectedNumber?.phoneNumberId || config.primaryPhoneNumberId,
        displayPhoneNumber: selectedNumber?.displayPhone || '+91 98200 11223',
        fromPhone: targetPhone,
        profileName: targetName,
        text: simMessage.trim() || 'Hello, I want course details.',
        scenario: effectiveScenario,
        metaAdId: firstAdId,
        metaCampaignId: selectedCampaign?.Meta_Campaign_Id__c,
        headline: selectedCampaign ? `${selectedCampaign.Name} — WhatsApp Enquiry` : undefined,
      });

      const simRes = await simulateMetaWebhookApi(
        payload,
        currentUser.UserRoleName || currentUser.role || '',
        simForceFail
      );
      if (!simRes.ok) {
        showToast('Simulation Error', simRes.error || 'Webhook simulation failed.', 'error');
        return;
      }

      // Immediately pull & process queued server events + logs into CRM store
      const syncResult = await syncWhatsAppServerEvents(true);
      await loadHealth();

      if (simForceFail) {
        showToast(
          'Simulated Failure Logged',
          'Webhook event recorded as Failed in the Error Log below. Click Retry to test recovery.',
          'warning'
        );
      } else if (syncResult.lastLeadId && onSimulatedLeadCreated) {
        onSimulatedLeadCreated(syncResult.lastLeadId);
      }
    } catch (err) {
      showToast(
        'Simulation Error',
        err instanceof Error ? err.message : 'Unable to reach webhook endpoint.',
        'error'
      );
    } finally {
      setIsSimulating(false);
    }
  };

  const handleRetryLog = async (logId: string) => {
    setRetryingLogId(logId);
    try {
      const res = await retryFailedWebhookLogApi(
        logId,
        currentUser.UserRoleName || currentUser.role || ''
      );
      if (!res.ok) {
        showToast('Retry Failed', res.message || 'Unable to retry webhook log.', 'error');
        return;
      }
      await syncWhatsAppServerEvents(true);
      await loadHealth();
      showToast('Webhook Event Retried', res.message, 'success');
    } catch (err) {
      showToast('Retry Error', err instanceof Error ? err.message : 'Retry request failed.', 'error');
    } finally {
      setRetryingLogId(null);
    }
  };

  const envStatus = health?.envStatus;
  const serverStats = health?.stats;
  const failedCount = webhookLogs.filter(l => l.status === 'Failed').length;
  const effectiveLastWebhook = serverStats?.lastWebhookAt || config.lastWebhookAt;

  return (
    <div className="space-y-5 text-xs">
      {/* TOP STATUS & HEALTH STRIP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-1">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Cloud API Connection
          </p>
          <div className="flex items-center gap-1.5 font-bold text-sm text-slate-900">
            {envStatus?.mode === 'live' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <span>{envStatus?.mode === 'live' ? 'Live Cloud API' : 'Sandbox Ready'}</span>
          </div>
          <p className="text-[11px] text-slate-500 font-mono">
            Graph {envStatus?.graphApiVersion || 'v21.0'} · ₹0/mo SaaS
          </p>
        </div>

        <div className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-1">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Webhook Status
          </p>
          <div className="flex items-center gap-1.5 font-bold text-sm text-slate-900">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{config.webhookStatus}</span>
          </div>
          <p className="text-[11px] text-slate-500">
            {envStatus?.appSecretConfigured ? 'HMAC-SHA256 Enforced' : 'HMAC Ready (Set META_APP_SECRET)'}
          </p>
        </div>

        <div className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-1">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Last Successful Webhook
          </p>
          <p className="font-mono tabular-nums font-bold text-sm text-slate-900">
            {effectiveLastWebhook ? formatDateTime(effectiveLastWebhook) : 'Awaiting first event'}
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            Processed: {serverStats?.processedCount ?? webhookLogs.filter(l => l.status === 'Processed').length} · Tracked IDs:{' '}
            {serverStats?.dedupCacheSize ?? 0}
          </p>
        </div>

        <div className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-1">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Integration Health
          </p>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`font-bold text-sm ${
                failedCount > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {failedCount > 0 ? `${failedCount} Failed Event(s)` : 'Healthy'}
            </span>
            <button
              type="button"
              disabled={isTesting}
              onClick={handleTestConnection}
              className="px-2.5 py-1 bg-[#1E5BC6] hover:bg-[#1849a3] disabled:opacity-60 text-white font-bold text-[11px] rounded flex items-center gap-1"
            >
              <RefreshCw className={`w-3 h-3 ${isTesting ? 'animate-spin' : ''}`} />
              <span>{isTesting ? 'Testing...' : 'Test Connection'}</span>
            </button>
          </div>
          {testResult && (
            <p className="text-[11px] text-slate-600 truncate" title={testResult.message}>
              {testResult.message}
            </p>
          )}
        </div>
      </div>

      {/* WEBHOOK ENDPOINT & SERVER-SIDE CREDENTIAL STATUS */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-slate-900">
              Official Meta WhatsApp Business Platform Webhook & Server Secrets
            </h3>
            <p className="text-slate-500">
              System-user tokens and App Secrets are stored exclusively in server environment variables and never exposed to frontend code.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void syncWhatsAppServerEvents(true)}
            className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold rounded flex items-center gap-1.5"
          >
            <Activity className="w-3.5 h-3.5 text-[#1E5BC6]" />
            <span>Sync Server Events Now</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="meta-webhook-url" className="block font-semibold text-slate-700">
              Meta Webhook Callback URL (GET Challenge + POST Messages/Statuses)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="meta-webhook-url"
                type="text"
                readOnly
                value={webhookUrl}
                className="flex-1 p-2 bg-white border border-slate-300 rounded font-mono text-[11px] text-slate-800"
              />
              <button
                type="button"
                onClick={handleCopyWebhookUrl}
                className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded text-slate-700 font-semibold flex items-center gap-1"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <span className="block font-semibold text-slate-700">
              Server Environment Secrets Readiness
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {[
                { key: 'META_WA_ACCESS_TOKEN', ok: Boolean(envStatus?.accessTokenConfigured) },
                { key: 'META_APP_SECRET', ok: Boolean(envStatus?.appSecretConfigured) },
                { key: 'META_WEBHOOK_VERIFY_TOKEN', ok: Boolean(envStatus?.verifyTokenConfigured) },
                { key: 'META_WA_PHONE_NUMBER_ID', ok: Boolean(envStatus?.phoneNumberIdConfigured) },
                { key: 'META_WA_BUSINESS_ACCOUNT_ID', ok: Boolean(envStatus?.wabaIdConfigured) },
                { key: 'META_ADS_ACCESS_TOKEN', ok: Boolean(envStatus?.adsTokenConfigured) },
              ].map(item => (
                <div
                  key={item.key}
                  className="px-2 py-1.5 bg-white border border-slate-200 rounded flex items-center justify-between gap-1"
                >
                  <span className="font-mono text-[10px] text-slate-700 truncate" title={item.key}>
                    {item.key.replace('META_', '')}
                  </span>
                  {item.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <span className="text-[10px] font-semibold text-amber-700 shrink-0">Env</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* MAIN 2-COLUMN GRID: CONFIG FORM + WEBHOOK SIMULATOR */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* LEFT: WABA, MONITORED NUMBERS & ASSIGNMENT RULES */}
        <form
          onSubmit={handleSaveConfig}
          className="bg-white border border-slate-200 rounded-lg p-4 space-y-4"
        >
          <div className="border-b border-slate-200 pb-2.5 flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900">
              WABA Account, Monitored Numbers & Routing Rules
            </h3>
            <button
              type="submit"
              className="px-3 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Config</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="wa-waba-id" className="block font-semibold text-slate-700 mb-1">
                WhatsApp Business Account ID (WABA ID)
              </label>
              <input
                id="wa-waba-id"
                type="text"
                value={config.wabaId}
                onChange={e => setConfig({ ...config, wabaId: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label htmlFor="wa-primary-phone-id" className="block font-semibold text-slate-700 mb-1">
                Primary Phone Number ID
              </label>
              <input
                id="wa-primary-phone-id"
                type="text"
                value={config.primaryPhoneNumberId}
                onChange={e => setConfig({ ...config, primaryPhoneNumberId: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="wa-assign-method" className="block font-semibold text-slate-700 mb-1">
                Lead Assignment Method
              </label>
              <select
                id="wa-assign-method"
                value={config.defaultAssignmentMethod}
                onChange={e =>
                  setConfig({
                    ...config,
                    defaultAssignmentMethod: e.target.value as WhatsAppIntegrationConfig['defaultAssignmentMethod'],
                  })
                }
                className="w-full p-2 border border-slate-300 rounded bg-white"
              >
                <option value="RoundRobin">Round-Robin (Active Allocation Queues)</option>
                <option value="CampaignBased">Campaign-Based Allocation</option>
                <option value="CourseBased">Product / Course-Based Allocation</option>
                <option value="AvailabilityBased">User Availability-Based Allocation</option>
                <option value="Manual">Manual Assignment (Queue Pool)</option>
              </select>
            </div>
            <div>
              <label htmlFor="wa-fallback-source" className="block font-semibold text-slate-700 mb-1">
                Fallback Classification (No Referral)
              </label>
              <select
                id="wa-fallback-source"
                value={config.defaultLeadSource}
                onChange={e =>
                  setConfig({
                    ...config,
                    defaultLeadSource: e.target.value as WhatsAppIntegrationConfig['defaultLeadSource'],
                  })
                }
                className="w-full p-2 border border-slate-300 rounded bg-white"
              >
                <option value="WhatsApp – Organic">WhatsApp – Organic</option>
                <option value="WhatsApp – Unknown Campaign">WhatsApp – Unknown Campaign</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={config.autoAcknowledgeEnabled}
                onChange={e => setConfig({ ...config, autoAcknowledgeEnabled: e.target.checked })}
                className="rounded text-[#1E5BC6]"
              />
              <span>Auto-create Leads, track Opt-in & manage 24h/72h Service Window</span>
            </label>
          </div>

          {/* MONITORED SVP WHATSAPP NUMBERS */}
          <div className="pt-2 border-t border-slate-200 space-y-2.5">
            <span className="block font-bold text-slate-800">
              Monitored SVP WhatsApp Business Numbers ({config.monitoredNumbers.length})
            </span>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded">
              {config.monitoredNumbers.map(num => (
                <div key={num.id} className="p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate">{num.label}</span>
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">
                      {num.displayPhone} · ID: {num.phoneNumberId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveMonitoredNumber(num.id)}
                    aria-label={`Remove ${num.label}`}
                    className="p-1 text-slate-400 hover:text-rose-600 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <input
                type="text"
                placeholder="Label (e.g., Pune Desk)"
                value={newNumLabel}
                onChange={e => setNewNumLabel(e.target.value)}
                className="p-1.5 border border-slate-300 rounded text-xs"
              />
              <input
                type="text"
                placeholder="+91 98200 XXXXX"
                value={newNumDisplay}
                onChange={e => setNewNumDisplay(e.target.value)}
                className="p-1.5 border border-slate-300 rounded font-mono text-xs"
              />
              <div className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="Meta Phone Number ID"
                  value={newNumPhoneId}
                  onChange={e => setNewNumPhoneId(e.target.value)}
                  className="flex-1 min-w-0 p-1.5 border border-slate-300 rounded font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddMonitoredNumber}
                  className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          </div>
        </form>

        {/* RIGHT: META CLOUD API WEBHOOK SIMULATOR */}
        <form
          onSubmit={handleSimulateWebhook}
          className="bg-white border border-slate-200 rounded-lg p-4 space-y-3.5"
        >
          <div className="border-b border-slate-200 pb-2.5">
            <h3 className="font-bold text-sm text-slate-900">
              Meta Cloud API Webhook Simulator (End-to-End Pipeline Test)
            </h3>
            <p className="text-slate-500 mt-0.5">
              Posts an authentic Meta v21.0 webhook payload to <code>/api/whatsapp/simulate-webhook</code> to test attribution, deduplication, touchpoints, assignment, and failure recovery.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="sim-scenario" className="block font-semibold text-slate-700 mb-1">
                Webhook Scenario
              </label>
              <select
                id="sim-scenario"
                value={simScenario}
                onChange={e => setSimScenario(e.target.value as any)}
                className="w-full p-2 border border-slate-300 rounded bg-white"
              >
                <option value="facebook_ctwa">Facebook Click-to-WhatsApp Ad (Mapped)</option>
                <option value="instagram_ctwa">Instagram Click-to-WhatsApp Ad (Mapped)</option>
                <option value="organic">Organic WhatsApp (No Referral Metadata)</option>
                <option value="unknown_campaign">Unmapped Meta Ad (Unknown Campaign)</option>
                <option value="repeat_existing">Repeat Enquiry (Existing Mobile · Multi-Campaign)</option>
              </select>
            </div>

            <div>
              <label htmlFor="sim-number" className="block font-semibold text-slate-700 mb-1">
                Receiving SVP WhatsApp Number
              </label>
              <select
                id="sim-number"
                value={simNumberId}
                onChange={e => setSimNumberId(e.target.value)}
                className="w-full p-2 border border-slate-300 rounded bg-white font-mono text-[11px]"
              >
                {config.monitoredNumbers.map(n => (
                  <option key={n.id} value={n.phoneNumberId}>
                    {n.label} ({n.displayPhone})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {(simScenario === 'facebook_ctwa' ||
            simScenario === 'instagram_ctwa' ||
            simScenario === 'repeat_existing') && (
            <div>
              <label htmlFor="sim-campaign" className="block font-semibold text-slate-700 mb-1">
                Originating Meta Campaign (Uses Campaign&apos;s Meta Ad ID / Campaign ID)
              </label>
              <select
                id="sim-campaign"
                value={simCampaignId}
                onChange={e => setSimCampaignId(e.target.value)}
                className="w-full p-2 border border-slate-300 rounded bg-white"
              >
                {campaigns.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.Name} {c.Meta_Campaign_Id__c ? `[Meta ID: ${c.Meta_Campaign_Id__c}]` : '[No Meta ID]'}
                  </option>
                ))}
              </select>
            </div>
          )}

          {simScenario !== 'repeat_existing' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="sim-name" className="block font-semibold text-slate-700 mb-1">
                  WhatsApp Profile Name
                </label>
                <input
                  id="sim-name"
                  type="text"
                  value={simProfileName}
                  onChange={e => setSimProfileName(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded"
                  required
                />
              </div>
              <div>
                <label htmlFor="sim-phone" className="block font-semibold text-slate-700 mb-1">
                  Prospect WhatsApp Number
                </label>
                <input
                  id="sim-phone"
                  type="text"
                  value={simPhone}
                  onChange={e => setSimPhone(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded font-mono"
                  required
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="sim-msg" className="block font-semibold text-slate-700 mb-1">
              Incoming WhatsApp Message
            </label>
            <textarea
              id="sim-msg"
              rows={2}
              value={simMessage}
              onChange={e => setSimMessage(e.target.value)}
              className="w-full p-2 border border-slate-300 rounded"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={simForceFail}
                onChange={e => setSimForceFail(e.target.checked)}
                className="rounded text-rose-600"
              />
              <span>Simulate processing failure (test Retry recovery)</span>
            </label>

            <button
              type="submit"
              disabled={isSimulating}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold rounded flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSimulating ? 'Dispatching Webhook...' : 'Send Simulated Webhook'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* WEBHOOK EVENT & ERROR LOGS WITH RETRY RECOVERY */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-slate-900">
              Webhook Event & Error Logs ({webhookLogs.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Idempotent audit log of every incoming Meta message, delivery status callback, duplicate skip, and recoverable failure.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500 sticky top-0">
              <tr>
                <th className="py-2 px-3 font-semibold">Timestamp</th>
                <th className="py-2 px-3 font-semibold">Type</th>
                <th className="py-2 px-3 font-semibold">Status</th>
                <th className="py-2 px-3 font-semibold">From</th>
                <th className="py-2 px-3 font-semibold">Summary / Error</th>
                <th className="py-2 px-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {webhookLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    No webhook events recorded yet. Use the Simulator above or point Meta Webhooks to the callback URL.
                  </td>
                </tr>
              ) : (
                webhookLogs.map(log => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {formatDateTime(log.receivedAt)}
                    </td>
                    <td className="py-2 px-3 uppercase text-[11px] font-semibold text-slate-700">
                      {log.eventType}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold ${
                          log.status === 'Failed'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : log.status === 'Duplicate Skipped'
                            ? 'bg-slate-100 text-slate-600 border border-slate-200'
                            : log.status === 'Retried'
                            ? 'bg-blue-50 text-[#1E5BC6] border border-blue-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {log.status === 'Failed' && <XCircle className="w-3 h-3" />}
                        {log.status === 'Processed' && <CheckCircle2 className="w-3 h-3" />}
                        {log.status}
                        {log.retryCount > 0 ? ` (${log.retryCount})` : ''}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      {log.fromPhone || '—'}
                    </td>
                    <td className="py-2 px-3 text-slate-700 max-w-md truncate" title={log.errorMessage || log.summary}>
                      {log.errorMessage ? (
                        <span className="text-rose-700 font-medium">{log.errorMessage}</span>
                      ) : (
                        log.summary
                      )}
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      {log.status === 'Failed' ? (
                        <button
                          type="button"
                          disabled={retryingLogId === log.id}
                          onClick={() => handleRetryLog(log.id)}
                          className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold text-[11px] rounded inline-flex items-center gap-1"
                        >
                          <RotateCcw className={`w-3 h-3 ${retryingLogId === log.id ? 'animate-spin' : ''}`} />
                          <span>{retryingLogId === log.id ? 'Retrying...' : 'Retry'}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
