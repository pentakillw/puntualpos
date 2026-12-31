import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { reportTenantError } from '../lib/superAdminApi';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Ocurrió un error inesperado en la interfaz.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[PuntualPOS] Error capturado por ErrorBoundary:', error, info.componentStack);
    try {
      const tenantId = sessionStorage.getItem('puntual_active_org_id');
      const userEmail = sessionStorage.getItem('puntual_user_email') || '';
      if (tenantId) {
        void reportTenantError({
          tenantId,
          userEmail,
          source: 'error_boundary',
          severity: 'high',
          route: window.location.pathname,
          errorMessage: error?.message || 'Error inesperado en interfaz',
          stackTrace: [error?.stack, info.componentStack].filter(Boolean).join('\n\n'),
        });
      }
    } catch {
      // ignore
    }
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  handleRecover = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl bg-white border border-carbon-200 shadow-2xl p-8 text-center space-y-4">
            <div className="h-14 w-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <h1 className="font-display text-lg font-extrabold text-carbon-950">
              Se recuperó un error inesperado
            </h1>
            <p className="text-xs text-carbon-600 leading-relaxed">
              Tus ventas, carritos abiertos y cola de sincronización están respaldados de forma segura en tu dispositivo.
            </p>
            <p className="text-[11px] font-mono bg-carbon-50 text-carbon-700 rounded-xl p-2.5 break-words">
              {this.state.message}
            </p>
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={this.handleRecover}
                className="flex-1 py-2.5 px-4 rounded-xl border border-carbon-200 text-xs font-bold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
              >
                Reintentar vista
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Recargar sistema
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
