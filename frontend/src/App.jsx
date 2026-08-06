import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Scissors, ShieldAlert } from 'lucide-react';

import { I18nProvider, useI18n } from './i18n/index.jsx';
import { ThemeProvider } from './theme/ThemeProvider.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { P } from './constants/permissions.js';

import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Invoices from './pages/Invoices.jsx';
import Barbers from './pages/Barbers.jsx';
import Commissions from './pages/Commissions.jsx';
import Attendance from './pages/Attendance.jsx';
import Services from './pages/Services.jsx';
import Branches from './pages/Branches.jsx';
import Cashiers from './pages/Cashiers.jsx';
import Reports from './pages/Reports.jsx';
import Expenses from './pages/Expenses.jsx';

// ------------------------------------------------------------------ splash
function Splash() {
  return (
    <div className="min-h-screen grid place-items-center bg-ink-50 dark:bg-ink-950">
      <div className="text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-gold-500 grid place-items-center animate-pulse">
          <Scissors size={28} className="text-ink-950" />
        </div>
        <p className="mt-4 text-sm text-ink-500">Loading…</p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------ route guards
function RequireAuth({ children }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <Splash />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return children;
}

function RequirePermission({ permission, children }) {
  const { can } = useAuth();
  const { t } = useI18n();

  if (can(permission)) return children;

  return (
    <div className="py-20 text-center">
      <ShieldAlert size={40} className="mx-auto text-ink-300 dark:text-ink-700 mb-3" />
      <p className="text-ink-600 dark:text-ink-300 font-semibold">{t('errors.forbidden')}</p>
    </div>
  );
}

function NotFound() {
  const { t } = useI18n();
  return (
    <div className="py-20 text-center">
      <p className="text-6xl font-extrabold text-gold-500">404</p>
      <p className="mt-3 text-ink-600 dark:text-ink-300">{t('errors.notFound')}</p>
      <a href="/" className="btn-primary mt-5 inline-flex">
        {t('errors.goHome')}
      </a>
    </div>
  );
}

/** Signed-in users should never land back on the login screen. */
function PublicOnly({ children }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <Splash />;
  if (isAuthenticated) return <Navigate to="/" replace />;
  return children;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<PublicOnly><Login /></PublicOnly>} />
      <Route path="/register" element={<PublicOnly><Register /></PublicOnly>} />
      <Route path="/forgot-password" element={<PublicOnly><ForgotPassword /></PublicOnly>} />
      {/* Reachable while signed out — the link arrives by email. */}
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route path="/" element={<RequireAuth><Layout /></RequireAuth>}>
        <Route index element={<Dashboard />} />

        <Route
          path="invoices"
          element={<RequirePermission permission={P.INVOICE_VIEW}><Invoices /></RequirePermission>}
        />
        <Route
          path="barbers"
          element={<RequirePermission permission={P.BARBER_MANAGE}><Barbers /></RequirePermission>}
        />
        <Route
          path="commissions"
          element={<RequirePermission permission={P.REPORT_COMMISSION}><Commissions /></RequirePermission>}
        />
        <Route
          path="attendance"
          element={<RequirePermission permission={P.ATTENDANCE_VIEW}><Attendance /></RequirePermission>}
        />
        <Route
          path="services"
          element={<RequirePermission permission={P.SERVICE_VIEW}><Services /></RequirePermission>}
        />
        <Route
          path="branches"
          element={<RequirePermission permission={P.BRANCH_MANAGE}><Branches /></RequirePermission>}
        />
        <Route
          path="cashiers"
          element={<RequirePermission permission={P.USER_VIEW}><Cashiers /></RequirePermission>}
        />
        <Route
          path="reports"
          element={<RequirePermission permission={P.REPORT_VIEW}><Reports /></RequirePermission>}
        />
        <Route
          path="expenses"
          element={<RequirePermission permission={P.EXPENSE_MANAGE}><Expenses /></RequirePermission>}
        />

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <I18nProvider>
        <ThemeProvider>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </ThemeProvider>
      </I18nProvider>
    </BrowserRouter>
  );
}
