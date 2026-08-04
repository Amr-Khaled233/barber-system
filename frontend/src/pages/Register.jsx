import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Scissors, MailCheck, ArrowLeft, ArrowRight, Languages, Sun, Moon, AlertCircle,
} from 'lucide-react';

import { api, errorMessage } from '../api/client.js';
import { useI18n } from '../i18n/index.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { Spinner } from '../components/ui.jsx';

/**
 * A cashier asks for an account here. Nothing is granted — the request lands
 * as a PENDING user that cannot log in until the owner approves it.
 */
export default function Register() {
  const { t, lang, toggleLang, pick, isRtl } = useI18n();
  const { isDark, toggleTheme } = useTheme();

  const [branches, setBranches] = useState([]);
  const [form, setForm] = useState({
    fullName: '', fullNameAr: '', email: '', phone: '',
    password: '', branchId: '', requestNote: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const Back = isRtl ? ArrowRight : ArrowLeft;
  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  useEffect(() => {
    api
      .get('/auth/public/branches')
      .then(({ data }) => {
        setBranches(data.branches ?? []);
        if (data.branches?.length) setForm((f) => ({ ...f, branchId: data.branches[0].id }));
      })
      .catch(() => setError(t('errors.networkError')));
  }, [t]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/register', form);
      setSent(true);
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
        <div className="w-full max-w-lg">
          {sent ? (
            <div className="card p-8 text-center">
              <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-500/15 grid place-items-center mb-4">
                <MailCheck size={32} className="text-emerald-600 dark:text-emerald-400" />
              </div>
              <h2 className="text-xl font-extrabold mb-2">{t('auth.registerSent')}</h2>
              <p className="text-sm text-ink-600 dark:text-ink-300">{t('auth.registerSentHint')}</p>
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

              <h1 className="text-2xl font-extrabold">{t('auth.registerTitle')}</h1>
              <p className="text-sm text-ink-500 dark:text-ink-400 mt-1 mb-6">
                {t('auth.registerSubtitle')}
              </p>

              {error && (
                <div className="mb-4 flex items-start gap-2 rounded-lg bg-red-50 dark:bg-red-500/10
                                border border-red-200 dark:border-red-500/20 px-3.5 py-3">
                  <AlertCircle size={17} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
                </div>
              )}

              <form onSubmit={submit} className="card p-5 grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="label">{t('common.nameEn')} *</label>
                  <input className="input" required minLength={3} value={form.fullName} onChange={update('fullName')} />
                </div>
                <div>
                  <label className="label">{t('common.nameAr')}</label>
                  <input className="input" dir="rtl" value={form.fullNameAr} onChange={update('fullNameAr')} />
                </div>
                <div>
                  <label className="label">{t('common.email')} *</label>
                  <input className="input" type="email" required dir="ltr" value={form.email} onChange={update('email')} />
                </div>
                <div>
                  <label className="label">{t('common.phone')}</label>
                  <input className="input" dir="ltr" value={form.phone} onChange={update('phone')} />
                </div>
                <div>
                  <label className="label">{t('common.password')} *</label>
                  <input
                    className="input"
                    type="password"
                    required
                    minLength={8}
                    dir="ltr"
                    autoComplete="new-password"
                    value={form.password}
                    onChange={update('password')}
                  />
                </div>
                <div>
                  <label className="label">{t('common.branch')} *</label>
                  <select className="input" required value={form.branchId} onChange={update('branchId')}>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {pick(b)}
                        {b.city ? ` — ${b.city}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="label">
                    {t('auth.requestNote')}{' '}
                    <span className="normal-case font-normal">({t('common.optional')})</span>
                  </label>
                  <textarea
                    className="input min-h-[70px]"
                    maxLength={255}
                    value={form.requestNote}
                    onChange={update('requestNote')}
                  />
                </div>

                <div className="sm:col-span-2">
                  <button type="submit" className="btn-primary w-full !py-3" disabled={loading || !branches.length}>
                    {loading && <Spinner />}
                    {t('auth.registerSubmit')}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
