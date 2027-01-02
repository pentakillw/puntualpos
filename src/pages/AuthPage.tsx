import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { usePreferences } from '../data/preferencesStore';
import { useAuth } from '../data/authStore';

interface AuthPageProps {
  initialMode: 'login' | 'register';
}

function translateAuthError(msg: string): string {
  const low = msg.toLowerCase();
  if (low.includes('invalid login credentials')) return 'Correo o contraseña incorrectos.';
  if (low.includes('email not confirmed')) return 'Confirma tu correo electrónico antes de iniciar sesión (revisa tu bandeja de entrada o carpeta de spam).';
  if (low.includes('user already registered')) return 'Este correo ya está registrado. Inicia sesión con tu contraseña.';
  if (low.includes('password should be at least')) return 'La contraseña debe tener al menos 6 caracteres.';
  return msg;
}

export default function AuthPage({ initialMode }: AuthPageProps) {
  const navigate = useNavigate();
  const { updateGeneral } = usePreferences();
  const {
    configured,
    isAuthenticated,
    isPasswordRecovery,
    signInWithPassword,
    signUpWithPassword,
    signInWithGoogle,
    resetPassword,
    updatePassword,
  } = useAuth();
  const isLogin = initialMode === 'login';

  const [step, setStep] = useState<'email' | 'password'>('email');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated && !isPasswordRecovery) {
      navigate('/app', { replace: true });
    }
  }, [isAuthenticated, isPasswordRecovery, navigate]);

  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 6) {
      setError('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setSubmitting(true);
    try {
      const { error: err } = await updatePassword(newPassword);
      if (err) {
        setError(translateAuthError(err));
        return;
      }
      setSubmittedMessage('¡Contraseña actualizada correctamente! Redirigiendo a tu panel…');
      setTimeout(() => navigate('/app', { replace: true }), 900);
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (target: 'login' | 'register') => {
    setError(null);
    setSubmittedMessage(null);
    setStep('email');
    navigate(target === 'login' ? '/login' : '/registro');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmittedMessage(null);

    if (!email.trim() || !email.includes('@')) {
      setError('Ingresa un correo electrónico válido.');
      return;
    }

    if (isLogin && step === 'email') {
      setStep('password');
      return;
    }

    if (!isLogin && !businessName.trim()) {
      setError('Ingresa el nombre de tu negocio.');
      return;
    }

    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    if (configured) {
      setSubmitting(true);
      try {
        if (isLogin) {
          const { error: err } = await signInWithPassword(email.trim(), password);
          if (err) {
            setError(translateAuthError(err));
            return;
          }
          navigate('/app');
          return;
        } else {
          const { error: err, needsEmailConfirmation } = await signUpWithPassword({
            email: email.trim(),
            password,
            businessName: businessName.trim(),
          });
          if (err) {
            setError(translateAuthError(err));
            return;
          }
          if (needsEmailConfirmation) {
            setSubmittedMessage(
              `¡Cuenta creada! Revisa ${email.trim()} para confirmar tu correo e ingresar a PuntualPOS.`
            );
            return;
          }
          navigate('/app');
          return;
        }
      } finally {
        setSubmitting(false);
      }
    }

    sessionStorage.setItem('puntual_user_email', email.trim());
    if (businessName.trim()) {
      sessionStorage.setItem('puntual_business_name', businessName.trim());
    }
    updateGeneral({
      email: email.trim(),
      ...(businessName.trim() ? { businessName: businessName.trim() } : {}),
    });
    navigate('/app');
  };

  const handleGoogleAuth = async () => {
    setError(null);
    if (configured) {
      setSubmitting(true);
      const { error: err } = await signInWithGoogle();
      setSubmitting(false);
      if (err) setError(translateAuthError(err));
      return;
    }
    sessionStorage.setItem('puntual_user_email', 'wezzertop@gmail.com');
    updateGeneral({ email: 'wezzertop@gmail.com' });
    navigate('/app');
  };

  const handleResetPassword = async () => {
    setError(null);
    setSubmittedMessage(null);
    if (!email.trim() || !email.includes('@')) {
      setError('Ingresa tu correo electrónico primero para enviarte el enlace de recuperación.');
      return;
    }
    if (configured) {
      setSubmitting(true);
      const { error: err } = await resetPassword(email.trim());
      setSubmitting(false);
      if (err) {
        setError(translateAuthError(err));
      } else {
        setSubmittedMessage(`Enviamos un enlace de recuperación a ${email.trim()}. Revisa tu correo.`);
      }
      return;
    }
    setSubmittedMessage('Conecta Supabase en .env.local para enviar correos reales de recuperación.');
  };

  return (
    <div className="min-h-screen bg-white puntual-auth-aurora flex flex-col justify-between relative overflow-hidden">
      {/* Top bar */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-zinc-950 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al inicio
        </Link>

        <div className="hidden sm:flex items-center gap-1.5 text-xs text-zinc-500">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          Acceso seguro cifrado SSL
        </div>
      </header>

      {/* Main Centered Auth Canvas */}
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-[420px]">
          {/* Brand icon + Heading */}
          <div className="text-center mb-8">
            <Link to="/" className="inline-flex justify-center mb-5">
              <BrandLogo size="lg" showText={false} />
            </Link>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-zinc-950 tracking-tight">
              {isLogin ? 'Ingresa a PuntualPOS' : 'Crea tu cuenta gratis'}
            </h1>
            <p className="mt-2 text-sm text-zinc-500">
              {isLogin
                ? 'Accede a tus cajas, inventario y facturación en la nube.'
                : 'Prueba 14 días gratis. Sin tarjeta de crédito ni plazos forzosos.'}
            </p>
          </div>

          {/* Auth Card */}
          <div className="bg-white/95 backdrop-blur-sm rounded-3xl border border-zinc-200/90 shadow-xl shadow-zinc-900/5 p-6 sm:p-8">
            {/* Google Sign-In Button */}
            <button
              type="button"
              onClick={handleGoogleAuth}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-sm font-semibold text-zinc-700 shadow-2xs transition-colors cursor-pointer"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              Continuar con Google
            </button>

            {/* Divider */}
            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-zinc-200" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white px-3 text-zinc-400 font-medium">
                  o continúa con tu correo
                </span>
              </div>
            </div>

            {/* Form */}
            {isPasswordRecovery ? (
            <form onSubmit={handleUpdatePassword} className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-extrabold text-carbon-950">Establecer nueva contraseña</h2>
                <p className="text-xs text-carbon-500 mt-1">
                  Ingresa tu nueva contraseña para recuperar el acceso a PuntualPOS.
                </p>
              </div>
              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}
              {submittedMessage && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{submittedMessage}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Nueva contraseña</label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-carbon-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-carbon-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Confirmar nueva contraseña</label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-carbon-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Repite tu contraseña"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-carbon-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    required
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-carbon-950 hover:bg-emerald-600 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Guardar nueva contraseña
              </button>
            </form>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
              {!isLogin && (
                <div>
                  <label
                    htmlFor="businessName"
                    className="block text-xs font-semibold text-zinc-700 mb-1.5"
                  >
                    Nombre de tu negocio
                  </label>
                  <div className="relative">
                    <Store className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="businessName"
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Ej. Cafetería Monte Azul"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-zinc-200 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 transition-all"
                    />
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="email" className="block text-xs font-semibold text-zinc-700">
                    Correo electrónico
                  </label>
                  {isLogin && step === 'password' && (
                    <button
                      type="button"
                      onClick={() => setStep('email')}
                      className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                    >
                      Cambiar correo
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Mail className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    disabled={isLogin && step === 'password'}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu@negocio.com"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-zinc-200 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 disabled:bg-zinc-50 disabled:text-zinc-500 transition-all"
                  />
                </div>
              </div>

              {(!isLogin || step === 'password') && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="password" className="block text-xs font-semibold text-zinc-700">
                      Contraseña
                    </label>
                    {isLogin && (
                      <button
                        type="button"
                        onClick={handleResetPassword}
                        disabled={submitting}
                        className="text-xs font-medium text-zinc-500 hover:text-emerald-700 cursor-pointer"
                      >
                        ¿Olvidaste tu contraseña?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={isLogin ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-zinc-200 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200/70 rounded-xl px-3.5 py-2.5">
                  {error}
                </p>
              )}

              {submittedMessage && (
                <div className="flex items-start gap-2.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-3">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{submittedMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-zinc-950 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold shadow-md shadow-zinc-950/15 transition-all cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Conectando…
                  </>
                ) : (
                  <>
                    {isLogin
                      ? step === 'email'
                        ? 'Continuar'
                        : 'Iniciar sesión'
                      : 'Crear cuenta gratis'}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          )}
          </div>

          {/* Bottom switch link */}
          <p className="mt-6 text-center text-sm text-zinc-600">
            {isLogin ? (
              <>
                ¿No tienes una cuenta?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                >
                  Regístrate gratis
                </button>
              </>
            ) : (
              <>
                ¿Ya tienes una cuenta?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                >
                  Inicia sesión
                </button>
              </>
            )}
          </p>
        </div>
      </main>

      {/* Footer */}
      <footer className="py-5 text-center text-xs text-zinc-400">
        © {new Date().getFullYear()} PuntualPOS · Hecho para negocios en crecimiento
      </footer>
    </div>
  );
}
