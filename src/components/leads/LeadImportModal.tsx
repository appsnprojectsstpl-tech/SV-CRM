/**
 * SV CRM - Lead Import Wizard Modal
 * Features: File Upload Simulation, Column Mapping, Duplicate Detection Preview & Error Report.
 */

import React, { useState } from 'react';
import { Upload, X, Check, AlertTriangle, FileSpreadsheet, ArrowRight } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';

interface LeadImportModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

export const LeadImportModal: React.FC<LeadImportModalProps> = ({ onClose, onSuccess }) => {
  const { currentUser, showToast } = useCRM();

  const [step, setStep] = useState<'upload' | 'mapping' | 'preview' | 'complete'>('upload');

  // Simulated CSV parsed rows
  const [csvHeaders] = useState(['Full Name', 'Mobile Phone', 'Email', 'City Name', 'Course Interested', 'Source']);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({
    'Full Name': 'FirstName',
    'Mobile Phone': 'Phone',
    'Email': 'Email',
    'City Name': 'City',
    'Course Interested': 'CourseName__c',
    'Source': 'Channel_Source__c'
  });

  const [sampleRows] = useState([
    { 'Full Name': 'Vijay Mallya', 'Mobile Phone': '+91 98200 99112', 'Email': 'vijay.m@gmail.com', 'City Name': 'Bengaluru', 'Course Interested': 'PG Program in Data Analytics & AI', 'Source': 'Website' },
    { 'Full Name': 'Shraddha Kapoor', 'Mobile Phone': '+91 98210 55443', 'Email': 'rohan.kapoor@gmail.com', 'City Name': 'Mumbai', 'Course Interested': 'Digital Marketing Growth Masterclass', 'Source': 'Facebook' }, // Duplicate Phone/Email demo!
    { 'Full Name': 'Ankit Saxena', 'Mobile Phone': '+91 98110 33445', 'Email': 'ankit.saxena@yahoo.com', 'City Name': 'Delhi NCR', 'Course Interested': 'Full Stack Web Development & Cloud', 'Source': 'Google Ads' },
  ]);

  const duplicatesCount = 1; // Shraddha Kapoor overlaps with Rohan Kapoor's phone in seed data

  const handleStartImport = () => {
    let importedCount = 0;
    sampleRows.forEach(row => {
      repository.createRecord('Lead', {
        FirstName: row['Full Name'].split(' ')[0],
        LastName: row['Full Name'].split(' ')[1] || 'Lead',
        Company: 'Individual Learner',
        Phone: row['Mobile Phone'],
        Email: row['Email'],
        City: row['City Name'],
        CourseName__c: row['Course Interested'],
        Channel_Source__c: row['Source'],
        Status: 'New Enquiry',
        Rating: 'Warm',
        OwnerId: currentUser.id,
        OwnerName: currentUser.name,
        Qualification__c: 'B.Tech / B.E',
        Years_of_Experience__c: 1,
        Preferred_Mode__c: 'Online',
        WhatsApp_Opt_In__c: true,
        Email_Opt_In__c: true,
        Description: 'Bulk imported via Lead CSV Import Wizard.'
      }, currentUser);
      importedCount++;
    });

    showToast('Import Complete', `Successfully imported ${importedCount} leads with ${duplicatesCount} duplicate flagged.`, 'success');
    onSuccess();
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-200">
        <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-[#00A38C]">
            <FileSpreadsheet className="w-5 h-5" />
            <span className="text-white">Lead CSV Import Wizard</span>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* STEP PROGRESS BARS */}
        <div className="bg-slate-50 border-b border-slate-200 p-3 flex items-center justify-around text-xs font-semibold">
          <span className={step === 'upload' ? 'text-[#1E5BC6] font-bold' : 'text-slate-400'}>1. Upload CSV</span>
          <ArrowRight className="w-3 h-3 text-slate-300" />
          <span className={step === 'mapping' ? 'text-[#1E5BC6] font-bold' : 'text-slate-400'}>2. Column Mapping</span>
          <ArrowRight className="w-3 h-3 text-slate-300" />
          <span className={step === 'preview' ? 'text-[#1E5BC6] font-bold' : 'text-slate-400'}>3. Dedupe & Import</span>
        </div>

        <div className="p-6">
          {step === 'upload' && (
            <div className="space-y-4 text-center py-6 border-2 border-dashed border-slate-300 rounded-lg bg-slate-50">
              <Upload className="w-12 h-12 text-[#1E5BC6] mx-auto" />
              <div>
                <p className="text-sm font-bold text-slate-800">Drag & Drop Lead CSV File Here</p>
                <p className="text-xs text-slate-500 mt-1">Supports .csv, .xlsx files up to 10MB</p>
              </div>
              <button
                onClick={() => setStep('mapping')}
                className="px-4 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white text-xs font-bold rounded shadow-xs"
              >
                Use Sample Leads CSV (Demo)
              </button>
            </div>
          )}

          {step === 'mapping' && (
            <div className="space-y-4">
              <h3 className="text-xs font-bold uppercase text-slate-700 tracking-wider">
                Map CSV Columns to SV CRM Lead Fields
              </h3>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded max-h-60 overflow-y-auto">
                {csvHeaders.map((header) => (
                  <div key={header} className="p-3 flex items-center justify-between text-xs bg-white">
                    <span className="font-semibold text-slate-800 w-1/3">{header}</span>
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                    <select
                      value={columnMapping[header]}
                      onChange={(e) => setColumnMapping({ ...columnMapping, [header]: e.target.value })}
                      className="p-1.5 bg-slate-50 border border-slate-300 rounded text-xs w-1/2"
                    >
                      <option value="FirstName">First Name</option>
                      <option value="LastName">Last Name</option>
                      <option value="Phone">Mobile Phone (+91)</option>
                      <option value="Email">Email Address</option>
                      <option value="City">City</option>
                      <option value="CourseName__c">Course Interested</option>
                      <option value="Channel_Source__c">Channel Source</option>
                    </select>
                  </div>
                ))}
              </div>
              <div className="flex justify-between pt-2">
                <button onClick={() => setStep('upload')} className="px-3 py-1.5 border border-slate-300 text-xs font-semibold rounded">Back</button>
                <button onClick={() => setStep('preview')} className="px-4 py-1.5 bg-[#1E5BC6] text-white text-xs font-semibold rounded">Next: Preview & Dedupe</button>
              </div>
            </div>
          )}

          {step === 'preview' && (
            <div className="space-y-4">
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-md flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Duplicate Detection Alert ({duplicatesCount} Duplicate Found)</p>
                  <p className="mt-0.5">1 lead matched existing phone number (+91 98210 55443). Select merge policy below.</p>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <label className="block font-semibold text-slate-700">Duplicate Action Policy</label>
                <select className="w-full p-2 bg-slate-50 border border-slate-300 rounded">
                  <option value="merge">Merge & update existing lead activity log</option>
                  <option value="skip">Skip duplicates and import new leads only</option>
                  <option value="create">Force create duplicate record</option>
                </select>
              </div>

              <div className="border border-slate-200 rounded p-3 bg-slate-50 text-xs">
                <p className="font-bold text-slate-800">Import Summary</p>
                <p className="text-slate-600 mt-1">3 total leads processed · 2 new leads ready to insert · 1 duplicate candidate.</p>
              </div>

              <div className="flex justify-between pt-2">
                <button onClick={() => setStep('mapping')} className="px-3 py-1.5 border border-slate-300 text-xs font-semibold rounded">Back</button>
                <button onClick={handleStartImport} className="px-4 py-1.5 bg-[#1E5BC6] text-white text-xs font-bold rounded shadow-xs">
                  Confirm & Import Leads
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
