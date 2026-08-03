import { useState, useEffect } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import {
  Scissors, CheckCircle2, ShieldAlert, Eye, EyeOff,
  Languages, Sun, Moon, AlertCircle,
} from 'lucide-react';

import { api, errorMessage } from '../api/client.js';
import { useI18n } from '../i18n/index.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { Spinner } from '../components/ui.jsx';

export default function ResetPassword() {
  const { t, lang, toggleLang } = useI18n();
  const { isDark, toggleTheme } = useTheme();
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const token = params.get('token') ?? '';

  const [checking, setChecking] = useState(true);
  const [linkValid, setLinkValid] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState('');

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  // Validate the link before showing the form, so an expired one fails
  // immediately instead of after the user has typed a new password.
  useEffect(() => {
    if (!token) {
      setChecking(false);
      return;
    }
    api
      .get(`/auth/reset-password/${token}`)
      .then(({ data }) => {
        setLinkValid(data.valid);
        setMaskedEmail(data.email ?? '');
      })
      .catch(() => setLinkValid(false))
      .finally(() => setChecking(false));
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');

    if (password.length < 8) {
      setError(t('auth.passwordTooShort'));
      return;
    }
    if (password !== confirm) {
      setError(t('auth.passwordMismatch'));
      return;
    }

    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, newPassword: password });
      setDone(true);
      setTimeout(() => navigate('/login'), 2500);
    } catch (err) {
      setError(errorMessage(err, t('common.error')));
    } finally {
      setLoading(false);
    }
  };

  const header = (
    <header className="flex items-center gap-3 px-5 h-16 border-b border-ink-200 dark:border-ink-800">
      <div className="w-9 h-9 rounded-lg bg-gold-500 grid place-items-center">
        <Scissors size={19} className="text-ink-950" />
      </div>
      <p className="font-extrabold text-sm">{t('app.name')}</p>
      <div className="ms-auto flex gap-1">
        <button onClick={toggleLang} className="btn-ghost !p-2 rounded-lg gap-1.5">
          <Languages size={18} />
          <span className="text-xs font-bold">{lang === 'ar' ? 'EN' : 'ع'}</span>
        </button>
        <button onClick={toggleTheme} className="btn-ghost !p-2 rounded-lg">
          {isDark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>
    </header>
  );

  return (
    <div className="min-h-screen bg-ink-50 dark:bg-ink-950 flex flex-col">
      {header}

      <div className="flex-1 flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-md">
          {checking ? (
            <div className="card p-8 text-center">
              <Spinner className="mx-auto text-gold-500" />
              <p className="mt-3 text-sm text-ink-500">{t('auth.checkingLink')}</p>
            </div>
          ) : done ? (
            <div className="card p-8 text-center">
              <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-500/15 grid place-items-center mb-4">
                <CheckCircle2 size={32} className="text-emerald-600 dark:text-emerald-400" />
              </div>
              <h2 className="text-xl font-extrabold mb-2">{t('auth.resetDone')}</h2>
              <p className="text-sm text-ink-600 dark:text-ink-300">{t('auth.resetDoneHint')}</p>
              <Link to="/login" className="btn-primary w-full mt-6">
                {t('auth.signIn')}
              </Link>
            </div>
          ) : !token || !linkValid ? (
            <div className="card p-8 text-center">
              <div className="w-16 h-16 mx-auto rounded-full bg-red-100 dark:bg-red-500/15 grid place-items-center mb-4">
                <ShieldAlert size={32} className="text-red-600 dark:text-red-400" />
              </div>
              <h2 className="text-xl font-extrabold mb-2">{t('auth.linkInvalid')}</h2>
              <p className="text-sm text-ink-600 dark:text-ink-300">{t('auth.linkInvalidHint')}</p>
              <Link to="/forgot-password" className="btn-primary w-full mt-6">
                {t('auth.forgotTitle')}
              </Link>
            </div>
          ) : (
            <>
              <h1 className="text-2xl font-extrabold">{t('auth.resetTitle')}</h1>
              <p className="text-sm text-ink-500 dark:text-ink-400 mt-1 mb-6">
                {t('auth.resetSubtitle')}
              </p>

              {maskedEmail && (
                <p className="text-xs text-ink-500 mb-4">
                  {t('auth.resetFor')} <span className="font-semibold" dir="ltr">{maskedEmail}</span>
                </p>
              )}

              {error && (
                <div className="mb-4 flex items-start gap-2 rounded-lg bg-red-50 dark:bg-red-500/10
                                border border-red-200 dark:border-red-500/20 px-3.5 py-3">
                  <AlertCircle size={17} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
                </div>
              )}

              <form onSubmit={submit} className="card p-5 space-y-4">
                <div>
                  <label className="label">{t('auth.newPassword')}</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      className="input pe-11"
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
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

                <div>
                  <label className="label">{t('auth.confirmPassword')}</label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    className="input"
                    dir="ltr"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </div>

                <button type="submit" className="btn-primary w-full !py-3" disabled={loading}>
                  {loading && <Spinner />}
                  {t('common.save')}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
