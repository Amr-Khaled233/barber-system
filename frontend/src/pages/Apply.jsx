import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Scissors, CheckCircle2, ArrowLeft, ArrowRight, Languages, Sun, Moon, AlertCircle } from 'lucide-react';

import { api, errorMessage } from '../api/client.js';
import { useI18n } from '../i18n/index.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { Spinner } from '../components/ui.jsx';

export default function Apply() {
  const { t, lang, toggleLang, pick, isRtl } = useI18n();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [branches, setBranches] = useState([]);
  const [form, setForm] = useState({
    branchId: '', fullName: '', email: '', phone: '',
    password: '', yearsExp: 0, message: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    api
      .get('/auth/public/branches')
      .then(({ data }) => {
        setBranches(data.branches ?? []);
        if (data.branches?.length) {
          setForm((f) => ({ ...f, branchId: data.branches[0].id }));
        }
      })
      .catch(() => setError(t('errors.networkError')));
  }, [t]);

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/apply', { ...form, yearsExp: Number(form.yearsExp) || 0 });
      setDone(true);
    } catch (err) {
      setError(errorMessage(err, t('common.error')));
    } finally {
      setLoading(false);
    }
  };

  const Back = isRtl ? ArrowRight : ArrowLeft;

  if (done) {
    return (
      <div className="min-h-screen grid place-items-center bg-ink-50 dark:bg-ink-950 px-5">
        <div className="card p-8 max-w-md text-center">
          <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-500/15 grid place-items-center mb-4">
            <CheckCircle2 size={32} className="text-emerald-600 dark:text-emerald-400" />
          </div>
          <h2 className="text-xl font-extrabold mb-2">{t('joinRequests.approve')}</h2>
          <p className="text-sm text-ink-600 dark:text-ink-300">{t('auth.applySuccess')}</p>
          <button className="btn-primary w-full mt-6" onClick={() => navigate('/login')}>
            {t('auth.backToLogin')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink-50 dark:bg-ink-950">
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

      <div className="max-w-lg mx-auto px-5 py-8">
        <Link to="/login" className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-gold-600 mb-5">
          <Back size={16} />
          {t('auth.backToLogin')}
        </Link>

        <h1 className="text-2xl font-extrabold">{t('auth.applyTitle')}</h1>
        <p className="text-sm text-ink-500 dark:text-ink-400 mt-1 mb-6">{t('auth.applySubtitle')}</p>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg bg-red-50 dark:bg-red-500/10
                          border border-red-200 dark:border-red-500/20 px-3.5 py-3">
            <AlertCircle size={17} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
          </div>
        )}

        <form onSubmit={submit} className="card p-5 space-y-4">
          <div>
            <label className="label">{t('common.branch')} *</label>
            <select className="input" required value={form.branchId} onChange={update('branchId')}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {pick(b)} — {b.city}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">{t('common.name')} *</label>
            <input className="input" required minLength={3} value={form.fullName} onChange={update('fullName')} />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">{t('common.email')} *</label>
              <input className="input" type="email" required dir="ltr" value={form.email} onChange={update('email')} />
            </div>
            <div>
              <label className="label">{t('common.phone')}</label>
              <input className="input" dir="ltr" value={form.phone} onChange={update('phone')} />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">{t('common.password')} *</label>
              <input
                className="input"
                type="password"
                required
                minLength={8}
                dir="ltr"
                value={form.password}
                onChange={update('password')}
              />
            </div>
            <div>
              <label className="label">{t('auth.yearsExp')}</label>
              <input
                className="input"
                type="number"
                min={0}
                max={60}
                value={form.yearsExp}
                onChange={update('yearsExp')}
              />
            </div>
          </div>

          <div>
            <label className="label">
              {t('auth.aboutYou')} <span className="normal-case font-normal">({t('common.optional')})</span>
            </label>
            <textarea className="input min-h-[90px] resize-y" maxLength={500} value={form.message} onChange={update('message')} />
          </div>

          <button type="submit" className="btn-primary w-full !py-3" disabled={loading || !branches.length}>
            {loading && <Spinner />}
            {t('auth.submitApplication')}
          </button>
        </form>
      </div>
    </div>
  );
}
