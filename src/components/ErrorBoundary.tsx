import { Component, type ErrorInfo, type ReactNode } from 'react';
import { resetWorkspaceData } from '../lib/storage';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public override state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ReconAuditor AI uncaught error:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetAndReload = () => {
    resetWorkspaceData();
    window.location.hash = '';
    window.location.reload();
  };

  public override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-light-background text-light-on-background flex items-center justify-center p-gutter-xl">
        <div className="max-w-lg w-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-gutter-lg">
          <div className="flex items-center gap-gutter-sm">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-sm bg-status-danger-container text-on-status-danger-container">
              <span
                className="material-symbols-outlined text-title-lg"
                aria-hidden="true"
              >
                error
              </span>
            </span>
            <h1 className="font-headline text-headline-md text-light-on-surface">
              Something went wrong
            </h1>
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            ReconAuditor AI encountered an unexpected client-side error. Your
            browser-stored API key has not been touched. Choosing{' '}
            <strong className="font-medium text-light-on-surface">
              Reset Local Data
            </strong>{' '}
            will permanently remove all saved audits, custom resolutions, and
            activity logs from this browser.
          </p>
          <pre className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-on-surface-variant overflow-x-auto">
            {this.state.message}
          </pre>
          <div className="flex flex-wrap items-center justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={this.handleResetAndReload}
              title="Permanently clears saved audits and activity logs from this browser"
              className="px-gutter-md py-gutter-sm rounded-sm bg-light-surface text-status-danger border border-light-outline-variant hover:bg-status-danger-container font-label text-label-lg"
            >
              Reset Local Data
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-gutter-lg py-gutter-sm rounded-sm bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-on-primary-container font-label text-label-lg"
            >
              Reload App
            </button>
          </div>
        </div>
      </div>
    );
  }
}
