import { useState, useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Building2, Users, UserPlus, CalendarDays, Scissors,
  Receipt, Contact, CalendarClock, BarChart3, Wallet, ScrollText, Star,
  Settings, LogOut, Menu, X, Bell, Sun, Moon, Languages, ChevronDown, Check,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { api } from '../api/client.js';
import { Avatar } from './ui.jsx';
import { fromNow } from '../utils/format.js';
import { P } from '../constants/permissions.js';

// ---------------------------------------------------------------- nav map
const NAV_ITEMS = [
  { to: '/', key: 'dashboard', icon: LayoutDashboard, exact: true },
  { to: '/branches', key: 'branches', icon: Building2, permission: P.BRANCH_VIEW_ALL },
  { to: '/staff', key: 'staff', icon: Users, permission: P.STAFF_VIEW },
  { to: '/join-requests', key: 'joinRequests', icon: UserPlus, permission: P.JOIN_VIEW, badge: 'joinRequests' },
  { to: '/appointments', key: 'appointments', icon: CalendarDays, anyOf: [P.APPOINTMENT_VIEW, P.APPOINTMENT_VIEW_OWN] },
  { to: '/customers', key: 'customers', icon: Contact, permission: P.CUSTOMER_VIEW },
  { to: '/services', key: 'services', icon: Scissors, permission: P.SERVICE_VIEW },
  { to: '/invoices', key: 'invoices', icon: Receipt, anyOf: [P.INVOICE_VIEW, P.INVOICE_VIEW_OWN] },
  { to: '/schedule', key: 'schedule', icon: CalendarClock, anyOf: [P.SHIFT_VIEW, P.ATTENDANCE_VIEW, P.ATTENDANCE_SELF] },
  { to: '/my-earnings', key: 'myEarnings', icon: Wallet, permission: P.REPORT_VIEW_OWN },
  { to: '/reports', key: 'reports', icon: BarChart3, permission: P.REPORT_VIEW },
  { to: '/expenses', key: 'expenses', icon: Wallet, permission: P.EXPENSE_MANAGE },
  { to: '/reviews', key: 'reviews', icon: Star, permission: P.REVIEW_VIEW },
  { to: '/audit', key: 'audit', icon: ScrollText, permission: P.AUDIT_VIEW },
];

// ------------------------------------------------------------ BranchSwitcher
function BranchSwitcher() {
  const { branches, activeBranchId, setActiveBranchId, isSuperAdmin } = useAuth();
  const { t, pick } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // A single-branch user has nothing to switch between.
  if (!isSuperAdmin && branches.length <= 1) {
    return (
      <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-ink-100 dark:bg-ink-800">
        <Building2 size={14} className="text-gold-500" />
        <span className="text-xs font-semibold truncate max-w-[140px]">
          {pick(branches[0]) || t('common.branch')}
        </span>
      </div>
    );
  }

  const current =
    activeBranchId === 'all'
      ? t('common.allBranches')
      : pick(branches.find((b) => b.id === activeBranchId)) || t('common.selectBranch');

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 px-3 py-2 rounded-lg bg-ink-100 hover:bg-ink-200
                   dark:bg-ink-800 dark:hover:bg-ink-700 transition-colors max-w-[190px]"
      >
        <Building2 size={15} className="text-gold-500 shrink-0" />
        <span className="text-xs font-semibold truncate">{current}</span>
        <ChevronDown size={14} className="shrink-0 opacity-60" />
      </button>

      {open && (
        <div
          className="absolute z-40 mt-2 w-60 end-0 card p-1.5 animate-slide-in max-h-80 overflow-y-auto"
        >
          {isSuperAdmin && (
            <button
              onClick={() => {
                setActiveBranchId('all');
                setOpen(false);
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm
                         hover:bg-ink-100 dark:hover:bg-ink-800 transition-colors"
            >
              <span className="font-semibold">{t('common.allBranches')}</span>
              {activeBranchId === 'all' && <Check size={15} className="text-gold-500" />}
            </button>
          )}

          {branches.map((branch) => (
            <button
              key={branch.id}
              onClick={() => {
                setActiveBranchId(branch.id);
                setOpen(false);
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm
                         hover:bg-ink-100 dark:hover:bg-ink-800 transition-colors"
            >
              <span className="truncate text-start">
                {pick(branch)}
                <span className="block text-[10px] opacity-50">{branch.code}</span>
              </span>
              {activeBranchId === branch.id && <Check size={15} className="text-gold-500 shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------- Notifications
function NotificationBell() {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef(null);

  const load = async () => {
    try {
      const { data } = await api.get('/system/notifications', { params: { pageSize: 12 } });
      setItems(data.items ?? []);
      setUnread(data.unread ?? 0);
    } catch {
      // A failing bell must never break the page.
    }
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const handler = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const markAll = async () => {
    await api.post('/system/notifications/read-all');
    load();
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => {
          setOpen((o) => !o);
          if (!open) load();
        }}
        className="relative btn-ghost !p-2 rounded-lg"
        aria-label={t('notifications.title')}
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute top-1 end-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500
                           text-[10px] font-bold text-white grid place-items-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] end-0 card p-0 animate-slide-in overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-ink-100 dark:border-ink-800">
            <h4 className="font-bold text-sm">{t('notifications.title')}</h4>
            {unread > 0 && (
              <button onClick={markAll} className="text-xs text-gold-600 dark:text-gold-400 font-semibold">
                {t('notifications.markAllRead')}
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-ink-500">
                {t('notifications.noNotifications')}
              </p>
            ) : (
              items.map((n) => (
                <div
                  key={n.id}
                  className={`px-4 py-3 border-b border-ink-100 dark:border-ink-800 last:border-0
                              ${!n.isRead ? 'bg-gold-50/60 dark:bg-gold-500/5' : ''}`}
                >
                  <div className="flex items-start gap-2">
                    {!n.isRead && <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-gold-500 shrink-0" />}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">
                        {lang === 'ar' ? n.titleAr : n.titleEn}
                      </p>
                      {(n.bodyAr || n.bodyEn) && (
                        <p className="text-xs text-ink-500 dark:text-ink-400 mt-0.5">
                          {lang === 'ar' ? n.bodyAr : n.bodyEn}
                        </p>
                      )}
                      <p className="text-[10px] text-ink-400 mt-1">{fromNow(n.createdAt, lang)}</p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Layout
export default function Layout() {
  const { user, logout, can, canAny, isSuperAdmin } = useAuth();
  const { t, lang, toggleLang, pick } = useI18n();
  const { isDark, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const location = useLocation();
  const navigate = useNavigate();

  // Close the mobile drawer whenever the route changes.
  useEffect(() => setSidebarOpen(false), [location.pathname]);

  useEffect(() => {
    if (!can(P.JOIN_VIEW)) return undefined;
    const load = () =>
      api
        .get('/join-requests/count')
        .then(({ data }) => setPendingCount(data.pending ?? 0))
        .catch(() => {});
    load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, [can]);

  const visibleItems = NAV_ITEMS.filter((item) => {
    if (item.permission) return can(item.permission);
    if (item.anyOf) return canAny(...item.anyOf);
    return true;
  });

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const sidebar = (
    <>
      <div className="flex items-center gap-2.5 px-5 h-16 border-b border-ink-800/70 shrink-0">
        <div className="w-9 h-9 rounded-lg bg-gold-500 grid place-items-center shrink-0">
          <Scissors size={19} className="text-ink-950" />
        </div>
        <div className="min-w-0">
          <p className="font-extrabold text-sm text-white truncate leading-tight">{t('app.name')}</p>
          <p className="text-[10px] text-ink-400 truncate">{t('app.tagline')}</p>
        </div>
        <button
          className="ms-auto lg:hidden text-ink-400 hover:text-white"
          onClick={() => setSidebarOpen(false)}
          aria-label={t('common.close')}
        >
          <X size={20} />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {visibleItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.exact}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-gold-500 text-ink-950 font-semibold'
                  : 'text-ink-300 hover:bg-ink-800 hover:text-white'
              }`
            }
          >
            <item.icon size={18} className="shrink-0" />
            <span className="truncate flex-1">{t(`nav.${item.key}`)}</span>
            {item.badge === 'joinRequests' && pendingCount > 0 && (
              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-[10px]
                               font-bold text-white grid place-items-center">
                {pendingCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-ink-800/70 p-3 space-y-0.5 shrink-0">
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              isActive ? 'bg-gold-500 text-ink-950' : 'text-ink-300 hover:bg-ink-800 hover:text-white'
            }`
          }
        >
          <Settings size={18} />
          {t('nav.settings')}
        </NavLink>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium
                     text-red-400 hover:bg-red-500/10 transition-colors"
        >
          <LogOut size={18} />
          {t('nav.logout')}
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-ink-50 dark:bg-ink-950">
      {/* ---------- desktop sidebar ---------- */}
      <aside className="hidden lg:flex fixed inset-y-0 start-0 w-64 bg-ink-950 dark:bg-black/40
                        dark:border-e dark:border-ink-800 flex-col z-30">
        {sidebar}
      </aside>

      {/* ---------- mobile drawer ---------- */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div
            className="absolute inset-0 bg-ink-950/70 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="absolute inset-y-0 start-0 w-[min(280px,85vw)] bg-ink-950 flex flex-col animate-slide-in">
            {sidebar}
          </aside>
        </div>
      )}

      {/* ---------- main column ---------- */}
      <div className="lg:ms-64 flex flex-col min-h-screen">
        <header className="sticky top-0 z-20 h-16 flex items-center gap-2 px-4 sm:px-6
                           bg-white/85 dark:bg-ink-950/85 backdrop-blur-md
                           border-b border-ink-200 dark:border-ink-800">
          <button
            className="lg:hidden btn-ghost !p-2 rounded-lg"
            onClick={() => setSidebarOpen(true)}
            aria-label="Menu"
          >
            <Menu size={20} />
          </button>

          <div className="flex-1 min-w-0">
            <BranchSwitcher />
          </div>

          <button
            onClick={toggleLang}
            className="btn-ghost !p-2 rounded-lg gap-1.5"
            title={t('settings.language')}
          >
            <Languages size={18} />
            <span className="text-xs font-bold hidden sm:inline">
              {lang === 'ar' ? 'EN' : 'ع'}
            </span>
          </button>

          <button
            onClick={toggleTheme}
            className="btn-ghost !p-2 rounded-lg"
            title={t('settings.theme')}
          >
            {isDark ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <NotificationBell />

          <NavLink
            to="/settings"
            className="flex items-center gap-2 ps-1.5 sm:ps-2 hover:opacity-80 transition-opacity"
          >
            <div className="hidden sm:block text-end min-w-0">
              <p className="text-xs font-bold truncate max-w-[130px]">
                {lang === 'ar' ? user?.fullNameAr || user?.fullName : user?.fullName}
              </p>
              <p className="text-[10px] text-ink-500 dark:text-ink-400">
                {t(`roles.${user?.role}`)}
              </p>
            </div>
            <Avatar name={user?.fullName} src={user?.avatarUrl} size="sm" />
          </NavLink>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto animate-fade-in">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
