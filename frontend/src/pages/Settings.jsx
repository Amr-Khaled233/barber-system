import { useState } from 'react';
import { User, Palette, Shield, Languages, Sun, Moon, Monitor, Check } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { useMutation } from '../hooks/useApi.js';
import {
  Card, PageHeader, SectionHeader, Avatar, Badge,
  Toast, useToast, Spinner,
} from '../components/ui.jsx';

export default function Settings() {
  const { user, updatePreferences, refresh } = useAuth();
  const { t, lang, setLang, pick } = useI18n();
  const { theme, setTheme } = useTheme();
  const { patch, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const [profile, setProfile] = useState({
    fullName: user?.fullName ?? '',
    fullNameAr: user?.fullNameAr ?? '',
    phone: user?.phone ?? '',
  });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      await updatePreferences({
        fullName: profile.fullName,
        fullNameAr: profile.fullNameAr || undefined,
        phone: profile.phone || undefined,
      });
      showToast(t('common.saved'));
      refresh();
    } catch {
      showToast(t('common.error'), 'error');
    }
  };

  // Preference changes apply immediately *and* persist to the profile so the
  // choice follows the user to any device.
  const changeLanguage = async (next) => {
    setLang(next);
    try {
      await updatePreferences({ language: next });
    } catch {
      // The local switch already happened; a failed sync is not worth blocking.
    }
  };

  const changeTheme = async (next) => {
    setTheme(next);
    try {
      await updatePreferences({ theme: next });
    } catch {
      /* same reasoning as above */
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    if (passwords.newPassword !== passwords.confirmPassword) {
      showToast(t('settings.passwordMismatch'), 'error');
      return;
    }
    try {
      await patch('/auth/me/password', {
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      showToast(t('settings.passwordChanged'));
      setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const THEMES = [
    { key: 'light', label: t('settings.themeLight'), icon: Sun },
    { key: 'dark', label: t('settings.themeDark'), icon: Moon },
    { key: 'system', label: t('settings.themeSystem'), icon: Monitor },
  ];

  return (
    <>
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      <div className="grid lg:grid-cols-3 gap-4">
        {/* ---------- identity card ---------- */}
        <Card className="lg:col-span-1 h-fit">
          <div className="flex flex-col items-center text-center">
            <Avatar name={user?.fullName} src={user?.avatarUrl} size="xl" />
            <h2 className="mt-3 font-extrabold text-lg">
              {lang === 'ar' ? user?.fullNameAr || user?.fullName : user?.fullName}
            </h2>
            <p className="text-sm text-ink-500 truncate max-w-full" dir="ltr">{user?.email}</p>
            <div className="mt-3">
              <Badge status="ACTIVE">{t(`roles.${user?.role}`)}</Badge>
            </div>
          </div>
        </Card>

        <div className="lg:col-span-2 space-y-4">
          {/* ---------- profile ---------- */}
          <Card>
            <SectionHeader
              title={t('settings.profile')}
              action={<User size={18} className="text-ink-400" />}
            />
            <form onSubmit={saveProfile} className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label">{t('common.name')}</label>
                <input
                  className="input"
                  value={profile.fullName}
                  onChange={(e) => setProfile((p) => ({ ...p, fullName: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">{t('common.nameAr')}</label>
                <input
                  className="input"
                  dir="rtl"
                  value={profile.fullNameAr}
                  onChange={(e) => setProfile((p) => ({ ...p, fullNameAr: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">{t('common.phone')}</label>
                <input
                  className="input"
                  dir="ltr"
                  value={profile.phone}
                  onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">{t('common.email')}</label>
                <input className="input opacity-60" dir="ltr" value={user?.email ?? ''} disabled />
              </div>
              <div className="sm:col-span-2">
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving && <Spinner />}
                  {t('common.save')}
                </button>
              </div>
            </form>
          </Card>

          {/* ---------- preferences ---------- */}
          <Card>
            <SectionHeader
              title={t('settings.preferences')}
              action={<Palette size={18} className="text-ink-400" />}
            />

            <div className="space-y-5">
              <div>
                <label className="label flex items-center gap-1.5">
                  <Languages size={13} />
                  {t('settings.language')}
                </label>
                <div className="grid grid-cols-2 gap-2 max-w-sm">
                  {[
                    { key: 'ar', label: 'العربية' },
                    { key: 'en', label: 'English' },
                  ].map((option) => (
                    <button
                      key={option.key}
                      onClick={() => changeLanguage(option.key)}
                      className={`flex items-center justify-center gap-2 px-4 py-3 rounded-lg border
                                  text-sm font-semibold transition-colors ${
                                    lang === option.key
                                      ? 'border-gold-500 bg-gold-50 dark:bg-gold-500/10 text-gold-700 dark:text-gold-400'
                                      : 'border-ink-200 dark:border-ink-700 hover:border-ink-300'
                                  }`}
                    >
                      {lang === option.key && <Check size={15} />}
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="label">{t('settings.theme')}</label>
                <div className="grid grid-cols-3 gap-2 max-w-md">
                  {THEMES.map((option) => (
                    <button
                      key={option.key}
                      onClick={() => changeTheme(option.key)}
                      className={`flex flex-col items-center gap-1.5 px-3 py-3 rounded-lg border
                                  text-xs font-semibold transition-colors ${
                                    theme === option.key
                                      ? 'border-gold-500 bg-gold-50 dark:bg-gold-500/10 text-gold-700 dark:text-gold-400'
                                      : 'border-ink-200 dark:border-ink-700 hover:border-ink-300'
                                  }`}
                    >
                      <option.icon size={18} />
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Card>

          {/* ---------- security ---------- */}
          <Card>
            <SectionHeader
              title={t('settings.security')}
              action={<Shield size={18} className="text-ink-400" />}
            />
            <form onSubmit={changePassword} className="space-y-4 max-w-md">
              <div>
                <label className="label">{t('settings.currentPassword')} *</label>
                <input
                  className="input"
                  type="password"
                  required
                  dir="ltr"
                  value={passwords.currentPassword}
                  onChange={(e) => setPasswords((p) => ({ ...p, currentPassword: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">{t('settings.newPassword')} *</label>
                <input
                  className="input"
                  type="password"
                  required
                  minLength={8}
                  dir="ltr"
                  value={passwords.newPassword}
                  onChange={(e) => setPasswords((p) => ({ ...p, newPassword: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">{t('settings.confirmPassword')} *</label>
                <input
                  className="input"
                  type="password"
                  required
                  minLength={8}
                  dir="ltr"
                  value={passwords.confirmPassword}
                  onChange={(e) => setPasswords((p) => ({ ...p, confirmPassword: e.target.value }))}
                />
              </div>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving && <Spinner />}
                {t('settings.changePassword')}
              </button>
            </form>
          </Card>
        </div>
      </div>

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
