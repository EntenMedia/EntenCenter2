import React from 'react';
import { AlertTriangle, RotateCcw, RefreshCw } from 'lucide-react';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  fallbackDescription?: string;
  resetLabel?: string;
  compact?: boolean;
  onReset?: () => void;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: null,
    };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message ? String(error.message) : null,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('EntenCenter ErrorBoundary caught error:', error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: null });
    this.props.onReset?.();
  };

  private handleReload = () => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.props.fallbackTitle ?? 'Etwas ist schiefgelaufen';
    const description =
      this.props.fallbackDescription ??
      'Die Ansicht konnte aufgrund eines unerwarteten Fehlers nicht vollständig geladen werden.';
    const resetLabel = this.props.resetLabel ?? 'Erneut versuchen';

    return (
      <div
        role="alert"
        className={`${
          this.props.compact
            ? 'fixed inset-0 z-[120] bg-[#0B0E14]/95 backdrop-blur-md'
            : 'min-h-screen bg-[#0B0E14]'
        } text-slate-100 flex items-center justify-center p-4 sm:p-6`}
      >
        <div className="w-full max-w-md rounded-2xl bg-[#121722] border border-slate-700/90 shadow-2xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="font-display text-base font-bold text-white">{title}</h2>
              <p className="text-xs text-slate-300 leading-relaxed">{description}</p>
            </div>
          </div>

          {this.state.errorMessage && (
            <p className="text-[11px] font-mono text-amber-300/90 bg-[#0B0E14] border border-slate-800 rounded-lg px-3 py-2 break-words">
              {this.state.errorMessage}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{resetLabel}</span>
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
              <span>App neu laden</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
