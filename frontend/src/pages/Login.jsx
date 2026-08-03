import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Scissors, Eye, EyeOff, Languages, Sun, Moon, AlertCircle } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { errorMessage } from '../api/client.js';
import { Spinner } from '../components/ui.jsx';

const DEMO_ACCOUNTS = [
  { role: 'SUPER_ADMIN', email: 'owner@barber.local', password: 'Owner@1234' },
  { role: 'BRANCH_MANAGER', email: 'manager.helwan@barber.local', password: 'Pass@1234' },
  { role: 'RECEPTIONIST', email: 'reception.helwan@barber.local', password: 'Pass@1234' },
  { role: 'BARBER', email: 'mostafa@barber.local', password: 'Pass@1234' },
];

export default function Login() {
  const { login } = useAuth();
  const { t, lang, toggleLang } = useI18n();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(params.get('expired') ? t('errors.sessionExpired') : '');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(errorMessage(err, t('auth.invalidCredentials')));
    } finally {
      setLoading(false);
    }
  };

  const useDemo = (account) => {
    setEmail(account.email);
    setPassword(account.password);
    setError('');
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-ink-50 dark:bg-ink-950">
      {/* ---------- brand panel (desktop) ---------- */}
      <div className="hidden lg:flex lg:w-[45%] bg-ink-950 relative overflow-hidden flex-col justify-between p-12">
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, #C9A227 0, #C9A227 2px, transparent 2px, transparent 14px)',
          }}
        />
        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-gold-500 grid place-items-center">
              <Scissors size={26} className="text-ink-950" />
            </div>
            <div>
              <p className="text-white font-extrabold text-lg leading-tight">{t('app.name')}</p>
              <p className="text-ink-400 text-xs">{t('app.tagline')}</p>
            </div>
          </div>
        </div>

        <div className="relative">
          <h2 className="text-4xl font-extrabold text-white leading-tight">
            {t('auth.loginTitle')}
          </h2>
          <p className="text-ink-300 mt-3 max-w-sm">{t('auth.loginSubtitle')}</p>

          <div className="mt-10 grid grid-cols-2 gap-3 max-w-sm">
            {[
              { k: 'nav.branches', v: '∞' },
              { k: 'nav.reports', v: 'PDF · XLSX' },
              { k: 'nav.staff', v: 'RBAC' },
              { k: 'settings.language', v: 'AR · EN' },
            ].map((item) => (
              <div key={item.k} className="rounded-xl border border-ink-800 bg-ink-900/60 px-4 py-3">
                <p className="text-gold-400 font-bold text-sm">{item.v}</p>
                <p className="text-ink-400 text-xs mt-0.5">{t(item.k)}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-ink-500 text-xs">© {new Date().getFullYear()} {t('app.name')}</p>
      </div>

      {/* ---------- form panel ---------- */}
      <div className="flex-1 flex flex-col">
        <div className="flex justify-end gap-1 p-4">
          <button onClick={toggleLang} className="btn-ghost !p-2 rounded-lg gap-1.5">
            <Languages size={18} />
            <span className="text-xs font-bold">{lang === 'ar' ? 'EN' : 'ع'}</span>
          </button>
          <button onClick={toggleTheme} className="btn-ghost !p-2 rounded-lg">
            {isDark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center px-5 pb-10">
          <div className="w-full max-w-md">
            <div className="lg:hidden flex items-center gap-3 mb-8">
              <div className="w-11 h-11 rounded-xl bg-gold-500 grid place-items-center">
                <Scissors size={22} className="text-ink-950" />
              </div>
              <div>
                <p className="font-extrabold leading-tight">{t('app.name')}</p>
                <p className="text-xs text-ink-500">{t('app.tagline')}</p>
              </div>
            </div>

            <h1 className="text-2xl font-extrabold">{t('auth.loginTitle')}</h1>
            <p className="text-sm text-ink-500 dark:text-ink-400 mt-1 mb-6">
              {t('auth.loginSubtitle')}
            </p>

            {error && (
              <div className="mb-4 flex items-start gap-2 rounded-lg bg-red-50 dark:bg-red-500/10
                              border border-red-200 dark:border-red-500/20 px-3.5 py-3">
                <AlertCircle size={17} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
              </div>
            )}

            <form onSubmit={submit} className="space-y-4">
              <div>
                <label className="label" htmlFor="email">{t('common.email')}</label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@barber.local"
                  dir="ltr"
                />
              </div>

              <div>
                <label className="label" htmlFor="password">{t('common.password')}</label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    className="input pe-11"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute inset-y-0 end-0 px-3 text-ink-400 hover:text-ink-600 dark:hover:text-ink-200"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <button type="submit" className="btn-primary w-full !py-3" disabled={loading}>
                {loading && <Spinner />}
                {loading ? t('auth.signingIn') : t('auth.signIn')}
              </button>
            </form>

            <div className="mt-5 flex flex-col gap-2 text-center text-sm">
              <p className="text-ink-500 dark:text-ink-400 text-xs">
                {t('auth.forgotPassword')} {t('auth.forgotHint')}
              </p>
              <p className="text-ink-600 dark:text-ink-300">
                {t('auth.applyLink')}{' '}
                <Link to="/apply" className="text-gold-600 dark:text-gold-400 font-semibold hover:underline">
                  {t('auth.applyNow')}
                </Link>
              </p>
            </div>

            {/* ---------- demo shortcuts ---------- */}
            <div className="mt-8 pt-6 border-t border-ink-200 dark:border-ink-800">
              <p className="text-xs font-bold uppercase tracking-wide text-ink-500 mb-3">
                {t('auth.demoAccounts')}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.email}
                    type="button"
                    onClick={() => useDemo(account)}
                    className="text-start rounded-lg border border-ink-200 dark:border-ink-800
                               px-3 py-2 hover:border-gold-500 hover:bg-gold-50
                               dark:hover:bg-gold-500/5 transition-colors"
                  >
                    <p className="text-xs font-bold">{t(`roles.${account.role}`)}</p>
                    <p className="text-[10px] text-ink-500 truncate" dir="ltr">{account.email}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
