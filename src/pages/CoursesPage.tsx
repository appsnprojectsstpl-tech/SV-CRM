/**
 * SV CRM - Courses & Batches Management Page
 */

import React, { useState } from 'react';
import { BookOpen, Plus, CheckCircle2, Clock, Calendar, Check, X, Lock, FileSpreadsheet } from 'lucide-react';
import { useCRM } from '../context/CRMContext';
import { repository } from '../data/dataLayer';
import { formatINR } from '../utils/formatters';
import { exportObjectRecordsToExcel } from '../utils/excelExport';

interface CoursesPageProps {
  onOpenCourse?: (courseId: string) => void;
}

export const CoursesPage: React.FC<CoursesPageProps> = ({ onOpenCourse }) => {
  const { currentUser, capabilities, showToast, refreshData } = useCRM();
  const canCreate = capabilities.canCreateObject('Course');
  const isReadOnly = capabilities.isObjectReadOnly('Course');

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [courseName, setCourseName] = useState('');
  const [courseCategory, setCourseCategory] = useState<'Finance & Accounts' | 'HR Management' | 'Data Analytics' | 'Digital Marketing' | 'Software & Tech' | 'Leadership'>('Data Analytics');
  const [courseDuration, setCourseDuration] = useState(16);
  const [courseMode, setCourseMode] = useState<'Online' | 'Classroom' | 'Hybrid'>('Online');
  const [courseFee, setCourseFee] = useState(150000);
  const [courseDesc, setCourseDesc] = useState('');

  const courses = repository.getCourses();

  const handleAddCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) {
      showToast('Read-Only Access', `${currentUser.UserRoleName} has read-only access to Courses & Batches.`, 'warning');
      return;
    }
    if (!courseName.trim()) {
      showToast('Validation Error', 'Course Name is required.', 'error');
      return;
    }

    repository.createRecord('Course', {
      Name: courseName,
      Category__c: courseCategory,
      Duration_Weeks__c: courseDuration,
      Training_Mode__c: courseMode,
      Course_Fee__c: courseFee,
      Is_Active__c: true,
      Description__c: courseDesc
    }, currentUser);

    showToast('Course Created', `Added new course ${courseName}.`, 'success');
    setCourseName('');
    setCourseDesc('');
    setIsAddModalOpen(false);
    refreshData();
  };

  return (
    <div className="p-4 space-y-4 max-w-7xl mx-auto">
      {/* HEADER */}
      <div className="bg-white p-4 rounded-lg border border-[#D8DDE6] shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#1E5BC6] text-white flex items-center justify-center font-bold text-xl shadow-md">
            C
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 leading-tight">Courses & Training Program Catalog</h1>
            <p className="text-xs text-slate-500">Manage educational programs, fees (INR), modes, and duration.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const filename = exportObjectRecordsToExcel(
                'Courses',
                courses,
                [
                  { key: 'Name', label: 'Course Name' },
                  { key: 'Category__c', label: 'Category' },
                  { key: 'Training_Mode__c', label: 'Training Mode' },
                  { key: 'Course_Fee__c', label: 'Course Fee (INR)' },
                  { key: 'Duration_Weeks__c', label: 'Duration (Weeks)' },
                  { key: 'Is_Active__c', label: 'Active' },
                  { key: 'Description__c', label: 'Description' },
                ],
                'SV_CRM_Courses'
              );
              showToast('Courses Exported', `Downloaded ${filename} (${courses.length} courses).`, 'success');
            }}
            className="px-3 py-2 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-xs rounded flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Export Excel (.xlsx)</span>
          </button>

          {canCreate ? (
            <button
              onClick={() => setIsAddModalOpen(true)}
              className="px-4 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold text-xs rounded flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Add New Course</span>
            </button>
          ) : isReadOnly ? (
            <div className="px-3 py-1.5 bg-amber-50 border border-amber-200 text-amber-800 rounded text-xs font-semibold flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              <span>Read-Only Catalog ({currentUser.UserRoleName})</span>
            </div>
          ) : null}
        </div>
      </div>

      {/* COURSES CARDS GRID */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {courses.map(crs => (
          <div
            key={crs.id}
            onClick={() => onOpenCourse?.(crs.id)}
            className="bg-white p-5 rounded-lg border border-[#D8DDE6] shadow-xs hover:border-[#1E5BC6] hover:shadow-sm cursor-pointer transition-all space-y-3 group"
          >
            <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
              <span className="text-[#1E5BC6] font-semibold">{crs.Category__c}</span>
              <span className="text-emerald-700 font-semibold">{crs.Training_Mode__c}</span>
            </div>

            <h3 className="font-bold text-slate-900 group-hover:text-[#1E5BC6] text-sm transition-colors">
              {crs.Name}
            </h3>
            <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">{crs.Description__c}</p>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">Course Fee</span>
                <span className="font-mono tabular-nums font-extrabold text-slate-900 text-sm">{formatINR(crs.Course_Fee__c)}</span>
              </div>
              <div className="text-right">
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">Duration</span>
                <span className="font-semibold text-slate-800">{crs.Duration_Weeks__c} Weeks</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ADD COURSE MODAL */}
      {isAddModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-lg shadow-2xl max-w-md w-full p-4 border border-slate-200">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900">Add New Training Course</h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddCourse} className="py-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Course Name *</label>
                <input
                  type="text"
                  value={courseName}
                  onChange={e => setCourseName(e.target.value)}
                  placeholder="e.g. Master's in Data Science & AI"
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={courseCategory}
                    onChange={e => setCourseCategory(e.target.value as any)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded"
                  >
                    <option value="Data Analytics">Data Analytics</option>
                    <option value="Finance & Accounts">Finance & Accounts</option>
                    <option value="Digital Marketing">Digital Marketing</option>
                    <option value="HR Management">HR Management</option>
                    <option value="Software & Tech">Software & Tech</option>
                    <option value="Leadership">Leadership</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Training Mode</label>
                  <select
                    value={courseMode}
                    onChange={e => setCourseMode(e.target.value as any)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded"
                  >
                    <option value="Online">Online</option>
                    <option value="Classroom">Classroom</option>
                    <option value="Hybrid">Hybrid</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fee (INR) *</label>
                  <input
                    type="number"
                    value={courseFee}
                    onChange={e => setCourseFee(Number(e.target.value))}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Duration (Weeks)</label>
                  <input
                    type="number"
                    value={courseDuration}
                    onChange={e => setCourseDuration(Number(e.target.value))}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  value={courseDesc}
                  onChange={e => setCourseDesc(e.target.value)}
                  rows={3}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-3.5 py-1.5 border border-slate-300 text-slate-700 font-semibold rounded"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#1E5BC6] text-white font-bold rounded shadow-xs"
                >
                  Create Course
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
