import React, { Component, ReactNode } from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

interface ErrorBoundaryProps {
  fallback?: ReactNode;
  children?: ReactNode;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Log for debugging; in production this could be sent to a reporting endpoint
    console.error('ErrorBoundary caught:', error, info.componentStack);
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div className="min-h-screen w-full flex items-center justify-center bg-[#000033] p-8">
          <div className="w-full max-w-xl space-y-3 rounded border border-red-400/30 bg-black/40 p-6 text-red-200">
            <p className="font-bold">La interfaz falló al cargar.</p>
            <p className="text-sm">Puedes reintentar sin cerrar la aplicación.</p>
            {this.state.error && (
              <pre className="text-xs text-red-200 bg-black/40 p-2 rounded overflow-auto max-h-40">
                {this.state.error.message}
              </pre>
            )}
            <button
              onClick={this.handleRetry}
              className="px-3 py-1.5 rounded bg-red-500/20 border border-red-400/30 text-red-200 hover:bg-red-500/30 text-xs font-semibold cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;