import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { ScrollToTop } from './components/ScrollToTop';
import { ErrorBoundary } from './components/ErrorBoundary';
import LandingPage from './pages/LandingPage';
import ProductPage from './pages/ProductPage';
import IndustryPage from './pages/IndustryPage';
import PricingPage from './pages/PricingPage';
import PartnersPage from './pages/PartnersPage';
import AuthPage from './pages/AuthPage';
import DashboardAppPage from './pages/DashboardAppPage';
import PosPage from './pages/PosPage';
import ClientPortalPage from './pages/ClientPortalPage';
import PublicStorePage from './pages/PublicStorePage';
import SuperAdminPage from './pages/SuperAdminPage';
import { AuthProvider, useAuth } from './data/authStore';
import { InventoryProvider } from './data/inventoryStore';
import { BusinessProvider } from './data/businessStore';
import { PreferencesProvider, usePreferences } from './data/preferencesStore';
import { verifySuperAdminRole } from './lib/superAdminApi';

function ProtectedRoute({ children, requireBackoffice = false }: { children: ReactNode; requireBackoffice?: boolean }) {
  const { configured, loading, isAuthenticated } = useAuth();
  const { hasPermission, cashSecurity } = usePreferences();

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-3 text-carbon-600">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
        <p className="text-xs font-semibold">Cargando tu espacio de trabajo…</p>
      </div>
    );
  }

  if (configured && !isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // Modo Kiosco: si el usuario no tiene permiso para salir de caja al panel administrativo, mantenerlo en /app/pos
  if (
    requireBackoffice &&
    cashSecurity.kioskLockExitWithoutPermission &&
    !hasPermission('cajas.salir_pos') &&
    hasPermission('ventas.pos.vender')
  ) {
    const unlockedUntil = Number(sessionStorage.getItem('puntual_kiosk_exit_until') || '0');
    if (Date.now() > unlockedUntil) {
      return <Navigate to="/app/pos" replace />;
    }
  }

  return <>{children}</>;
}

function SuperAdminRoute({ children }: { children: ReactNode }) {
  const { configured, loading, isAuthenticated, isSuperAdmin, superAdminChecked } = useAuth();
  const [serverConfirmed, setServerConfirmed] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    if (!configured || !isAuthenticated) {
      setServerConfirmed(false);
      return;
    }
    setServerConfirmed(null);
    verifySuperAdminRole()
      .then((res) => {
        if (active) setServerConfirmed(res.isSuperAdmin === true);
      })
      .catch(() => {
        if (active) setServerConfirmed(false);
      });
    return () => {
      active = false;
    };
  }, [configured, isAuthenticated]);

  if (loading || !superAdminChecked || (isAuthenticated && serverConfirmed === null)) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-3 text-carbon-600">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
        <p className="text-xs font-semibold">Verificando permisos en el servidor…</p>
      </div>
    );
  }

  if (!configured || !isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!isSuperAdmin || serverConfirmed !== true) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6" data-testid="admin-access-denied">
        <div className="max-w-md w-full rounded-3xl bg-white border border-carbon-200 shadow-xl p-8 text-center space-y-4">
          <div className="h-12 w-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="font-display text-lg font-extrabold text-carbon-950">Acceso restringido</h1>
          <p className="text-xs text-carbon-600 leading-relaxed">
            Esta sección es exclusiva para administradores del sistema verificados en el servidor. Tu cuenta no cuenta con permisos de Super-Admin.
          </p>
          <Link
            to="/app"
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-carbon-950 hover:bg-emerald-600 text-white text-xs font-bold transition-colors"
          >
            Volver a mi panel
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PreferencesProvider>
          <InventoryProvider>
            <BusinessProvider>
              <ScrollToTop />
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/producto/:slug" element={<ProductPage />} />
                <Route path="/industrias/:slug" element={<IndustryPage />} />
                <Route path="/precios" element={<PricingPage />} />
                <Route path="/socios" element={<PartnersPage />} />
                <Route path="/login" element={<AuthPage initialMode="login" />} />
                <Route path="/registro" element={<AuthPage initialMode="register" />} />
                <Route
                  path="/app"
                  element={
                    <ProtectedRoute requireBackoffice>
                      <DashboardAppPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/app/pos"
                  element={
                    <ProtectedRoute>
                      <PosPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin"
                  element={
                    <SuperAdminRoute>
                      <SuperAdminPage />
                    </SuperAdminRoute>
                  }
                />
                <Route path="/super-admin" element={<Navigate to="/admin" replace />} />
                <Route path="/portal/venta/:saleId" element={<ClientPortalPage />} />
                <Route path="/portal/:customerId" element={<ClientPortalPage />} />
                <Route path="/tienda" element={<PublicStorePage />} />
                <Route path="/tienda/:slug" element={<PublicStorePage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BusinessProvider>
          </InventoryProvider>
        </PreferencesProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
