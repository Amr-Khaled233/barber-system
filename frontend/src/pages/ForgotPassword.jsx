import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Scissors, MailCheck, ArrowLeft, ArrowRight, Languages, Sun, Moon, AlertCircle, Info,
} from 'lucide-react';

import { api, errorMessage } from '../api/client.js';
import { useI18n } from '../i18n/index.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { Spinner } from '../components/ui.jsx';

export default function ForgotPassword() {
  const { t, lang, toggleLang, isRtl } = useI18n();
  const { isDark, toggleTheme } = useTheme();

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null);

  const Back = isRtl ? ArrowRight : ArrowLeft;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email: email.trim() });
      setSent(data);
    } catch (err) {
      setError(errorMessage(err, t('common.error')));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-ink-50 dark:bg-ink-950 flex flex-col">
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

      <div className="flex-1 flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-md">
          {sent ? (
            <div className="card p-8 text-center">
              <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-500/15 grid place-items-center mb-4">
                <MailCheck size={32} className="text-emerald-600 dark:text-emerald-400" />
              </div>
              <h2 className="text-xl font-extrabold mb-2">{t('auth.checkInbox')}</h2>
              <p className="text-sm text-ink-600 dark:text-ink-300">{t('auth.resetSent')}</p>

              {/* Without SMTP the link only reaches the server log — say so
                  rather than leaving someone waiting for a mail that isn't
                  coming. */}
              {sent.emailDelivery === 'console' && (
                <div className="mt-4 flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-500/10
                                border border-amber-200 dark:border-amber-500/20 px-3.5 py-3 text-start">
                  <Info size={16} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    {t('auth.resetSentConsole')}
                  </p>
                </div>
              )}

              <Link to="/login" className="btn-primary w-full mt-6">
                {t('auth.backToLogin')}
              </Link>
            </div>
          ) : (
            <>
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-gold-600 mb-5"
              >
                <Back size={16} />
                {t('auth.backToLogin')}
              </Link>

              <h1 className="text-2xl font-extrabold">{t('auth.forgotTitle')}</h1>
              <p className="text-sm text-ink-500 dark:text-ink-400 mt-1 mb-6">
                {t('auth.forgotSubtitle')}
              </p>

              {error && (
                <div className="mb-4 flex items-start gap-2 rounded-lg bg-red-50 dark:bg-red-500/10
                                border border-red-200 dark:border-red-500/20 px-3.5 py-3">
                  <AlertCircle size={17} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
                </div>
              )}

              <form onSubmit={submit} className="card p-5 space-y-4">
                <div>
                  <label className="label">{t('common.email')}</label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    className="input"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>

                <button type="submit" className="btn-primary w-full !py-3" disabled={loading}>
                  {loading && <Spinner />}
                  {loading ? t('auth.sending') : t('auth.sendResetLink')}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
