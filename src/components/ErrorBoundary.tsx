import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed?.error) {
        readable = `Cloud sync error (${parsed.operationType ?? 'operation'}): ${parsed.error}`;
      }
    } catch {
      // Plain error string
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error) {
    console.error('[Vibex ErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--vb-bg)] p-6 text-[var(--vb-text)]">
          <div className="w-full max-w-md rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-6 shadow-2xl">
            <div className="flex items-center gap-2.5 text-[var(--vb-danger-text)]">
              <AlertTriangle className="h-5 w-5" />
              <h1 className="font-display text-base font-bold">Vibex Recovery Guard</h1>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[var(--vb-muted)]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
              }}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--vb-accent)] px-4 py-2 text-xs font-semibold text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Resume Vibex</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
