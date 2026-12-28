/**
 * SV CRM - Main Application Architecture & Router
 * Gates all CRM workspace views behind in-app Email & Password authentication backed by Cloud Firestore.
 */

import React, { useEffect, useState } from 'react';
import { Lock, Loader2 } from 'lucide-react';
import { CRMProvider, useCRM } from './context/CRMContext';
import { repository } from './data/dataLayer';
import { GlobalHeader } from './components/layout/GlobalHeader';
import { AppNav } from './components/layout/AppNav';
import { UtilityBar } from './components/layout/UtilityBar';
import { ToastContainer } from './components/layout/ToastContainer';
import { QuickCreateModal } from './components/common/QuickCreateModal';
import { AuthPortal } from './components/auth/AuthPortal';
import { ChangePasswordModal } from './components/auth/ChangePasswordModal';

// Pages
import { HomePage } from './pages/HomePage';
import { GenericObjectPage } from './pages/GenericObjectPage';
import { RecordPage } from './pages/RecordPage';
import { CoursesPage } from './pages/CoursesPage';
import { WhatsAppInbox } from './components/whatsapp/WhatsAppInbox';
import { ReportViewer } from './components/reports/ReportViewer';
import { DashboardGrid } from './components/reports/DashboardGrid';
import { SetupTree } from './components/setup/SetupTree';
import { UserManagementPanel } from './components/setup/UserManagementPanel';
import { AllocationQueuesSLAPage } from './components/queues/AllocationQueuesSLAPage';
import { FirestoreSchemaExplorer } from './components/firebase/FirestoreSchemaExplorer';
import { FirebaseErrorBoundary } from './components/common/FirebaseErrorBoundary';
import { DiscountApprovalsPage } from './pages/DiscountApprovalsPage';
import { AssistantDrawer } from './components/assistant/AssistantDrawer';
import { AssistantWorkspacePage } from './components/assistant/AssistantWorkspacePage';

const TAB_TO_OBJECT_KEY: Record<string, string> = {
  Leads: 'Lead',
  Contacts: 'Contact',
  Accounts: 'Account',
  Opportunities: 'Opportunity',
  Campaigns: 'Campaign',
  Referrals: 'Referrer',
  Tasks: 'Task',
  Courses: 'Course',
};

const OBJECT_TO_TAB_KEY: Record<string, string> = {
  Lead: 'Leads',
  Contact: 'Contacts',
  Account: 'Accounts',
  Opportunity: 'Opportunities',
  Campaign: 'Campaigns',
  Referrer: 'Referrals',
  Task: 'Tasks',
  Course: 'Courses',
};

const MainShell: React.FC = () => {
  const {
    authStatus,
    authErrorMessage,
    clearAuthError,
    signInWithEmail,
    setupFirstRunSuperAdmin,
    sendPasswordReset,
    activeTab,
    setActiveTab,
    capabilities,
    currentUser,
    showToast,
    refreshData,
  } = useCRM();

  // Navigation State: tab name + optional selected record ID
  const [currentRecordInfo, setCurrentRecordInfo] = useState<{ objectType: string; id: string } | null>(null);

  // Quick Create & Self-Service Password Modals
  const [quickCreateObjectType, setQuickCreateObjectType] = useState<string | null>(null);
  const [isChangePasswordModalOpen, setIsChangePasswordModalOpen] = useState(false);
  const [isAssistantDrawerOpen, setIsAssistantDrawerOpen] = useState(false);

  useEffect(() => {
    if (activeTab === 'Assistant') {
      setIsAssistantDrawerOpen(false);
    }
  }, [activeTab]);

  // Clear or redirect unauthorized view whenever role/user changes
  useEffect(() => {
    if (authStatus !== 'authenticated') return;
    if (activeTab !== 'Home' && activeTab !== 'Assistant' && !capabilities.canViewModule(activeTab)) {
      setCurrentRecordInfo(null);
      setActiveTab('Home');
      return;
    }
    if (currentRecordInfo && !capabilities.canReadObject(currentRecordInfo.objectType)) {
      setCurrentRecordInfo(null);
      setActiveTab('Home');
    }
  }, [authStatus, currentUser.id, capabilities, activeTab, currentRecordInfo, setActiveTab]);

  if (authStatus === 'checking' || authStatus === 'hydrating') {
    return (
      <div className="min-h-screen bg-[#0B2545] flex flex-col items-center justify-center p-6 text-white font-sans">
        <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-[#1E5BC6] to-[#00A38C] flex items-center justify-center font-bold text-xl shadow-lg border border-white/20 mb-4">
          SV
        </div>
        <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
          <Loader2 className="w-4 h-4 animate-spin text-[#00A38C]" />
          <span>
            {authStatus === 'checking'
              ? 'Verifying SV CRM session...'
              : 'Loading your institute workspace from Cloud Firestore...'}
          </span>
        </div>
        <p className="text-xs text-slate-400 mt-2">SV Professionals Training Institute CRM</p>
        <ToastContainer />
      </div>
    );
  }

  if (authStatus === 'unauthenticated') {
    return (
      <>
        <AuthPortal
          externalError={authErrorMessage}
          onClearExternalError={clearAuthError}
          onSignIn={signInWithEmail}
          onFirstRunAdminSetup={setupFirstRunSuperAdmin}
          onSendPasswordReset={sendPasswordReset}
        />
        <ToastContainer />
      </>
    );
  }

  const isAuthorizedForTab = (tabKey: string) =>
    tabKey === 'Home' || tabKey === 'Assistant' || capabilities.canViewModule(tabKey);

  const handleNavigate = (tabKey: string, recordId?: string) => {
    if (!isAuthorizedForTab(tabKey)) {
      showToast(
        'Access Restricted',
        `Your role (${currentUser.UserRoleName || currentUser.role}) cannot access ${tabKey}.`,
        'warning'
      );
      setCurrentRecordInfo(null);
      setActiveTab('Home');
      return;
    }
    setActiveTab(tabKey);
    if (recordId) {
      const objType = TAB_TO_OBJECT_KEY[tabKey] || (tabKey.endsWith('s') ? tabKey.slice(0, -1) : tabKey);
      setCurrentRecordInfo({ objectType: objType, id: recordId });
    } else {
      setCurrentRecordInfo(null);
    }
  };

  const handleSelectTabFromNav = (tabKey: string) => {
    if (!isAuthorizedForTab(tabKey)) {
      showToast(
        'Access Restricted',
        `Your role (${currentUser.UserRoleName || currentUser.role}) cannot access ${tabKey}.`,
        'warning'
      );
      return;
    }
    setActiveTab(tabKey);
    setCurrentRecordInfo(null);
  };

  const handleNavigateToRecord = (objectType: string, recordId: string) => {
    const tabKey = OBJECT_TO_TAB_KEY[objectType] || objectType + 's';
    if (!capabilities.canReadObject(objectType) || !isAuthorizedForTab(tabKey)) {
      showToast('Access Restricted', `Your role does not have view access to ${objectType} records.`, 'warning');
      return;
    }
    setActiveTab(tabKey);
    setCurrentRecordInfo({ objectType, id: recordId });
  };

  const _changePwdOpen = Boolean(isChangePasswordModalOpen);
  void _changePwdOpen;

  return (
    <div className="min-h-screen bg-[#F3F4F6] flex flex-col font-sans text-slate-900 pb-12 overflow-x-clip selection:bg-[#1E5BC6]/20 selection:text-[#1E5BC6]">
      {/* GLOBAL HEADER */}
      <GlobalHeader
        onOpenQuickCreate={(objType) => setQuickCreateObjectType(objType)}
        onNavigate={handleNavigate}
        onOpenChangePassword={() => setIsChangePasswordModalOpen(true)}
      />

      {/* APP NAVIGATION TABS */}
      <AppNav
        activeTab={activeTab}
        onSelectTab={handleSelectTabFromNav}
        onSelectRecord={handleNavigate}
      />

      {/* FLOATING TOAST NOTIFICATIONS */}
      <ToastContainer />

      {/* MAIN VIEWPORT */}
      <main className="flex-1 min-w-0 pb-8">
        {!isAuthorizedForTab(activeTab) ? (
          <div className="max-w-lg mx-auto mt-14 bg-white border border-slate-200 rounded-lg p-6 text-center shadow-xs space-y-3">
            <div className="w-11 h-11 rounded-full bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-slate-900">Access Restricted</h2>
            <p className="text-xs text-slate-600">
              Your current role (<span className="font-semibold">{currentUser.UserRoleName || currentUser.role}</span>) does not have permission to open <span className="font-semibold">{activeTab}</span>.
            </p>
            <button
              type="button"
              onClick={() => handleNavigate('Home')}
              className="px-4 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white text-xs font-bold rounded"
            >
              Return to Home
            </button>
          </div>
        ) : currentRecordInfo ? (
          /* RECORD PAGE VIEW */
          <RecordPage
            objectType={currentRecordInfo.objectType}
            recordId={currentRecordInfo.id}
            onNavigate={handleNavigate}
            onOpenQuickCreate={(objType) => setQuickCreateObjectType(objType)}
          />
        ) : (
          /* TAB ROUTING VIEWS */
          <>
            {activeTab === 'Home' && (
              <HomePage
                onNavigate={handleNavigate}
                onOpenQuickCreate={(objType) => setQuickCreateObjectType(objType)}
              />
            )}

            {(activeTab === 'Leads' ||
              activeTab === 'Contacts' ||
              activeTab === 'Accounts' ||
              activeTab === 'Opportunities' ||
              activeTab === 'Campaigns' ||
              activeTab === 'Referrals' ||
              activeTab === 'Tasks') && (
              <GenericObjectPage
                objectKey={TAB_TO_OBJECT_KEY[activeTab] || activeTab}
                onNavigateToRecord={handleNavigateToRecord}
                onOpenQuickCreate={(objType) => setQuickCreateObjectType(objType)}
              />
            )}

            {activeTab === 'Approvals' && (
              <DiscountApprovalsPage
                onOpenLead={(leadId) => handleNavigate('Leads', leadId)}
                onOpenSetup={() => handleNavigate('Setup')}
              />
            )}

            {activeTab === 'Messages' && <WhatsAppInbox />}

            {activeTab === 'Reports' && <ReportViewer />}

            {activeTab === 'Dashboards' && <DashboardGrid onNavigate={handleNavigate} />}

            {activeTab === 'Courses' && (
              <CoursesPage onOpenCourse={(courseId) => handleNavigateToRecord('Course', courseId)} />
            )}

            {activeTab === 'Queues' && <AllocationQueuesSLAPage />}

            {activeTab === 'Users' && (
              <UserManagementPanel
                standalone
                onOpenSetup={() => handleNavigate('Setup')}
              />
            )}

            {activeTab === 'Firestore' && <FirestoreSchemaExplorer />}

            {activeTab === 'Setup' && <SetupTree />}

            {activeTab === 'Assistant' && <AssistantWorkspacePage onNavigate={handleNavigate} />}
          </>
        )}
      </main>

      {/* FLOATING AI COPILOT DRAWER */}
      <AssistantDrawer
        isOpen={isAssistantDrawerOpen}
        onClose={() => setIsAssistantDrawerOpen(false)}
        onOpenFullWorkspace={() => handleNavigate('Assistant')}
        onOpenRecord={(objectType, recordId) => handleNavigateToRecord(objectType, recordId)}
      />

      {/* BOTTOM UTILITY BAR */}
      <UtilityBar
        onNavigate={handleNavigate}
        isAssistantOpen={isAssistantDrawerOpen}
        onToggleAssistant={() => setIsAssistantDrawerOpen(prev => !prev)}
      />

      {/* QUICK CREATE MODAL */}
      {quickCreateObjectType && (
        <QuickCreateModal
          objectType={quickCreateObjectType}
          onClose={() => setQuickCreateObjectType(null)}
          onSuccess={(newRecordId) => {
            handleNavigateToRecord(quickCreateObjectType, newRecordId);
          }}
        />
      )}

      {/* SELF-SERVICE PASSWORD CHANGE MODAL */}
      {isChangePasswordModalOpen && (
        <ChangePasswordModal
          user={currentUser}
          forced={false}
          onClose={() => setIsChangePasswordModalOpen(false)}
          onSuccess={() => {
            repository.completeOwnPasswordReset(currentUser.id);
            setIsChangePasswordModalOpen(false);
            showToast(
              'Password Updated',
              'Your account password has been securely updated.',
              'success'
            );
            refreshData();
          }}
        />
      )}
    </div>
  );
};

export default function App() {
  return (
    <FirebaseErrorBoundary>
      <CRMProvider>
        <MainShell />
      </CRMProvider>
    </FirebaseErrorBoundary>
  );
}
