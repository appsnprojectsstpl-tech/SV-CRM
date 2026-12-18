import React from 'react';
import { AlertTriangle, ExternalLink, RefreshCw } from 'lucide-react';
import { FIREBASE_CONSOLE_UPGRADE_URL, isQuotaExceededError } from '../../firebase/firebase';

interface State {
  hasError: boolean;
  errorMessage: string;
  parsedInfo: {
    error?: string;
    operationType?: string;
    path?: string | null;
  } | null;
}

export class FirebaseErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '', parsedInfo: null };
  }

  static getDerivedStateFromError(error: Error): State {
    let parsedInfo: State['parsedInfo'] = null;
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed === 'object' && 'operationType' in parsed) {
        parsedInfo = parsed;
      }
    } catch {
      // Plain error message
    }
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
      parsedInfo,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('SV CRM ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const rawMsg = this.state.parsedInfo?.error || this.state.errorMessage;
    const quotaHit = isQuotaExceededError(rawMsg);

    return (
      <div className="min-h-screen bg-[#F3F4F6] flex items-center justify-center p-6 font-sans">
        <div className="max-w-lg w-full bg-white border border-[#D8DDE6] rounded-lg shadow-sm p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {quotaHit ? 'Firestore Daily Quota Exceeded' : 'Firestore Operation Error'}
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                {quotaHit
                  ? 'Your Firestore free-tier daily quota has been reached. Quota resets at midnight Pacific.'
                  : rawMsg}
              </p>
            </div>
          </div>

          {this.state.parsedInfo && (
            <div className="bg-slate-50 border border-slate-200 rounded p-3 text-[11px] font-mono text-slate-700 space-y-1">
              <div>Operation: {this.state.parsedInfo.operationType}</div>
              <div>Path: {this.state.parsedInfo.path || '(none)'}</div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '', parsedInfo: null })}
              className="px-4 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white text-xs font-bold rounded flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Workspace</span>
            </button>
            {quotaHit && (
              <a
                href={FIREBASE_CONSOLE_UPGRADE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold rounded flex items-center gap-1.5"
              >
                <span>Open Firestore Quota Console</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }
}
