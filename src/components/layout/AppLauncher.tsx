/**
 * SV CRM - App Launcher Modal Component
 * 3x3 Grid App Switcher for Sales, Marketing, Referrals, Administration.
 */

import React from 'react';
import { X, TrendingUp, Megaphone, Share2, Shield, ArrowRight } from 'lucide-react';
import { CRMAppMode } from '../../types/crm';
import { useCRM } from '../../context/CRMContext';

interface AppLauncherProps {
  onClose: () => void;
  onSelectApp: (app: CRMAppMode) => void;
}

export const AppLauncher: React.FC<AppLauncherProps> = ({ onClose, onSelectApp }) => {
  const { capabilities } = useCRM();
  const allApps: { name: CRMAppMode; description: string; icon: any; color: string; bg: string }[] = [
    {
      name: 'Sales',
      description: 'Leads, Counselling, Opportunities, Accounts, Contacts & Pipeline Kanban',
      icon: TrendingUp,
      color: 'text-[#1E5BC6]',
      bg: 'bg-[#1E5BC6]/10',
    },
    {
      name: 'Marketing',
      description: 'Campaigns, Channel Lead Automation, WhatsApp Inbox & Web-to-Lead Forms',
      icon: Megaphone,
      color: 'text-pink-600',
      bg: 'bg-pink-500/10',
    },
    {
      name: 'Referrals',
      description: 'Referrer Onboarding, Unique Links, Attribution, Rewards & Payout Workflows',
      icon: Share2,
      color: 'text-[#00A38C]',
      bg: 'bg-[#00A38C]/10',
    },
    {
      name: 'Administration',
      description: capabilities.canAccessSetup
        ? 'Users, Roles & Profiles, Custom Fields, Layout Editor, Picklists & Audit Logs'
        : 'User Management, Role Assignment, Password Governance, Reports & Courses',
      icon: Shield,
      color: 'text-purple-600',
      bg: 'bg-purple-500/10',
    },
  ];
  const apps = allApps.filter(app => capabilities.allowedAppModes.includes(app.name));

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-200">
        <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-base">
            <div className="w-6 h-6 rounded bg-[#00A38C] text-white flex items-center justify-center font-extrabold text-xs">
              SV
            </div>
            <span>SV CRM App Launcher</span>
          </div>
          <button onClick={onClose} aria-label="Close App Launcher" className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          <p className="text-xs font-semibold uppercase text-slate-400 tracking-wider mb-4">
            Select Workplace App
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {apps.map((app) => {
              const Icon = app.icon;
              return (
                <button
                  key={app.name}
                  type="button"
                  onClick={() => onSelectApp(app.name)}
                  className="p-4 rounded-lg border border-slate-200 hover:border-[#1E5BC6] hover:shadow-md cursor-pointer transition-all bg-white hover:bg-slate-50 group flex items-start gap-4 text-left w-full"
                >
                  <div className={`p-3 rounded-lg ${app.bg} ${app.color} shrink-0`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-slate-900 group-hover:text-[#1E5BC6] text-base transition-colors">
                        {app.name} App
                      </h3>
                      <ArrowRight className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">{app.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 text-center">
          SV Professionals Enterprise CRM · Powered by Metadata Engine
        </div>
      </div>
    </div>
  );
};

export default AppLauncher;
