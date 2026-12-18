/**
 * SV CRM - Web-to-Lead Form Builder & Snippet Generator
 */

import React, { useState } from 'react';
import { Globe, X, Copy, Check, Eye, Code, Send } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';

interface WebToLeadModalProps {
  onClose: () => void;
}

export const WebToLeadModal: React.FC<WebToLeadModalProps> = ({ onClose }) => {
  const { currentUser, showToast, refreshData } = useCRM();

  const [selectedFields, setSelectedFields] = useState<string[]>([
    'FirstName', 'LastName', 'Phone', 'Email', 'City', 'CourseName__c', 'Qualification__c'
  ]);
  const [activeTab, setActiveTab] = useState<'builder' | 'preview' | 'code'>('preview');
  const [copied, setCopied] = useState(false);

  // Test form submission state
  const [formFirstName, setFormFirstName] = useState('');
  const [formLastName, setFormLastName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formCity, setFormCity] = useState('Mumbai');
  const [formCourse, setFormCourse] = useState('PG Program in Data Analytics & AI');

  const generatedHtml = `<form action="https://api.svprofessionals.in/webhooks/website" method="POST" class="sv-lead-form">
  <h3>Inquire Now - SV Professionals Training</h3>
  <input type="hidden" name="utm_source" value="website_embed" />
  
  <div className="form-group">
    <label>First Name *</label>
    <input type="text" name="firstName" required />
  </div>

  <div className="form-group">
    <label>Last Name *</label>
    <input type="text" name="lastName" required />
  </div>

  <div className="form-group">
    <label>Mobile Number (+91) *</label>
    <input type="tel" name="phone" pattern="[6-9][0-9]{9}" required />
  </div>

  <div className="form-group">
    <label>Email Address *</label>
    <input type="email" name="email" required />
  </div>

  <div className="form-group">
    <label>City *</label>
    <input type="text" name="city" required />
  </div>

  <div className="form-group">
    <label>Course Interested *</label>
    <select name="courseName">
      <option value="PG Program in Data Analytics & AI">PG Program in Data Analytics & AI</option>
      <option value="Advanced Financial Modeling & Valuation">Advanced Financial Modeling & Valuation</option>
      <option value="Digital Marketing Growth Masterclass">Digital Marketing Growth Masterclass</option>
    </select>
  </div>

  <button type="submit" class="sv-btn-primary">Submit Inquiry</button>
</form>`;

  const handleCopyCode = () => {
    navigator.clipboard.writeText(generatedHtml);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    showToast('HTML Snippet Copied', 'Paste this code snippet into any website HTML page.', 'success');
  };

  const handleTestSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    repository.simulateIncomingLead('Website Form', {
      FirstName: formFirstName || 'Simulated',
      LastName: formLastName || 'Web Lead',
      Phone: formPhone || '+91 98765 88990',
      Email: formEmail || 'web.lead@gmail.com',
      City: formCity,
      Course__c: 'crs-1',
      Qualification__c: 'B.Tech / B.E'
    }, currentUser);

    showToast('Hosted Form Test Submitted!', 'Incoming website lead captured, deduped & assigned.', 'success');
    refreshData();
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-200">
        <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-base">
            <Globe className="w-5 h-5 text-[#00A38C]" />
            <span>Web-to-Lead Form Generator & Snippet</span>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* TAB NAVIGATION */}
        <div className="bg-slate-50 border-b border-slate-200 px-4 pt-2 flex items-center gap-2 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('preview')}
            className={`px-3 py-2 border-b-2 flex items-center gap-1.5 ${
              activeTab === 'preview' ? 'border-[#1E5BC6] text-[#1E5BC6] font-bold' : 'border-transparent text-slate-600'
            }`}
          >
            <Eye className="w-4 h-4" />
            <span>Live Hosted Form Simulation</span>
          </button>
          <button
            onClick={() => setActiveTab('code')}
            className={`px-3 py-2 border-b-2 flex items-center gap-1.5 ${
              activeTab === 'code' ? 'border-[#1E5BC6] text-[#1E5BC6] font-bold' : 'border-transparent text-slate-600'
            }`}
          >
            <Code className="w-4 h-4" />
            <span>Embed HTML Code Snippet</span>
          </button>
        </div>

        <div className="p-6">
          {activeTab === 'preview' && (
            <form onSubmit={handleTestSubmit} className="space-y-3 text-xs bg-slate-50 p-4 rounded-lg border border-slate-200">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <h4 className="font-bold text-slate-800 text-sm">SV Professionals - Course Inquiry Form</h4>
                <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  Live Hosted Page
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">First Name *</label>
                  <input
                    type="text"
                    value={formFirstName}
                    onChange={e => setFormFirstName(e.target.value)}
                    placeholder="e.g. Ramesh"
                    className="w-full p-2 bg-white border border-slate-300 rounded"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Last Name *</label>
                  <input
                    type="text"
                    value={formLastName}
                    onChange={e => setFormLastName(e.target.value)}
                    placeholder="e.g. Kumar"
                    className="w-full p-2 bg-white border border-slate-300 rounded"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mobile Phone (+91) *</label>
                  <input
                    type="tel"
                    value={formPhone}
                    onChange={e => setFormPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full p-2 bg-white border border-slate-300 rounded"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email Address *</label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={e => setFormEmail(e.target.value)}
                    placeholder="ramesh@gmail.com"
                    className="w-full p-2 bg-white border border-slate-300 rounded"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">City *</label>
                  <input
                    type="text"
                    value={formCity}
                    onChange={e => setFormCity(e.target.value)}
                    className="w-full p-2 bg-white border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Course Interested *</label>
                  <select
                    value={formCourse}
                    onChange={e => setFormCourse(e.target.value)}
                    className="w-full p-2 bg-white border border-slate-300 rounded"
                  >
                    <option value="PG Program in Data Analytics & AI">PG Program in Data Analytics & AI</option>
                    <option value="Advanced Financial Modeling & Valuation">Advanced Financial Modeling & Valuation</option>
                    <option value="Digital Marketing Growth Masterclass">Digital Marketing Growth Masterclass</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 text-right">
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded shadow-xs flex items-center gap-1.5 ml-auto"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Test Submit Ingestion</span>
                </button>
              </div>
            </form>
          )}

          {activeTab === 'code' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-600">Copy & paste this embed HTML code into your landing page body:</p>
                <button
                  onClick={handleCopyCode}
                  className="px-3 py-1 bg-[#1E5BC6] text-white text-xs font-semibold rounded flex items-center gap-1"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied!' : 'Copy Code'}</span>
                </button>
              </div>

              <pre className="p-4 bg-slate-900 text-slate-100 rounded text-[11px] font-mono overflow-x-auto max-h-64 leading-relaxed">
                {generatedHtml}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
