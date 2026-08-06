import { useState, useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Building2, Scissors, Users, Receipt, Percent,
  BarChart3, Wallet, LogOut, Menu, X, Sun, Moon, Languages,
  ChevronDown, Check, Tag, CalendarCheck,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client.js';
import { useI18n } from '../i18n/index.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { Avatar } from './ui.jsx';
import { P } from '../constants/permissions.js';

const NAV_ITEMS = [
  { to: '/', key: 'dashboard', icon: LayoutDashboard, exact: true },
  { to: '/invoices', key: 'invoices', icon: Receipt, permission: P.INVOICE_VIEW },
  { to: '/barbers', key: 'barbers', icon: Scissors, permission: P.BARBER_MANAGE },
  { to: '/commissions', key: 'commissions', icon: Percent, permission: P.REPORT_COMMISSION },
  { to: '/attendance', key: 'attendance', icon: CalendarCheck, permission: P.ATTENDANCE_VIEW },
  { to: '/services', key: 'services', icon: Tag, permission: P.SERVICE_VIEW },
  { to: '/branches', key: 'branches', icon: Building2, permission: P.BRANCH_MANAGE },
  { to: '/cashiers', key: 'cashiers', icon: Users, permission: P.USER_VIEW, badge: true },
  { to: '/reports', key: 'reports', icon: BarChart3, permission: P.REPORT_VIEW },
  { to: '/expenses', key: 'expenses', icon: Wallet, permission: P.EXPENSE_MANAGE },
];

// ------------------------------------------------------------ BranchSwitcher
function BranchSwitcher() {
  const { branches, activeBranchId, setActiveBranchId, isOwner } = useAuth();
  const { t, pick } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // A cashier is pinned to one branch — nothing to switch between.
  if (!isOwner || branches.length <= 1) {
    return (
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-ink-100 dark:bg-ink-800">
        <Building2 size={14} className="text-gold-500" />
        <span className="text-xs font-semibold truncate max-w-[150px]">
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
        <div className="absolute z-40 mt-2 w-60 end-0 card p-1.5 animate-slide-in max-h-80 overflow-y-auto">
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

// ------------------------------------------------------------------ Layout
export default function Layout() {
  const { user, logout, can } = useAuth();
  const { t, lang, toggleLang } = useI18n();
  const { isDark, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => setSidebarOpen(false), [location.pathname]);

  // Pending cashier requests need to be visible without opening the page.
  const [pendingCount, setPendingCount] = useState(0);
  useEffect(() => {
    if (!can(P.USER_VIEW)) return undefined;
    const load = () =>
      api.get('/users/pending/count').then(({ data }) => setPendingCount(data.pending ?? 0)).catch(() => {});
    load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, [can]);

  const visibleItems = NAV_ITEMS.filter((item) => !item.permission || can(item.permission));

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
            {item.badge && pendingCount > 0 && (
              <span
                className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-[10px]
                           font-bold text-white grid place-items-center"
              >
                {pendingCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-ink-800/70 p-3 shrink-0">
        <div className="flex items-center gap-2.5 px-2 py-2 mb-1">
          <Avatar name={user?.fullName} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate">
              {lang === 'ar' ? user?.fullNameAr || user?.fullName : user?.fullName}
            </p>
            <p className="text-[10px] text-ink-400">{t(`roles.${user?.role}`)}</p>
          </div>
        </div>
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
      <aside
        className="hidden lg:flex fixed inset-y-0 start-0 w-64 bg-ink-950 dark:bg-black/40
                   dark:border-e dark:border-ink-800 flex-col z-30"
      >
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
        <header
          className="sticky top-0 z-20 h-16 flex items-center gap-2 px-4 sm:px-6
                     bg-white/85 dark:bg-ink-950/85 backdrop-blur-md
                     border-b border-ink-200 dark:border-ink-800"
        >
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

          <button onClick={toggleLang} className="btn-ghost !p-2 rounded-lg gap-1.5">
            <Languages size={18} />
            <span className="text-xs font-bold hidden sm:inline">{lang === 'ar' ? 'EN' : 'ع'}</span>
          </button>

          <button onClick={toggleTheme} className="btn-ghost !p-2 rounded-lg">
            {isDark ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <div className="flex items-center gap-2 ps-1.5 sm:ps-2">
            <div className="hidden sm:block text-end min-w-0">
              <p className="text-xs font-bold truncate max-w-[130px]">
                {lang === 'ar' ? user?.fullNameAr || user?.fullName : user?.fullName}
              </p>
              <p className="text-[10px] text-ink-500 dark:text-ink-400">{t(`roles.${user?.role}`)}</p>
            </div>
            <Avatar name={user?.fullName} size="sm" />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto animate-fade-in">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
