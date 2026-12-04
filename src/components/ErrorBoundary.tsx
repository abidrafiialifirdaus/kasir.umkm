import React from 'react';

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
    return {
      hasError: true,
      message: error?.message || 'Terjadi gangguan saat memuat data aplikasi.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('App ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-surface-container-low/70 flex justify-center">
          <div className="w-full max-w-[430px] min-h-screen bg-surface text-on-surface flex flex-col items-center justify-center p-6 text-center shadow-[0_0_40px_rgba(17,28,45,0.08)]">
            <div className="w-16 h-16 rounded-2xl bg-error-container text-error flex items-center justify-center mb-4">
              <span className="material-symbols-outlined text-[32px]">error</span>
            </div>
            <h1 className="text-lg font-bold text-on-surface">Terjadi Gangguan Aplikasi</h1>
            <p className="text-xs text-on-surface-variant mt-2 mb-5 max-w-xs break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 h-11 rounded-xl bg-primary text-on-primary text-sm font-bold shadow-sm hover:bg-primary-container transition-colors"
            >
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
