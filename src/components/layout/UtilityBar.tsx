/**
 * SV CRM - Bottom Utility Bar
 * Quick access to Recent Items, Quick Notepad, and Log a Call dialog.
 */

import React, { useState } from 'react';
import { Clock, Edit3, PhoneCall, ChevronUp, ChevronDown, X, Save, Check, Bot } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';

interface UtilityBarProps {
  onNavigate: (tab: string, recordId?: string) => void;
  isAssistantOpen?: boolean;
  onToggleAssistant?: () => void;
}

export const UtilityBar: React.FC<UtilityBarProps> = ({
  onNavigate,
  isAssistantOpen = false,
  onToggleAssistant,
}) => {
  const { currentUser, capabilities, showToast, refreshData } = useCRM();

  const [activePanel, setActivePanel] = useState<'recent' | 'notes' | 'call' | null>(null);
  const [quickNote, setQuickNote] = useState<string>(() => {
    return localStorage.getItem('sv_crm_quick_note') || 'Key follow-up note for today: Call Rohan Kapoor regarding Data Analytics weekend batch fees.';
  });
  const [savedNoteSuccess, setSavedNoteSuccess] = useState(false);

  // Call Log State
  const [callSubject, setCallSubject] = useState('');
  const [callLeadId, setCallLeadId] = useState('');
  const [callOutcome, setCallOutcome] = useState('Interested');
  const [callNotes, setCallNotes] = useState('');

  const canViewLeads = capabilities.canReadObject('Lead');
  const canCreateTask = capabilities.canCreateObject('Task');
  const leads = canViewLeads ? repository.getLeads() : [];

  const handleSaveNote = () => {
    localStorage.setItem('sv_crm_quick_note', quickNote);
    setSavedNoteSuccess(true);
    setTimeout(() => setSavedNoteSuccess(false), 2000);
    showToast('Quick Note Saved', 'Your scratchpad notes have been updated.', 'info');
  };

  const handleLogCallSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!callSubject || !callLeadId) {
      showToast('Validation Error', 'Please choose a lead and provide a call subject.', 'error');
      return;
    }

    const lead = repository.getRecordById('Lead', callLeadId);
    const leadName = lead ? (lead.Name || `${lead.FirstName} ${lead.LastName}`) : 'Lead';

    repository.createRecord('Task', {
      Subject: `Call Log: ${callSubject}`,
      TaskSubtype: 'Call',
      Activity_Channel__c: 'Call',
      ActivityDate: new Date().toISOString().substring(0, 10),
      Status: 'Completed',
      Priority: 'Normal',
      Related_Object_Type__c: 'Lead',
      Related_Record_Id__c: callLeadId,
      Related_Record_Name__c: leadName,
      WhoId: callLeadId,
      WhoName: leadName,
      OwnerId: currentUser.id,
      OwnerName: currentUser.name,
      CallDisposition: callOutcome,
      Description: callNotes,
    }, currentUser);

    showToast('Call Logged Successfully', `Logged call activity for ${leadName}.`, 'success');
    setCallSubject('');
    setCallNotes('');
    setActivePanel(null);
    refreshData();
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-30 pointer-events-none">
      {/* POPUP PANELS */}
      <div className="max-w-4xl mx-auto px-4 pointer-events-auto">
        {/* RECENT ITEMS PANEL */}
        {activePanel === 'recent' && (
          <div className="bg-white border border-slate-300 rounded-t-lg shadow-2xl p-4 max-h-72 overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 mb-3">
              <div className="flex items-center gap-2 font-bold text-slate-800 text-xs uppercase tracking-wider">
                <Clock className="w-4 h-4 text-[#1E5BC6]" />
                <span>Recent Items</span>
              </div>
              <button onClick={() => setActivePanel(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {leads.slice(0, 6).map(l => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => { onNavigate('Leads', l.id); setActivePanel(null); }}
                  className="p-2 bg-slate-50 hover:bg-[#1E5BC6]/10 rounded border border-slate-200 cursor-pointer transition-colors text-left w-full"
                >
                  <p className="text-xs font-bold text-slate-900 truncate">{l.Name || `${l.FirstName} ${l.LastName}`}</p>
                  <p className="text-[11px] text-slate-500 truncate">{l.CourseName__c} · {l.Status}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* QUICK NOTEPAD PANEL */}
        {activePanel === 'notes' && (
          <div className="bg-white border border-slate-300 rounded-t-lg shadow-2xl p-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 mb-3">
              <div className="flex items-center gap-2 font-bold text-slate-800 text-xs uppercase tracking-wider">
                <Edit3 className="w-4 h-4 text-emerald-600" />
                <span>Quick Scratchpad Notes</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSaveNote}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded flex items-center gap-1 shadow-xs"
                >
                  {savedNoteSuccess ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{savedNoteSuccess ? 'Saved' : 'Save'}</span>
                </button>
                <button onClick={() => setActivePanel(null)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <textarea
              value={quickNote}
              onChange={e => setQuickNote(e.target.value)}
              placeholder="Jot down quick thoughts, follow-up reminders, or phone numbers here..."
              className="w-full h-32 p-3 text-xs bg-slate-50 border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
            />
          </div>
        )}

        {/* CALL LOG QUICK ACTION PANEL */}
        {activePanel === 'call' && (
          <div className="bg-white border border-slate-300 rounded-t-lg shadow-2xl p-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 mb-3">
              <div className="flex items-center gap-2 font-bold text-slate-800 text-xs uppercase tracking-wider">
                <PhoneCall className="w-4 h-4 text-amber-600" />
                <span>Quick Log a Call</span>
              </div>
              <button onClick={() => setActivePanel(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleLogCallSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Select Lead / Contact *</label>
                  <select
                    value={callLeadId}
                    onChange={e => setCallLeadId(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                    required
                  >
                    <option value="">-- Choose Candidate --</option>
                    {leads.map(l => (
                      <option key={l.id} value={l.id}>{l.Name || `${l.FirstName} ${l.LastName}`} ({l.Phone})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Call Subject *</label>
                  <input
                    type="text"
                    placeholder="e.g. Fee structure & counselling follow-up"
                    value={callSubject}
                    onChange={e => setCallSubject(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Outcome</label>
                  <select
                    value={callOutcome}
                    onChange={e => setCallOutcome(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                  >
                    <option value="Interested">Interested - Scheduling Counselling</option>
                    <option value="Busy - Call Back">Busy - Call Back Later</option>
                    <option value="Left Voice Message">Left Voice Message / WhatsApp</option>
                    <option value="Wrong Number / Invalid">Wrong Number / Invalid</option>
                    <option value="Not Interested">Not Interested</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Call Notes</label>
                  <input
                    type="text"
                    placeholder="Brief summary of discussion..."
                    value={callNotes}
                    onChange={e => setCallNotes(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded focus:ring-2 focus:ring-[#1E5BC6]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 font-semibold rounded hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#1E5BC6] text-white font-semibold rounded hover:bg-[#1849a3] shadow-xs"
                >
                  Save Call Log
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* BOTTOM BAR CONTROLS */}
      <div className="bg-[#0B2545] text-white h-9 px-3 sm:px-4 flex items-center justify-between gap-2 border-t border-[#1E3A5F] shadow-lg pointer-events-auto">
        <div className="flex items-center gap-1 min-w-0">
          {canViewLeads && (
            <button
              onClick={() => setActivePanel(activePanel === 'recent' ? null : 'recent')}
              className={`px-2.5 sm:px-3 py-1 text-xs font-medium rounded flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activePanel === 'recent' ? 'bg-[#1E5BC6] text-white font-bold' : 'hover:bg-white/10 text-slate-300'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-[#00A38C] shrink-0" />
              <span>Recent Items</span>
              {activePanel === 'recent' ? <ChevronDown className="w-3 h-3 shrink-0" /> : <ChevronUp className="w-3 h-3 shrink-0" />}
            </button>
          )}

          <button
            onClick={() => setActivePanel(activePanel === 'notes' ? null : 'notes')}
            className={`px-2.5 sm:px-3 py-1 text-xs font-medium rounded flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              activePanel === 'notes' ? 'bg-[#1E5BC6] text-white font-bold' : 'hover:bg-white/10 text-slate-300'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Notepad</span>
            {activePanel === 'notes' ? <ChevronDown className="w-3 h-3 shrink-0" /> : <ChevronUp className="w-3 h-3 shrink-0" />}
          </button>

          {canCreateTask && canViewLeads && (
            <button
              onClick={() => setActivePanel(activePanel === 'call' ? null : 'call')}
              className={`px-2.5 sm:px-3 py-1 text-xs font-medium rounded flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activePanel === 'call' ? 'bg-[#1E5BC6] text-white font-bold' : 'hover:bg-white/10 text-slate-300'
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Log a Call</span>
              {activePanel === 'call' ? <ChevronDown className="w-3 h-3 shrink-0" /> : <ChevronUp className="w-3 h-3 shrink-0" />}
            </button>
          )}

          {onToggleAssistant && (
            <button
              type="button"
              onClick={() => {
                setActivePanel(null);
                onToggleAssistant();
              }}
              data-testid="utility-ai-copilot-btn"
              className={`px-2.5 sm:px-3 py-1 text-xs font-medium rounded flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isAssistantOpen ? 'bg-[#00A38C] text-white font-bold' : 'hover:bg-white/10 text-slate-200'
              }`}
            >
              <Bot className="w-3.5 h-3.5 text-[#00A38C] shrink-0" />
              <span>AI Copilot</span>
              {isAssistantOpen ? <ChevronDown className="w-3 h-3 shrink-0" /> : <ChevronUp className="w-3 h-3 shrink-0" />}
            </button>
          )}
        </div>

        <div className="hidden sm:flex text-[11px] text-slate-400 items-center gap-3 whitespace-nowrap shrink-0">
          <span>IST (GMT+5:30)</span>
          <span className="text-[#00A38C] font-semibold">● System Ready</span>
        </div>
      </div>
    </div>
  );
};
