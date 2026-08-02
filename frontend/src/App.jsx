import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Scissors, ShieldAlert } from 'lucide-react';

import { I18nProvider, useI18n } from './i18n/index.jsx';
import { ThemeProvider } from './theme/ThemeProvider.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { P } from './constants/permissions.js';

import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Apply from './pages/Apply.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Branches from './pages/Branches.jsx';
import Staff from './pages/Staff.jsx';
import StaffDetail from './pages/StaffDetail.jsx';
import JoinRequests from './pages/JoinRequests.jsx';
import Appointments from './pages/Appointments.jsx';
import Customers from './pages/Customers.jsx';
import Services from './pages/Services.jsx';
import Invoices from './pages/Invoices.jsx';
import Schedule from './pages/Schedule.jsx';
import Reports from './pages/Reports.jsx';
import MyEarnings from './pages/MyEarnings.jsx';
import Expenses from './pages/Expenses.jsx';
import Reviews from './pages/Reviews.jsx';
import AuditLog from './pages/AuditLog.jsx';
import Settings from './pages/Settings.jsx';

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

function RequirePermission({ permission, anyOf, children }) {
  const { can, canAny } = useAuth();
  const { t } = useI18n();

  const allowed = anyOf ? canAny(...anyOf) : can(permission);
  if (allowed) return children;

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
      <a href="/" className="btn-primary mt-5 inline-flex">{t('errors.goHome')}</a>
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

// -------------------------------------------------------------------- app
function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<PublicOnly><Login /></PublicOnly>} />
      <Route path="/apply" element={<Apply />} />

      <Route path="/" element={<RequireAuth><Layout /></RequireAuth>}>
        <Route index element={<Dashboard />} />

        <Route
          path="branches"
          element={<RequirePermission anyOf={[P.BRANCH_VIEW_ALL, P.BRANCH_UPDATE]}><Branches /></RequirePermission>}
        />
        <Route
          path="staff"
          element={<RequirePermission permission={P.STAFF_VIEW}><Staff /></RequirePermission>}
        />
        <Route
          path="staff/:id"
          element={<RequirePermission permission={P.STAFF_VIEW}><StaffDetail /></RequirePermission>}
        />
        <Route
          path="join-requests"
          element={<RequirePermission permission={P.JOIN_VIEW}><JoinRequests /></RequirePermission>}
        />
        <Route
          path="appointments"
          element={
            <RequirePermission anyOf={[P.APPOINTMENT_VIEW, P.APPOINTMENT_VIEW_OWN]}>
              <Appointments />
            </RequirePermission>
          }
        />
        <Route
          path="customers"
          element={<RequirePermission permission={P.CUSTOMER_VIEW}><Customers /></RequirePermission>}
        />
        <Route
          path="services"
          element={<RequirePermission permission={P.SERVICE_VIEW}><Services /></RequirePermission>}
        />
        <Route
          path="invoices"
          element={
            <RequirePermission anyOf={[P.INVOICE_VIEW, P.INVOICE_VIEW_OWN]}>
              <Invoices />
            </RequirePermission>
          }
        />
        <Route
          path="schedule"
          element={
            <RequirePermission anyOf={[P.SHIFT_VIEW, P.ATTENDANCE_VIEW, P.ATTENDANCE_SELF]}>
              <Schedule />
            </RequirePermission>
          }
        />
        <Route
          path="reports"
          element={<RequirePermission permission={P.REPORT_VIEW}><Reports /></RequirePermission>}
        />
        <Route
          path="my-earnings"
          element={<RequirePermission permission={P.REPORT_VIEW_OWN}><MyEarnings /></RequirePermission>}
        />
        <Route
          path="expenses"
          element={<RequirePermission permission={P.EXPENSE_MANAGE}><Expenses /></RequirePermission>}
        />
        <Route
          path="reviews"
          element={<RequirePermission permission={P.REVIEW_VIEW}><Reviews /></RequirePermission>}
        />
        <Route
          path="audit"
          element={<RequirePermission permission={P.AUDIT_VIEW}><AuditLog /></RequirePermission>}
        />
        <Route path="settings" element={<Settings />} />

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
