import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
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
import { AuthProvider, useAuth } from './data/authStore';
import { InventoryProvider } from './data/inventoryStore';
import { BusinessProvider } from './data/businessStore';
import { PreferencesProvider, usePreferences } from './data/preferencesStore';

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
