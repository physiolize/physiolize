import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import './index.css';
import { AppProvider, useApp, useSyncState } from './lib/app.jsx';
import { ToastProvider, Guard } from './components/ui.jsx';
import Shell from './components/Shell.jsx';
import { Login, SignUp, ForgotPassword, ResetPassword, Onboarding } from './pages/Auth.jsx';
import { t } from './lib/i18n.js';

const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Today = lazy(() => import('./pages/Today.jsx'));
const Patients = lazy(() => import('./pages/Patients.jsx').then((m) => ({ default: m.PatientList })));
const PatientForm = lazy(() => import('./pages/Patients.jsx').then((m) => ({ default: m.PatientForm })));
const PatientRecord = lazy(() => import('./pages/PatientRecord.jsx'));
const AssessmentForm = lazy(() => import('./pages/Clinical.jsx').then((m) => ({ default: m.AssessmentForm })));
const SessionForm = lazy(() => import('./pages/Clinical.jsx').then((m) => ({ default: m.SessionForm })));
const DischargeForm = lazy(() => import('./pages/Clinical.jsx').then((m) => ({ default: m.DischargeForm })));
const Cosign = lazy(() => import('./pages/Clinical.jsx').then((m) => ({ default: m.CosignQueue })));
const Schedule = lazy(() => import('./pages/Schedule.jsx').then((m) => ({ default: m.Schedule })));
const BookVisit = lazy(() => import('./pages/Schedule.jsx').then((m) => ({ default: m.BookVisit })));
const Billing = lazy(() => import('./pages/Billing.jsx').then((m) => ({ default: m.Billing })));
const InvoiceForm = lazy(() => import('./pages/Billing.jsx').then((m) => ({ default: m.InvoiceForm })));
const InvoiceView = lazy(() => import('./pages/Billing.jsx').then((m) => ({ default: m.InvoiceView })));
const Reports = lazy(() => import('./pages/Reports.jsx'));
const Inventory = lazy(() => import('./pages/Inventory.jsx'));
const Expenses = lazy(() => import('./pages/Expenses.jsx'));
const Staff = lazy(() => import('./pages/Staff.jsx').then((m) => ({ default: m.Staff })));
const StaffForm = lazy(() => import('./pages/Staff.jsx').then((m) => ({ default: m.StaffForm })));
const Payroll = lazy(() => import('./pages/Staff.jsx').then((m) => ({ default: m.Payroll })));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const Activity = lazy(() => import('./pages/Activity.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const Print = lazy(() => import('./pages/Print.jsx'));

function Loading() {
  return <div className="p-10 text-center muted" role="status">{t('loading')}</div>;
}

function Home() {
  const { me } = useApp();
  return <Navigate to={me?.home_route || '/dashboard'} replace />;
}

function Gate() {
  const { session, membershipsLoaded, memberships, clinicId, me, recovery } = useApp();
  const sync = useSyncState();
  const loc = useLocation();
  if (session === undefined) return <Loading />;
  if (recovery && loc.pathname !== '/reset-password') return <Navigate to="/reset-password" replace />;
  if (!session) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (!membershipsLoaded && !memberships.length) return <Loading />;
  if (!clinicId) return <Navigate to="/onboarding" replace />;
  if (!sync.ready || !me) return <div className="min-h-screen flex items-center justify-center"><div className="text-center muted">{t('sync_first_load')}</div></div>;
  return <Shell />;
}

function GuestOnly({ children }) {
  const { session } = useApp();
  if (session === undefined) return <Loading />;
  return session ? <Navigate to="/" replace /> : children;
}

function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/signup" element={<GuestOnly><SignUp /></GuestOnly>} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/print/:kind/:id" element={<Print />} />
        <Route element={<Gate />}>
          <Route index element={<Home />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/today" element={<Guard perm="clinical.edit"><Today /></Guard>} />
          <Route path="/patients" element={<Guard perm="patients.view"><Patients /></Guard>} />
          <Route path="/patients/new" element={<Guard perm="patients.edit"><PatientForm /></Guard>} />
          <Route path="/patients/:id" element={<Guard perm="patients.view"><PatientRecord /></Guard>} />
          <Route path="/patients/:id/edit" element={<Guard perm="patients.edit"><PatientForm /></Guard>} />
          <Route path="/patients/:id/assessment/new" element={<Guard perm="clinical.edit"><AssessmentForm /></Guard>} />
          <Route path="/assessments/:noteId" element={<Guard perm="clinical.view"><AssessmentForm /></Guard>} />
          <Route path="/patients/:id/session/new" element={<Guard perm="clinical.edit"><SessionForm /></Guard>} />
          <Route path="/sessions/:noteId" element={<Guard perm="clinical.view"><SessionForm /></Guard>} />
          <Route path="/patients/:id/discharge" element={<Guard perm="clinical.edit"><DischargeForm /></Guard>} />
          <Route path="/cosign" element={<Guard perm="sessions.cosign"><Cosign /></Guard>} />
          <Route path="/schedule" element={<Guard perm="schedule.view"><Schedule /></Guard>} />
          <Route path="/schedule/new" element={<Guard perm="schedule.edit"><BookVisit /></Guard>} />
          <Route path="/schedule/:apptId" element={<Guard perm="schedule.edit"><BookVisit /></Guard>} />
          <Route path="/billing" element={<Guard perm="billing.view"><Billing /></Guard>} />
          <Route path="/billing/invoice/new" element={<Guard perm="billing.edit"><InvoiceForm /></Guard>} />
          <Route path="/invoices/:invId" element={<Guard perm="billing.view"><InvoiceView /></Guard>} />
          <Route path="/reports" element={<Guard perm={['reports.view', 'reports.financial']}><Reports /></Guard>} />
          <Route path="/inventory" element={<Guard perm="inventory.view"><Inventory /></Guard>} />
          <Route path="/expenses" element={<Guard perm="expenses.view"><Expenses /></Guard>} />
          <Route path="/staff" element={<Guard perm={['staff.view', 'staff.manage']}><Staff /></Guard>} />
          <Route path="/staff/new" element={<Guard perm="staff.manage"><StaffForm /></Guard>} />
          <Route path="/staff/:staffId" element={<Guard perm={['staff.view', 'staff.manage']}><StaffForm /></Guard>} />
          <Route path="/payroll" element={<Guard perm="payroll.view"><Payroll /></Guard>} />
          <Route path="/settings" element={<Guard perm="settings.manage"><Settings /></Guard>} />
          <Route path="/activity" element={<Guard perm="audit.view"><Activity /></Guard>} />
          <Route path="/profile" element={<Profile />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
      <AppProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AppProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
