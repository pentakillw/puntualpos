import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { clearOrgCaches, ensureSyncExecutorsRegistered } from '../lib/supabaseSync';
import { onNetworkReconnect } from '../lib/syncEngine';
import { verifySuperAdminRole } from '../lib/superAdminApi';

const LEGACY_CACHE_KEYS = [
  'puntualpos_inventory_v1',
  'puntualpos_business_v2',
  'puntualpos_preferences_v1',
  'puntualpos_setup_tasks_v1',
];

function clearLegacyAndTenantCaches(orgId?: string | null) {
  try {
    for (const k of LEGACY_CACHE_KEYS) {
      localStorage.removeItem(k);
    }
    if (orgId) {
      localStorage.removeItem(`puntualpos_inventory_v1_${orgId}`);
      localStorage.removeItem(`puntualpos_business_v2_${orgId}`);
      localStorage.removeItem(`puntualpos_preferences_v1_${orgId}`);
      localStorage.removeItem(`puntualpos_setup_tasks_${orgId}`);
    }
  } catch {
    // ignore storage errors
  }
}

export interface DbProfile {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  avatar_url?: string | null;
  is_super_admin: boolean;
}

export interface DbOrganization {
  id: string;
  name: string;
  slug: string;
  email: string;
  phone: string;
  logo_url?: string | null;
  show_puntual_brand: boolean;
  active_industry: string;
  plan: string;
  trial_ends_at: string;
  devices_config?: Record<string, unknown>;
  clip_config?: Record<string, unknown>;
  tickets_config?: Record<string, unknown>;
  sales_config?: Record<string, unknown>;
  quotes_config?: Record<string, unknown>;
  product_prefs?: Record<string, unknown>;
  customer_prefs?: Record<string, unknown>;
  recharges_config?: Record<string, unknown>;
  banking_prefs?: Record<string, unknown>;
  whatsapp_config?: Record<string, unknown>;
  catalog_config?: Record<string, unknown>;
  wallet_config?: Record<string, unknown>;
  bank_transfer_info?: Record<string, unknown>;
  cash_security_config?: Record<string, unknown>;
  email_notifications?: unknown[];
  setup_tasks?: Record<string, boolean>;
}

export interface DbOrgMembership {
  id: string;
  organization_id: string;
  user_id: string;
  role: 'propietario' | 'administrador' | 'limitado';
  permissions: string[];
  is_seller: boolean;
  assigned_branch_ids: string[];
  assigned_register_ids: string[];
  active: boolean;
  pin_hash?: string | null;
  is_pin_master?: boolean;
  max_discount_percent?: number | null;
  pin_failed_attempts?: number;
  pin_locked_until?: string | null;
}

export type CloudSyncStatus = 'offline' | 'connecting' | 'synced' | 'error';

export interface DbTenantSubscriptionSummary {
  plan: string;
  status: 'trialing' | 'active' | 'past_due' | 'suspended' | 'cancelled' | string;
  billing_cycle?: string;
  amount_mxn?: number;
  current_period_end?: string | null;
}

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: DbProfile | null;
  organization: DbOrganization | null;
  membership: DbOrgMembership | null;
  memberships: DbOrgMembership[];
  subscription: DbTenantSubscriptionSummary | null;
  organizationId: string | null;
  isAuthenticated: boolean;
  isPasswordRecovery: boolean;
  isSuperAdmin: boolean;
  superAdminChecked: boolean;
  syncStatus: CloudSyncStatus;
  signInWithPassword: (email: string, password: string) => Promise<{ error: string | null }>;
  signUpWithPassword: (params: {
    email: string;
    password: string;
    businessName: string;
    firstName?: string;
  }) => Promise<{ error: string | null; needsEmailConfirmation?: boolean }>;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  resetPassword: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
  switchOrganization: (orgId: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshAccount: () => Promise<void>;
  patchLocalOrganization: (patch: Partial<DbOrganization>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<DbProfile | null>(null);
  const [organization, setOrganization] = useState<DbOrganization | null>(null);
  const [membership, setMembership] = useState<DbOrgMembership | null>(null);
  const [memberships, setMemberships] = useState<DbOrgMembership[]>([]);
  const [subscription, setSubscription] = useState<DbTenantSubscriptionSummary | null>(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(false);
  const [superAdminChecked, setSuperAdminChecked] = useState<boolean>(!isSupabaseConfigured);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>(
    isSupabaseConfigured ? 'connecting' : 'offline'
  );
  const loadedUserIdRef = useRef<string | null>(null);

  const loadAccountContext = useCallback(async (userId: string) => {
    if (!supabase) return;
    setSyncStatus('connecting');
    setSuperAdminChecked(false);
    try {
      const [{ data: prof }, { data: mems }, adminCheck] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
        supabase
          .from('organization_members')
          .select('*')
          .eq('user_id', userId)
          .eq('active', true)
          .order('created_at', { ascending: true }),
        verifySuperAdminRole(),
      ]);

      const typedProf = (prof as DbProfile | null) ?? null;
      const typedMems = (mems as DbOrgMembership[] | null) ?? [];
      const preferredOrgId = sessionStorage.getItem('puntual_active_org_id');
      const typedMem =
        (preferredOrgId ? typedMems.find((m) => m.organization_id === preferredOrgId) : null) ??
        typedMems[0] ??
        null;
      const verifiedSuperAdmin = adminCheck.isSuperAdmin === true;

      setProfile(typedProf);
      setMemberships(typedMems);
      setMembership(typedMem);
      setIsSuperAdmin(verifiedSuperAdmin);
      setSuperAdminChecked(true);

      let resolvedOrgId: string | null = null;
      if (typedMem?.organization_id) {
        const { data: org } = await supabase
          .from('organizations')
          .select('*')
          .eq('id', typedMem.organization_id)
          .maybeSingle();
        setOrganization((org as DbOrganization | null) ?? null);
        resolvedOrgId = org?.id ?? null;
        if (org?.id) sessionStorage.setItem('puntual_active_org_id', org.id);
        if (org?.name) sessionStorage.setItem('puntual_business_name', org.name);
      } else if (verifiedSuperAdmin) {
        const { data: org } = await supabase
          .from('organizations')
          .select('*')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        setOrganization((org as DbOrganization | null) ?? null);
        resolvedOrgId = org?.id ?? null;
        if (org?.id) sessionStorage.setItem('puntual_active_org_id', org.id);
      } else {
        setOrganization(null);
        sessionStorage.removeItem('puntual_active_org_id');
      }

      if (resolvedOrgId) {
        const { data: sub } = await supabase
          .from('tenant_subscriptions')
          .select('plan, status, billing_cycle, amount_mxn, current_period_end')
          .eq('tenant_id', resolvedOrgId)
          .maybeSingle();
        setSubscription((sub as DbTenantSubscriptionSummary | null) ?? null);
      } else {
        setSubscription(null);
      }

      if (typedProf) {
        sessionStorage.setItem('puntual_user_email', typedProf.email);
        sessionStorage.setItem(
          'puntual_user_name',
          `${typedProf.first_name} ${typedProf.last_name}`.trim() || typedProf.email
        );
      }

      loadedUserIdRef.current = userId;
      clearLegacyAndTenantCaches(null);
      setSyncStatus('synced');
    } catch {
      setIsSuperAdmin(false);
      setSuperAdminChecked(true);
      setSyncStatus('error');
    }
  }, []);

  useEffect(() => {
    ensureSyncExecutorsRegistered();
    if (!supabase) {
      setLoading(false);
      setSyncStatus('offline');
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      if (data.session?.user) {
        await loadAccountContext(data.session.user.id);
      } else {
        loadedUserIdRef.current = null;
        setIsSuperAdmin(false);
        setSuperAdminChecked(true);
        setSyncStatus('offline');
      }
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession ?? null);
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      const nextUid = nextSession?.user?.id ?? null;
      if (nextUid) {
        // Evitar recargar y parpadear en TOKEN_REFRESHED o re-foco de pestaña para el mismo usuario
        if (event === 'TOKEN_REFRESHED' || loadedUserIdRef.current === nextUid) {
          return;
        }
        void loadAccountContext(nextUid);
      } else {
        loadedUserIdRef.current = null;
        setIsPasswordRecovery(false);
        setProfile(null);
        setMembership(null);
        setMemberships([]);
        setSubscription(null);
        setOrganization(null);
        setIsSuperAdmin(false);
        setSuperAdminChecked(true);
        setSyncStatus('offline');
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadAccountContext]);

  // Realtime de organización (configuraciones en vivo) y revocación inmediata de membresía
  useEffect(() => {
    if (!supabase || !session?.user?.id || !organization?.id) return;
    const uid = session.user.id;
    const orgId = organization.id;

    let channelHadDisconnect = false;
    const channel = supabase
      .channel(`auth-org-${orgId}-${uid}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'organizations', filter: `id=eq.${orgId}` },
        (payload) => {
          if (payload.new) {
            setOrganization(payload.new as DbOrganization);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'organization_members', filter: `user_id=eq.${uid}` },
        (payload) => {
          const row = payload.new as DbOrgMembership | undefined;
          if (payload.eventType === 'DELETE' || (row && row.organization_id === orgId && row.active === false)) {
            void signOut();
          } else if (row && row.organization_id === orgId) {
            setMembership(row);
          }
        }
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          channelHadDisconnect = true;
        } else if (status === 'SUBSCRIBED' && channelHadDisconnect) {
          channelHadDisconnect = false;
          void loadAccountContext(uid);
        }
      });

    const unsubReconnect = onNetworkReconnect(() => {
      void loadAccountContext(uid);
    });

    return () => {
      unsubReconnect();
      void supabase?.removeChannel(channel);
    };
  }, [session?.user?.id, organization?.id, loadAccountContext]);

  // Vincular organización activa y refresh automático de JWT en el motor de sincronización
  useEffect(() => {
    void import('../lib/syncEngine').then(({ setActiveSyncOrganization, setSyncAuthRefreshHandler }) => {
      setActiveSyncOrganization(organization?.id ?? null);
      setSyncAuthRefreshHandler(async () => {
        if (!supabase) return false;
        const { data, error } = await supabase.auth.refreshSession();
        return !error && Boolean(data.session);
      });
    });
  }, [organization?.id]);

  const signInWithPassword: AuthContextValue['signInWithPassword'] = async (email, password) => {
    if (!supabase) return { error: 'Supabase no está configurado en .env.local.' };
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { error: error.message };
    if (data.user) {
      await loadAccountContext(data.user.id);
    }
    return { error: null };
  };

  const signUpWithPassword: AuthContextValue['signUpWithPassword'] = async ({
    email,
    password,
    businessName,
    firstName,
  }) => {
    if (!supabase) return { error: 'Supabase no está configurado en .env.local.' };
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          business_name: businessName.trim(),
          first_name: firstName?.trim() || undefined,
        },
        emailRedirectTo: `${window.location.origin}/app`,
      },
    });
    if (error) return { error: error.message };
    if (data.session?.user) {
      await loadAccountContext(data.session.user.id);
      return { error: null, needsEmailConfirmation: false };
    }
    return { error: null, needsEmailConfirmation: true };
  };

  const signInWithGoogle: AuthContextValue['signInWithGoogle'] = async () => {
    if (!supabase) return { error: 'Supabase no está configurado en .env.local.' };
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/app`,
      },
    });
    return { error: error ? error.message : null };
  };

  const resetPassword: AuthContextValue['resetPassword'] = async (email) => {
    if (!supabase) return { error: 'Supabase no está configurado en .env.local.' };
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/login`,
    });
    return { error: error ? error.message : null };
  };

  const updatePassword: AuthContextValue['updatePassword'] = async (newPassword) => {
    if (!supabase) return { error: 'Supabase no está configurado en .env.local.' };
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { error: error.message };
    setIsPasswordRecovery(false);
    return { error: null };
  };

  const switchOrganization: AuthContextValue['switchOrganization'] = async (targetOrgId) => {
    if (!session?.user?.id) return;
    sessionStorage.setItem('puntual_active_org_id', targetOrgId);
    await loadAccountContext(session.user.id);
  };

  const signOut = async () => {
    const prevOrgId = organization?.id ?? membership?.organization_id ?? null;
    try {
      const { getPendingOutboxCount } = await import('../lib/syncEngine');
      const pending = getPendingOutboxCount(prevOrgId);
      if (pending > 0 && typeof window !== 'undefined') {
        const proceed = window.confirm(
          `Tienes ${pending} operación(es) offline pendientes por sincronizar (ventas o cambios). Si cierras sesión ahora se perderán. ¿Deseas cerrar sesión de todos modos?`
        );
        if (!proceed) return;
      }
    } catch {
      // ignore
    }
    loadedUserIdRef.current = null;
    clearOrgCaches();
    clearLegacyAndTenantCaches(prevOrgId);
    // Limpiar claves residuales de cajas, bloqueos PIN, borradores POS y portal en PCs compartidas
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (
          k &&
          (k.startsWith('puntualpos_bound_reg_') ||
            k.startsWith('puntualpos_pin_lock_') ||
            k.startsWith('puntual_portal_creds_v1_') ||
            k.startsWith('puntualpos_draft_') ||
            k.startsWith('puntualpos_setup_tasks_') ||
            k === 'puntualpos_outbox_fallback')
        ) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore
    }
    try {
      const { clearSyncStorageForTenant } = await import('../lib/syncEngine');
      await clearSyncStorageForTenant();
    } catch {
      // ignore
    }
    sessionStorage.removeItem('puntual_user_email');
    sessionStorage.removeItem('puntual_user_name');
    sessionStorage.removeItem('puntual_business_name');
    sessionStorage.removeItem('puntual_active_org_id');
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setProfile(null);
    setMembership(null);
    setOrganization(null);
    setIsSuperAdmin(false);
    setSuperAdminChecked(true);
    setSyncStatus('offline');
  };

  const refreshAccount = async () => {
    if (session?.user) {
      await loadAccountContext(session.user.id);
    }
  };

  const patchLocalOrganization = useCallback((patch: Partial<DbOrganization>) => {
    setOrganization((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        configured: isSupabaseConfigured,
        loading,
        session,
        user: session?.user ?? null,
        profile,
        organization,
        membership,
        memberships,
        subscription,
        organizationId: organization?.id ?? membership?.organization_id ?? null,
        isAuthenticated: Boolean(session?.user),
        isPasswordRecovery,
        isSuperAdmin,
        superAdminChecked,
        syncStatus,
        signInWithPassword,
        signUpWithPassword,
        signInWithGoogle,
        resetPassword,
        updatePassword,
        switchOrganization,
        signOut,
        refreshAccount,
        patchLocalOrganization,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
